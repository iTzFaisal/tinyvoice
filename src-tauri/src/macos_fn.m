#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <stdbool.h>

static id global_monitor;
static id local_monitor;
static void (*notify_fn)(bool);
static bool pressed;

static void fn_flags(unsigned short key_code, NSEventModifierFlags flags) {
    if (key_code != 63) return;
    bool down = (flags & NSEventModifierFlagFunction) != 0;
    const NSEventModifierFlags modifiers = NSEventModifierFlagCommand | NSEventModifierFlagShift |
        NSEventModifierFlagControl | NSEventModifierFlagOption;
    if (down && (flags & modifiers) != 0) return;
    if (down == pressed) return;
    pressed = down;
    if (notify_fn != NULL) notify_fn(down);
}

bool tinyvoice_fn_available(void) {
    return AXIsProcessTrusted();
}

bool tinyvoice_fn_start(void (*handler)(bool)) {
    if (global_monitor != nil) return true;
    if (!tinyvoice_fn_available()) return false;

    global_monitor = [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskFlagsChanged
        handler:^(NSEvent *event) {
            fn_flags(event.keyCode, event.modifierFlags);
        }];
    if (global_monitor == nil) return false;

    local_monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskFlagsChanged
        handler:^NSEvent *(NSEvent *event) {
            fn_flags(event.keyCode, event.modifierFlags);
            return event;
        }];
    if (local_monitor == nil) {
        [NSEvent removeMonitor:global_monitor];
        global_monitor = nil;
        return false;
    }
    notify_fn = handler;
    return true;
}

void tinyvoice_fn_stop(void) {
    if (global_monitor != nil) [NSEvent removeMonitor:global_monitor];
    if (local_monitor != nil) [NSEvent removeMonitor:local_monitor];
    global_monitor = nil;
    local_monitor = nil;
    if (pressed && notify_fn != NULL) notify_fn(false);
    pressed = false;
    notify_fn = NULL;
}

static bool is_fn(id value) {
    if (![value isKindOfClass:[NSDictionary class]]) return false;
    NSDictionary *shortcut = value;
    return [shortcut[@"kind"] isEqual:@"keyboard"] &&
        [shortcut[@"keyCode"] isEqual:@63] && [shortcut[@"modifierFlagsRawValue"] isEqual:@0] &&
        [shortcut[@"modifierKeyCodes"] isEqual:@[@63]];
}

int tinyvoice_fn_conflict(void) {
    @autoreleasepool {
        if ([[NSUserDefaults standardUserDefaults] integerForKey:@"AppleFnUsageType"] > 0) {
            return 1;
        }

        NSString *bundle = @"com.FluidApp.app";
        if ([NSRunningApplication runningApplicationsWithBundleIdentifier:bundle].count == 0) {
            return 0;
        }
        for (NSString *key in @[@"PrimaryDictationShortcuts", @"HotkeyShortcutKey"]) {
            CFPropertyListRef raw = CFPreferencesCopyAppValue((__bridge CFStringRef)key,
                (__bridge CFStringRef)bundle);
            if (raw == NULL) continue;
            id decoded = nil;
            if (CFGetTypeID(raw) == CFDataGetTypeID()) {
                decoded = [NSJSONSerialization JSONObjectWithData:(__bridge NSData *)raw
                    options:0 error:NULL];
            }
            CFRelease(raw);
            if ([decoded isKindOfClass:[NSArray class]]) {
                for (id shortcut in decoded) {
                    if (is_fn(shortcut)) return 2;
                }
                return 0;
            }
            if (is_fn(decoded)) return 2;
        }
        return 0;
    }
}
