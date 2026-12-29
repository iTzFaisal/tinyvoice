use crate::AppState;
use std::{fs, io::Write, path::Path, time::Duration};
use tauri::{AppHandle, Emitter, Manager, async_runtime, utils::config::BundleType};
use tauri_plugin_updater::{Update, UpdaterExt};
use tempfile::{NamedTempFile, TempPath};

struct Pending {
    release: Update,
    package: TempPath,
}

impl Pending {
    fn stage(release: Update, bytes: &[u8]) -> std::io::Result<Self> {
        let mut package = NamedTempFile::new()?;
        package.write_all(bytes)?;
        Ok(Self {
            release,
            package: package.into_temp_path(),
        })
    }

    fn install(self) -> tauri_plugin_updater::Result<()> {
        let bytes = fs::read(self.package)?;
        self.release.restart_after_install(false).install(bytes)
    }
}

#[derive(Default)]
pub struct Releases {
    generation: u64,
    worker: Option<async_runtime::JoinHandle<()>>,
    pending: Option<Pending>,
    installing: bool,
    manual: bool,
}

impl Releases {
    pub fn version(&self) -> Option<String> {
        self.pending.as_ref().map(|p| p.release.version.clone())
    }

    pub fn cancel(&mut self) {
        self.generation += 1;
        if let Some(worker) = self.worker.take() {
            worker.abort();
        }
        self.pending = None;
        self.manual = false;
    }

    fn can_check(&self) -> bool {
        !self.installing && self.pending.is_none() && self.worker.is_none()
    }
}

fn supported(bundle: Option<BundleType>, exe: &Path) -> bool {
    match bundle {
        Some(BundleType::App) => exe
            .parent()
            .is_some_and(|dir| dir.ends_with("Contents/MacOS")),
        Some(BundleType::AppImage | BundleType::Deb | BundleType::Rpm | BundleType::Nsis) => true,
        _ => false,
    }
}

async fn fetch(app: &AppHandle) -> tauri_plugin_updater::Result<Option<Pending>> {
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(25))
        .build()?;
    let Some(mut release) = updater.check().await? else {
        return Ok(None);
    };
    let url = &release.download_url;
    if url.scheme() != "https"
        || url.host_str() != Some("github.com")
        || !url
            .path()
            .starts_with("/itskabanov/tinyvoice/releases/download/")
    {
        return Err(tauri_plugin_updater::Error::InsecureTransportProtocol);
    }
    release.timeout = Some(Duration::from_secs(300));
    let bytes = release.download(|_, _| {}, || {}).await?;
    Ok(Some(Pending::stage(release, &bytes)?))
}

pub fn check(app: &AppHandle, manual: bool) {
    let notify = |label: &str| {
        if manual {
            let _ = app.emit_to("main", "tray-status", label);
        }
    };
    if cfg!(debug_assertions)
        || !std::env::current_exe()
            .is_ok_and(|exe| supported(tauri::utils::platform::bundle_type(), &exe))
    {
        notify("networkError");
        return;
    }
    let state = app.state::<AppState>();
    let automatic = state.prefs.lock().unwrap().app_updates;
    if !manual && !automatic {
        return;
    }
    let mut service = state.releases.lock().unwrap();
    if service.pending.is_some() {
        notify("onQuit");
        return;
    }
    notify("checking");
    service.manual |= manual;
    if !service.can_check() {
        return;
    }
    let generation = service.generation;
    let handle = app.clone();
    service.worker = Some(async_runtime::spawn(async move {
        if !automatic {
            let result = async {
                handle
                    .updater_builder()
                    .timeout(Duration::from_secs(25))
                    .build()?
                    .check()
                    .await
            }
            .await;
            let state = handle.state::<AppState>();
            let mut service = state.releases.lock().unwrap();
            if service.generation != generation {
                return;
            }
            service.worker = None;
            service.manual = false;
            let label = match result {
                Ok(Some(_)) => "available",
                Ok(None) => "current",
                Err(_) => "networkError",
            };
            let _ = handle.emit_to("main", "tray-status", label);
            return;
        }
        let result = fetch(&handle).await;
        let state = handle.state::<AppState>();
        let mut service = state.releases.lock().unwrap();
        if generation != service.generation {
            return;
        }
        service.worker = None;
        let asked = std::mem::take(&mut service.manual);
        let status = match result {
            Ok(Some(release)) => {
                service.pending = Some(release);
                let _ = handle.emit_to("main", "release-ready", service.version());
                "onQuit"
            }
            Ok(None) => "current",
            Err(_) => "networkError",
        };
        if asked {
            let _ = handle.emit_to("main", "tray-status", status);
        }
    }));
}

pub fn on_quit(app: &AppHandle, api: &tauri::ExitRequestApi) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let mut service = state.releases.lock().unwrap();
    if service.installing {
        api.prevent_exit();
        return;
    }
    let Some(pending) = service.pending.take() else {
        service.cancel();
        return;
    };
    api.prevent_exit();
    service.installing = true;
    let handle = app.clone();
    async_runtime::spawn_blocking(move || {
        if let Err(err) = pending.install() {
            eprintln!("Could not install TinyVoice update: {err}");
        }
        handle
            .state::<AppState>()
            .releases
            .lock()
            .unwrap()
            .installing = false;
        handle.exit(0);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn skips_unbundled_executables() {
        assert!(!supported(None, Path::new("/tmp/tinyvoice")));
        assert!(!supported(
            Some(BundleType::App),
            Path::new("/tmp/target/release/tinyvoice")
        ));
        assert!(supported(
            Some(BundleType::App),
            Path::new("/tmp/TinyVoice.app/Contents/MacOS/tinyvoice")
        ));
        for bundle in [
            BundleType::Deb,
            BundleType::Rpm,
            BundleType::Nsis,
            BundleType::AppImage,
        ] {
            assert!(supported(Some(bundle), Path::new("tinyvoice")));
        }
    }

    #[test]
    fn cancellation_invalidates_the_previous_check() {
        let mut service = Releases::default();
        assert!(service.can_check());
        let generation = service.generation;
        service.cancel();
        assert_ne!(generation, service.generation);
        service.installing = true;
        assert!(!service.can_check());
    }

    #[test]
    #[cfg(target_os = "macos")]
    #[ignore]
    fn signed_macos_bundle_installs_in_isolation() {
        use tauri::test::{mock_builder, mock_context, noop_assets};
        let root = tempfile::tempdir().unwrap();
        let bundle = root.path().join("TinyVoice.app");
        let exe = bundle.join("Contents/MacOS/tinyvoice");
        fs::create_dir_all(exe.parent().unwrap()).unwrap();
        fs::write(&exe, b"previous").unwrap();
        let mut context = mock_context(noop_assets());
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        context.config_mut().plugins = serde_json::from_value(config["plugins"].clone()).unwrap();
        context.package_info_mut().version = "0.0.0".parse().unwrap();
        let app = mock_builder()
            .plugin(tauri_plugin_updater::Builder::new().build())
            .build(context)
            .unwrap();
        let updater = app
            .updater_builder()
            .executable_path(exe.clone())
            .build()
            .unwrap();
        let manifest_file = std::path::PathBuf::from(std::env::var_os("UPDATE_MANIFEST").unwrap());
        let dir = manifest_file.parent().unwrap();
        let manifest = fs::read(&manifest_file).unwrap();
        let mut metadata: serde_json::Value = serde_json::from_slice(&manifest).unwrap();
        let data = fs::read(dir.join("TinyVoice.app.tar.gz")).unwrap();
        let release = updater.restore_update(metadata.clone()).unwrap().unwrap();
        assert!(release.install(&data[..64]).is_err());
        assert_eq!(fs::read(&exe).unwrap(), b"previous");
        metadata["version"] = "9999.0.0".into();
        let wrong_version = updater.restore_update(metadata.clone()).unwrap().unwrap();
        assert!(wrong_version.verify(&data).is_err());
        metadata["version"] = "0.0.0".into();
        assert!(updater.restore_update(metadata).unwrap().is_none());
        Pending::stage(release, &data).unwrap().install().unwrap();
        let expected = dir.join("TinyVoice.app/Contents/MacOS/tinyvoice");
        assert!(fs::read(&exe).unwrap() == fs::read(expected).unwrap());
    }
}
