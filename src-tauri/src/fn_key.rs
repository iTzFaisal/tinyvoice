use crate::{AppState, recorder::Action};
use std::{
    sync::OnceLock,
    sync::atomic::{AtomicBool, Ordering},
    time::Instant,
};
use tauri::{AppHandle, Manager};

static APP: OnceLock<AppHandle> = OnceLock::new();
static RECORDING: AtomicBool = AtomicBool::new(false);

unsafe extern "C" {
    fn tinyvoice_fn_start(handler: extern "C" fn(bool, bool)) -> bool;
    fn tinyvoice_fn_stop();
    fn tinyvoice_fn_conflict() -> bool;
}

extern "C" fn changed(down: bool, cancel: bool) {
    let Some(state) = APP.get().and_then(|app| app.try_state::<AppState>()) else {
        return;
    };
    if down {
        if state.editing.load(Ordering::Acquire) {
            return;
        }
        RECORDING.store(true, Ordering::Release);
    } else if !RECORDING.swap(false, Ordering::AcqRel) {
        return;
    }
    let _ = state.tx.send(if down {
        Action::FnStart
    } else if cancel {
        Action::FnCancel
    } else {
        Action::Up(Instant::now())
    });
}

pub fn check() -> Result<(), &'static str> {
    if unsafe { tinyvoice_fn_conflict() } {
        return Err("fnSystemConflict");
    }
    crate::output::access(false)
        .then_some(())
        .ok_or("fnPermission")
}

pub fn bind(app: &AppHandle) -> Result<(), &'static str> {
    check()?;
    let _ = APP.set(app.clone());
    unsafe { tinyvoice_fn_start(changed) }
        .then_some(())
        .ok_or("fnPermission")
}

pub fn unbind() {
    unsafe { tinyvoice_fn_stop() };
}
