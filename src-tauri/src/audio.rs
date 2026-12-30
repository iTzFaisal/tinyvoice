use cpal::{
    Device, FromSample, Sample, SampleFormat, SizedSample, Stream, StreamConfig,
    traits::{DeviceTrait, HostTrait, StreamTrait},
};
use std::sync::mpsc::{self, Receiver, SyncSender};
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

#[cfg(target_os = "macos")]
enum Access {
    Check,
    Record,
    Settings,
}

#[cfg(target_os = "macos")]
fn permission(action: Access) -> bool {
    use block2::RcBlock;
    use objc2::runtime::Bool;
    use objc2_av_foundation::{AVAuthorizationStatus, AVCaptureDevice, AVMediaTypeAudio};

    objc2::rc::autoreleasepool(|_| {
        let Some(audio) = (unsafe { AVMediaTypeAudio }) else {
            return false;
        };
        match unsafe { AVCaptureDevice::authorizationStatusForMediaType(audio) } {
            AVAuthorizationStatus::Authorized => true,
            _ if matches!(action, Access::Check) => false,
            AVAuthorizationStatus::NotDetermined => {
                let (send, receive) = mpsc::channel();
                let callback = RcBlock::new(move |allowed: Bool| {
                    let _ = send.send(allowed.as_bool());
                });
                unsafe {
                    AVCaptureDevice::requestAccessForMediaType_completionHandler(audio, &callback);
                }
                receive.recv().unwrap_or(false)
            }
            _ => {
                if matches!(action, Access::Settings) {
                    let _ = std::process::Command::new("/usr/bin/open")
                        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone")
                        .status();
                }
                false
            }
        }
    })
}

#[tauri::command]
pub async fn microphone(prompt: bool) -> bool {
    #[cfg(target_os = "macos")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            permission(if prompt {
                Access::Settings
            } else {
                Access::Check
            })
        })
        .await
        .unwrap_or(false)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = prompt;
        true
    }
}

pub fn default_name() -> Option<String> {
    cpal::default_host().default_input_device()?.name().ok()
}

pub fn devices() -> Vec<String> {
    cpal::default_host()
        .input_devices()
        .into_iter()
        .flatten()
        .filter_map(|d| d.name().ok())
        .collect()
}

pub struct Capture {
    pub stream: Stream,
    pub input: Receiver<Vec<f32>>,
    pub failed: Arc<AtomicBool>,
}

pub fn start(name: &str) -> Result<Capture, &'static str> {
    #[cfg(target_os = "macos")]
    if !permission(Access::Record) {
        return Err("micDenied");
    }
    let host = cpal::default_host();
    let device = if name.is_empty() {
        host.default_input_device()
    } else {
        host.input_devices()
            .ok()
            .and_then(|mut devices| devices.find(|d| d.name().is_ok_and(|n| n == name)))
    }
    .ok_or("micError")?;
    let info = device.default_input_config().map_err(|_| "micError")?;
    let config = info.config();
    let (tx, input) = mpsc::sync_channel(256);
    let failed = Arc::new(AtomicBool::new(false));
    let stream = match info.sample_format() {
        SampleFormat::F32 => open::<f32>(&device, &config, tx, failed.clone()),
        SampleFormat::F64 => open::<f64>(&device, &config, tx, failed.clone()),
        SampleFormat::I16 => open::<i16>(&device, &config, tx, failed.clone()),
        SampleFormat::I32 => open::<i32>(&device, &config, tx, failed.clone()),
        SampleFormat::U16 => open::<u16>(&device, &config, tx, failed.clone()),
        _ => return Err("micError"),
    }
    .map_err(|_| "micError")?;
    stream.play().map_err(|_| "micError")?;
    Ok(Capture {
        stream,
        input,
        failed,
    })
}

fn open<T: SizedSample>(
    device: &Device,
    config: &StreamConfig,
    sender: SyncSender<Vec<f32>>,
    failed: Arc<AtomicBool>,
) -> Result<Stream, cpal::BuildStreamError>
where
    f32: FromSample<T>,
{
    let channels = config.channels as usize;
    let mut resampler = Resampler::new(config.sample_rate.0);
    let overrun = failed.clone();
    device.build_input_stream(
        config,
        move |data: &[T], _| {
            let mono = data.chunks_exact(channels).map(|frame| {
                frame.iter().map(|s| f32::from_sample(*s)).sum::<f32>() / channels as f32
            });
            let mut samples = Vec::with_capacity(data.len() / channels + 1);
            for sample in mono {
                resampler.push(sample, &mut samples);
            }
            if sender.try_send(samples).is_err() {
                overrun.store(true, Ordering::Release);
            }
        },
        move |_| failed.store(true, Ordering::Release),
        None,
    )
}

pub struct VoiceMeter<'a> {
    detector: &'a tinyasr::Vad,
    state: tinyasr::VadState,
    frame: [f32; 512],
    filled: usize,
    voiced: bool,
    peak: f32,
}

impl<'a> VoiceMeter<'a> {
    pub fn new(detector: &'a tinyasr::Vad) -> Self {
        Self {
            detector,
            state: tinyasr::VadState::new(),
            frame: [0.; 512],
            filled: 0,
            voiced: false,
            peak: 0.,
        }
    }

    pub fn push(&mut self, mut samples: &[f32]) {
        while !samples.is_empty() {
            let count = samples.len().min(self.frame.len() - self.filled);
            self.frame[self.filled..self.filled + count].copy_from_slice(&samples[..count]);
            self.filled += count;
            samples = &samples[count..];
            if self.filled < self.frame.len() {
                return;
            }
            self.filled = 0;
            let probability = self.detector.chunk(&mut self.state, &self.frame);
            self.voiced = probability >= if self.voiced { 0.35 } else { 0.55 };
            if self.voiced {
                let rms = (self.frame.iter().map(|x| x * x).sum::<f32>() / self.frame.len() as f32)
                    .sqrt();
                let level = ((rms - 0.001).max(0.) * 8.).sqrt().min(1.);
                self.peak = self.peak.max(level);
            }
        }
    }

    pub fn take(&mut self) -> f32 {
        std::mem::take(&mut self.peak)
    }
}

pub struct Resampler {
    rate: u32,
    remaining: u32,
    sum: f32,
}

impl Resampler {
    pub fn new(rate: u32) -> Self {
        Self {
            rate,
            remaining: rate,
            sum: 0.0,
        }
    }
    pub fn push(&mut self, sample: f32, out: &mut Vec<f32>) {
        let mut ticks = tinyasr::SAMPLE_RATE;
        while ticks > 0 {
            let part = ticks.min(self.remaining);
            self.sum += sample * part as f32;
            self.remaining -= part;
            ticks -= part;
            if self.remaining == 0 {
                out.push(self.sum / self.rate as f32);
                self.remaining = self.rate;
                self.sum = 0.0;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn device_rates_preserve_time_and_level() {
        for rate in [8000, 16000, 44100, 48000, 96000] {
            let mut resampler = Resampler::new(rate);
            let mut result = Vec::new();
            for _ in 0..rate {
                resampler.push(0.25, &mut result);
            }
            assert_eq!(result.len(), 16000);
            assert!(result.iter().all(|x| (*x - 0.25).abs() < 0.00001));
        }
    }
}
