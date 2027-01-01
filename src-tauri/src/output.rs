use enigo::{Direction, Enigo, Key, Keyboard, Settings};
use std::sync::Mutex;

#[derive(Default)]
pub struct Clipboard(Mutex<Option<arboard::Clipboard>>);

impl Clipboard {
    pub fn write(&self, text: &str) -> Result<(), &'static str> {
        let mut value = self.0.lock().unwrap();
        if value.is_none() {
            *value = arboard::Clipboard::new().ok()
        }
        value
            .as_mut()
            .ok_or("clipboardError")?
            .set_text(text)
            .map_err(|_| "clipboardError")
    }
}

#[cfg(target_os = "macos")]
fn target() -> Option<usize> {
    objc2::rc::autoreleasepool(|_| {
        let pid = objc2_app_kit::NSWorkspace::sharedWorkspace()
            .frontmostApplication()?
            .processIdentifier();
        (pid > 0 && pid as u32 != std::process::id()).then_some(pid as usize)
    })
}

#[cfg(target_os = "windows")]
fn target() -> Option<usize> {
    #[link(name = "User32")]
    unsafe extern "system" {
        fn GetForegroundWindow() -> usize;
    }
    let hwnd = unsafe { GetForegroundWindow() };
    (hwnd != 0).then_some(hwnd)
}

#[cfg(target_os = "linux")]
fn target() -> Option<usize> {
    use x11rb::protocol::xproto::ConnectionExt;
    if std::env::var_os("WAYLAND_DISPLAY").is_some() {
        return None;
    }
    let (connection, _) = x11rb::connect(None).ok()?;
    let id = connection.get_input_focus().ok()?.reply().ok()?.focus;
    (id > 1).then_some(id as usize)
}

fn keyboard(prompt: bool) -> Option<Enigo> {
    Enigo::new(&Settings {
        open_prompt_to_get_permissions: prompt,
        independent_of_keyboard_state: true,
        ..Default::default()
    })
    .ok()
}

#[tauri::command]
pub fn access(prompt: bool) -> bool {
    #[cfg(target_os = "macos")]
    {
        #[link(name = "ApplicationServices", kind = "framework")]
        unsafe extern "C" {
            fn AXIsProcessTrusted() -> bool;
        }
        if unsafe { AXIsProcessTrusted() } {
            return true;
        }
        if prompt {
            let _ = keyboard(true);
            let _ = open::that_detached(
                "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
            );
        }
        false
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = prompt;
        true
    }
}

pub struct Target {
    id: usize,
    #[cfg(target_os = "macos")]
    field: Field,
}

#[cfg(target_os = "macos")]
type Field = *const std::ffi::c_void;

#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn tinyvoice_copy_focus(pid: i32) -> Field;
    fn tinyvoice_check_focus(pid: i32, field: Field) -> bool;
    fn tinyvoice_insert_selected_text(
        pid: i32,
        field: Field,
        bytes: *const u8,
        length: isize,
    ) -> bool;
    fn CGPreflightPostEventAccess() -> bool;
    fn CFRelease(value: Field);
}

#[cfg(target_os = "macos")]
impl Drop for Target {
    fn drop(&mut self) {
        if !self.field.is_null() {
            unsafe { CFRelease(self.field) }
        }
    }
}

pub fn capture_target() -> Option<Target> {
    let id = target()?;
    Some(Target {
        id,
        #[cfg(target_os = "macos")]
        field: unsafe { tinyvoice_copy_focus(id as i32) },
    })
}

pub fn paste(original: Option<Target>, #[allow(unused_variables)] text: &str) -> Option<()> {
    let original = original?;
    if target() != Some(original.id) {
        return None;
    }
    #[cfg(target_os = "macos")]
    unsafe {
        let pid = original.id as i32;
        if !CGPreflightPostEventAccess() {
            return tinyvoice_insert_selected_text(
                pid,
                original.field,
                text.as_ptr(),
                text.len() as isize,
            )
            .then_some(());
        }
        if !tinyvoice_check_focus(pid, original.field) {
            return None;
        }
    }
    let mut input = keyboard(false)?;
    if target() != Some(original.id) {
        return None;
    }
    #[cfg(target_os = "macos")]
    let (modifier, code) = (Key::Meta, 9);
    #[cfg(target_os = "windows")]
    let (modifier, code) = (Key::Control, 0x2f);
    #[cfg(target_os = "linux")]
    let (modifier, code) = (Key::Control, 55);
    input.key(modifier, Direction::Press).ok()?;
    let click = input.raw(code, Direction::Click);
    input.key(modifier, Direction::Release).ok()?;
    click.ok()
}
