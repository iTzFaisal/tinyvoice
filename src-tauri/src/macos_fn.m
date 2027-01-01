#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <stdbool.h>

static id global_monitor;
static id local_monitor;
static void (*notify_fn)(bool, bool);
static bool pressed;
static bool active;
static uint32_t presses;
static NSUInteger generation;

static uint32_t key_count(void) {
    return CGEventSourceCounterForEventType(kCGEventSourceStateCombinedSessionState, kCGEventKeyDown);
}

static void finish(bool cancel) {
    generation++;
    pressed = false;
    if (active && notify_fn) notify_fn(false, cancel);
    active = false;
}

static void fn_flags(NSEvent *event) {
    const NSEventModifierFlags modifiers = NSEventModifierFlagCommand | NSEventModifierFlagShift |
        NSEventModifierFlagControl | NSEventModifierFlagOption;
    if (event.modifierFlags & modifiers) {
        if (pressed) finish(true);
        return;
    }
    if (event.keyCode != 63) return;
    bool down = (event.modifierFlags & NSEventModifierFlagFunction) != 0;
    if (down == pressed) return;
    if (!down) {
        finish(key_count() != presses);
        return;
    }
    pressed = true;
    presses = key_count();
    NSUInteger token = ++generation;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 120 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
        if (generation != token || !pressed || !notify_fn || key_count() != presses) return;
        active = true;
        notify_fn(true, false);
    });
}

bool tinyvoice_fn_conflict(void) {
    return [[NSUserDefaults standardUserDefaults] integerForKey:@"AppleFnUsageType"] > 0;
}

bool tinyvoice_fn_start(void (*handler)(bool, bool)) {
    if (global_monitor != nil) return true;
    if (!AXIsProcessTrusted()) return false;
    global_monitor = [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskFlagsChanged
        handler:^(NSEvent *event) {
            fn_flags(event);
        }];
    if (global_monitor == nil) return false;
    local_monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskFlagsChanged
        handler:^NSEvent *(NSEvent *event) {
            fn_flags(event);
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
    finish(true);
    notify_fn = NULL;
}
