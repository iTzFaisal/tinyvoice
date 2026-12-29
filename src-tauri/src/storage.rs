use crate::{
    AppState,
    models::{self, ENGINE, Pack},
    recorder::Action,
    updates,
};
use serde::Serialize;
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::{atomic::Ordering, mpsc},
};
use tauri::{AppHandle, State};

#[derive(Serialize)]
pub struct Space {
    bundled: u64,
    downloaded: u64,
    temporary: u64,
    warmed: bool,
    installed: Vec<String>,
}

fn regular(path: &Path) -> Option<u64> {
    let metadata = path.symlink_metadata().ok()?;
    metadata.is_file().then_some(metadata.len())
}

fn inventory(dir: &Path, packs: &[Pack]) -> (u64, Vec<(PathBuf, u64)>) {
    let mut keep = HashSet::new();
    for base in packs {
        keep.insert(base.hash.clone());
        keep.insert(updates::active(dir, base).hash);
    }
    let mut downloaded = 0;
    let mut cache = Vec::new();
    for file in fs::read_dir(dir).into_iter().flatten().flatten() {
        let name = file.file_name();
        let Some(name) = name.to_str() else { continue };
        let Some(size) = regular(&file.path()) else {
            continue;
        };
        if keep.contains(name) {
            downloaded += size;
            continue;
        }
        let hash = name.strip_suffix(".part").unwrap_or(name);
        if hash.len() == 64 && hash.bytes().all(|c| c.is_ascii_hexdigit()) {
            cache.push((file.path(), size));
        }
    }
    (downloaded, cache)
}

#[tauri::command]
pub fn storage(app: AppHandle, state: State<AppState>) -> Space {
    let _guard = state.prefs.lock().unwrap();
    let (downloaded, cache) = inventory(&models::directory(&app), &ENGINE.packs);
    Space {
        bundled: ENGINE
            .packs
            .iter()
            .filter(|p| p.bundled)
            .filter_map(|p| regular(&p.path(&app)))
            .sum(),
        downloaded,
        temporary: cache.iter().map(|(_, bytes)| bytes).sum(),
        warmed: state.warmed.load(Ordering::Acquire),
        installed: models::installed(&app),
    }
}

fn remove(dir: &Path, base: &Pack, current: &str) -> Result<(), &'static str> {
    if base.bundled || base.languages.is_empty() || base.languages.iter().any(|l| l == current) {
        return Err("modelError");
    }
    let version = updates::active(dir, base);
    let pointer = dir.join(format!("{}.json", base.hash));
    if pointer.is_file() {
        fs::remove_file(pointer).map_err(|_| "saveError")?;
    }
    fs::remove_file(dir.join(&base.hash)).map_err(|_| "saveError")?;
    if version.hash != base.hash
        && !ENGINE
            .packs
            .iter()
            .any(|p| p.hash == version.hash || updates::active(dir, p).hash == version.hash)
    {
        fs::remove_file(dir.join(&version.hash)).map_err(|_| "saveError")?;
    }
    Ok(())
}

#[tauri::command]
pub fn remove_pack(
    app: AppHandle,
    state: State<AppState>,
    lang: String,
) -> Result<Space, &'static str> {
    {
        let prefs = state.prefs.lock().unwrap();
        if state.downloading.load(Ordering::Acquire) {
            return Err("saveError");
        }
        let pack = models::pack(&lang).ok_or("modelError")?;
        remove(&models::directory(&app), pack, &prefs.lang)?;
    }
    Ok(storage(app, state))
}

#[tauri::command]
pub async fn clear_cache(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Space, &'static str> {
    let (send, receive) = mpsc::channel();
    state
        .tx
        .send(Action::Unload(send))
        .map_err(|_| "saveError")?;
    tauri::async_runtime::spawn_blocking(move || receive.recv().unwrap_or(Err("saveError")))
        .await
        .map_err(|_| "saveError")??;
    {
        let _guard = state.prefs.lock().unwrap();
        let (_, cache) = inventory(&models::directory(&app), &ENGINE.packs);
        for (path, _) in cache {
            fs::remove_file(path).map_err(|_| "saveError")?;
        }
    }
    Ok(storage(app, state))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn protects_bundled_and_all_languages_in_use() {
        let dir = tempfile::tempdir().unwrap();
        let pack = models::pack("fr").unwrap();
        let path = dir.path().join(&pack.hash);
        fs::write(&path, b"data").unwrap();
        assert!(remove(dir.path(), models::pack("ru").unwrap(), "fr").is_err());
        assert!(remove(dir.path(), pack, "de").is_err());
        assert!(path.exists());
        remove(dir.path(), pack, "ru").unwrap();
        assert!(!path.exists());
    }

    #[test]
    fn cache_preserves_models_updates_and_unknown_files() {
        let root = tempfile::tempdir().unwrap();
        let dir = root.path();
        let base = models::pack("fr").unwrap();
        let update = "f".repeat(64);
        fs::write(dir.join(&base.hash), b"first").unwrap();
        fs::write(dir.join(&update), b"new").unwrap();
        fs::write(
            dir.join(format!("{}.json", base.hash)),
            serde_json::json!({"hash":update,"bytes":3,"oid":"a".repeat(40)}).to_string(),
        )
        .unwrap();
        for name in [
            "user.json".to_owned(),
            "b".repeat(64),
            format!("{}.part", base.hash),
            "other.part".to_owned(),
        ] {
            fs::write(dir.join(name), b"test").unwrap();
        }
        let (bytes, cache) = inventory(dir, &ENGINE.packs);
        assert_eq!(bytes, 8);
        assert_eq!(cache.len(), 2);
        for (path, _) in cache {
            fs::remove_file(path).unwrap()
        }
        assert!(dir.join("user.json").exists());
        assert!(dir.join("other.part").exists());
        assert_eq!(updates::active(dir, base).hash, update);
        remove(dir, base, "en").unwrap();
        assert!(!dir.join(update).exists());
    }
}
