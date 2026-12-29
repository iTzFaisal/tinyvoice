use crate::{AppState, audio::Resampler, recorder::Action};
use std::{fs::File, path::Path};
use symphonia::core::{audio::SampleBuffer, errors::Error, io::MediaSourceStream, probe::Hint};
use tauri::State;

#[tauri::command]
pub async fn transcribe(state: State<'_, AppState>) -> Result<(), &'static str> {
    let file = rfd::AsyncFileDialog::new()
        .add_filter(
            "Audio",
            &["wav", "mp3", "m4a", "aac", "mp4", "flac", "ogg", "oga"],
        )
        .pick_file()
        .await;
    if let Some(file) = file {
        state
            .tx
            .send(Action::File(file.path().to_owned()))
            .map_err(|_| "fileError")?;
    }
    Ok(())
}

pub fn decode(path: &Path, mut consume: impl FnMut(&[f32]) -> bool) -> Result<bool, &'static str> {
    let err = "fileError";
    let file = File::open(path).map_err(|_| err)?;
    let source = MediaSourceStream::new(Box::new(file), Default::default());
    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        hint.with_extension(ext);
    }
    let mut reader = symphonia::default::get_probe()
        .format(&hint, source, &Default::default(), &Default::default())
        .map_err(|_| err)?
        .format;
    let (id, mut decoder) = reader
        .tracks()
        .iter()
        .find_map(|track| {
            symphonia::default::get_codecs()
                .make(&track.codec_params, &Default::default())
                .ok()
                .map(|d| (track.id, d))
        })
        .ok_or(err)?;
    let mut sampler = None;
    let mut rate = 0;
    let mut samples = Vec::new();
    loop {
        let packet = match reader.next_packet() {
            Ok(p) => p,
            Err(Error::IoError(e)) if e.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(_) => return Err(err),
        };
        if packet.track_id() != id {
            continue;
        }
        let decoded = decoder.decode(&packet).map_err(|_| err)?;
        let spec = *decoded.spec();
        let channels = spec.channels.count();
        if !(8000..=384000).contains(&spec.rate) || channels == 0 {
            return Err(err);
        }
        if spec.rate != rate {
            rate = spec.rate;
            sampler = Some(Resampler::new(rate));
        }
        let mut buffer = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
        buffer.copy_interleaved_ref(decoded);
        let resample = sampler.as_mut().ok_or(err)?;
        for frame in buffer.samples().chunks_exact(channels) {
            let sample = frame.iter().sum::<f32>() / channels as f32;
            resample.push(sample.clamp(-1., 1.), &mut samples);
            if samples.len() >= 1600 {
                if !consume(&samples) {
                    return Ok(false);
                }
                samples.clear();
            }
        }
    }
    if rate == 0 {
        return Err(err);
    }
    Ok(samples.is_empty() || consume(&samples))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stereo_wav_is_mixed_resampled_and_cancellable() {
        let mut bytes = b"RIFF".to_vec();
        let frames = 44100u32;
        bytes.extend((36 + frames * 4).to_le_bytes());
        bytes.extend(b"WAVEfmt \x10\0\0\0\x01\0\x02\0");
        bytes.extend(frames.to_le_bytes());
        bytes.extend((frames * 4).to_le_bytes());
        bytes.extend(b"\x04\0\x10\0data");
        bytes.extend((frames * 4).to_le_bytes());
        for _ in 0..frames {
            bytes.extend(16384i16.to_le_bytes());
            bytes.extend(0i16.to_le_bytes());
        }
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("stereo.wav");
        std::fs::write(&path, bytes).unwrap();
        let mut samples = vec![];
        assert!(
            decode(&path, |s| {
                samples.extend_from_slice(s);
                true
            })
            .unwrap()
        );
        assert_eq!(samples.len(), 16000);
        assert!(samples.iter().all(|v| (*v - 0.25).abs() < 0.0001));
        assert!(!decode(&path, |_| false).unwrap());
        std::fs::write(&path, b"broken").unwrap();
        assert!(decode(&path, |_| true).is_err());
    }
}
