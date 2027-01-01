pub fn supported() -> bool {
    cfg!(any(target_os = "windows", target_os = "macos"))
}

pub fn language_tag(app: &tauri::AppHandle) -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        use std::{sync::mpsc::sync_channel, time::Duration};
        let (tx, rx) = sync_channel(1);
        app.run_on_main_thread(move || {
            let _ = tx.send(raw_language_tag());
        })
        .ok()?;
        rx.recv_timeout(Duration::from_millis(150)).ok().flatten()
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        raw_language_tag()
    }
}

#[cfg(target_os = "windows")]
fn raw_language_tag() -> Option<String> {
    #[link(name = "User32")]
    unsafe extern "system" {
        fn GetForegroundWindow() -> usize;
        fn GetWindowThreadProcessId(window: usize, process: *mut u32) -> u32;
        fn GetKeyboardLayout(thread: u32) -> usize;
    }
    #[link(name = "Kernel32")]
    unsafe extern "system" {
        fn LCIDToLocaleName(locale: u32, name: *mut u16, count: i32, flags: u32) -> i32;
    }
    unsafe {
        let window = GetForegroundWindow();
        if window == 0 {
            return None;
        }
        let thread = GetWindowThreadProcessId(window, std::ptr::null_mut());
        if thread == 0 {
            return None;
        }
        let layout = GetKeyboardLayout(thread);
        let language = (layout & 0xffff) as u32;
        if language == 0 {
            return None;
        }
        let mut buffer = [0u16; 85];
        let len = LCIDToLocaleName(language, buffer.as_mut_ptr(), buffer.len() as i32, 0);
        (len > 0).then(|| String::from_utf16_lossy(&buffer[..len as usize - 1]))
    }
}

#[cfg(target_os = "macos")]
fn raw_language_tag() -> Option<String> {
    use std::ffi::{CStr, c_void};
    type CFType = *const c_void;
    const UTF8: u32 = 0x0800_0100;
    #[link(name = "Carbon", kind = "framework")]
    unsafe extern "C" {
        fn TISCopyCurrentKeyboardInputSource() -> CFType;
        fn TISGetInputSourceProperty(source: CFType, key: CFType) -> CFType;
        static kTISPropertyInputSourceLanguages: CFType;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFArrayGetCount(array: CFType) -> isize;
        fn CFArrayGetValueAtIndex(array: CFType, index: isize) -> CFType;
        fn CFStringGetLength(string: CFType) -> isize;
        fn CFStringGetCString(string: CFType, buffer: *mut i8, size: isize, encoding: u32) -> u8;
        fn CFRelease(value: CFType);
    }
    unsafe {
        let source = TISCopyCurrentKeyboardInputSource();
        if source.is_null() {
            return None;
        }
        let languages = TISGetInputSourceProperty(source, kTISPropertyInputSourceLanguages);
        let mut result = None;
        if !languages.is_null() && CFArrayGetCount(languages) > 0 {
            let string = CFArrayGetValueAtIndex(languages, 0);
            let length = CFStringGetLength(string);
            let mut buffer = vec![0i8; (length.max(0) * 4 + 1) as usize];
            if CFStringGetCString(string, buffer.as_mut_ptr(), buffer.len() as isize, UTF8) != 0
                && let Ok(tag) = CStr::from_ptr(buffer.as_ptr()).to_str()
            {
                result = Some(tag.to_string());
            }
        }
        CFRelease(source);
        result
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn raw_language_tag() -> Option<String> {
    None
}
