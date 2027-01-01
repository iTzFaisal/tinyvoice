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
pub fn target() -> Option<usize> {
    objc2::rc::autoreleasepool(|_| {
        let pid = objc2_app_kit::NSWorkspace::sharedWorkspace()
            .frontmostApplication()?
            .processIdentifier();
        (pid > 0 && pid as u32 != std::process::id()).then_some(pid as usize)
    })
}

#[cfg(target_os = "windows")]
pub fn target() -> Option<usize> {
    #[link(name = "User32")]
    unsafe extern "system" {
        fn GetForegroundWindow() -> usize;
    }
    let hwnd = unsafe { GetForegroundWindow() };
    (hwnd != 0).then_some(hwnd)
}

#[cfg(target_os = "linux")]
pub fn target() -> Option<usize> {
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

#[cfg(target_os = "macos")]
fn can_post_events() -> bool {
    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGPreflightPostEventAccess() -> bool;
    }
    unsafe { CGPreflightPostEventAccess() }
}

pub fn paste(original: Option<usize>, #[allow(unused_variables)] text: &str) -> Option<()> {
    let original = original?;
    if target() != Some(original) {
        return None;
    }
    #[cfg(target_os = "macos")]
    {
        unsafe extern "C" {
            fn tinyvoice_insert_selected_text(pid: i32, bytes: *const u8, length: isize) -> bool;
        }
        if !can_post_events() {
            let pid = i32::try_from(original).ok()?;
            let length = isize::try_from(text.len()).ok()?;
            return unsafe { tinyvoice_insert_selected_text(pid, text.as_ptr(), length) }
                .then_some(());
        }
    }
    let mut input = keyboard(false)?;
    if target() != Some(original) {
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
