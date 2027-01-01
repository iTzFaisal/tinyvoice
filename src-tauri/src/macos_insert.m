#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <stdbool.h>
#include <stdint.h>

AXUIElementRef tinyvoice_copy_focus(pid_t pid) {
    AXUIElementRef application = AXUIElementCreateApplication(pid);
    if (!application) return NULL;
    AXUIElementSetMessagingTimeout(application, 0.1f);
    CFTypeRef focused = NULL;
    AXError status = AXUIElementCopyAttributeValue(
        application, kAXFocusedUIElementAttribute, &focused);
    CFRelease(application);
    if (status != kAXErrorSuccess || !focused) return NULL;

    pid_t field_pid = 0;
    AXUIElementRef field = (AXUIElementRef)focused;
    if (CFGetTypeID(focused) != AXUIElementGetTypeID() ||
        AXUIElementGetPid(field, &field_pid) != kAXErrorSuccess || field_pid != pid) {
        CFRelease(focused);
        return NULL;
    }
    AXUIElementSetMessagingTimeout(field, 0.15f);
    return field;
}

static bool same_focus(pid_t pid, AXUIElementRef original) {
    @autoreleasepool {
        if (NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier != pid) {
            return false;
        }
    }
    AXUIElementRef current = tinyvoice_copy_focus(pid);
    if (!current) return !original;
    bool same = original && CFEqual(original, current);
    CFRelease(current);
    return same;
}

bool tinyvoice_check_focus(pid_t pid, AXUIElementRef field) {
    if (!same_focus(pid, field)) return false;
    if (!field) return true;

    CFTypeRef subrole = NULL;
    AXError status = AXUIElementCopyAttributeValue(field, kAXSubroleAttribute, &subrole);
    if (status == kAXErrorNoValue || status == kAXErrorAttributeUnsupported) return true;
    if (status != kAXErrorSuccess || !subrole) return false;
    bool secure = CFEqual(subrole, kAXSecureTextFieldSubrole);
    CFRelease(subrole);
    return !secure;
}

bool tinyvoice_insert_selected_text(pid_t pid, AXUIElementRef field,
                                   const uint8_t *bytes, CFIndex length) {
    if (!field) return false;
    CFTypeRef role = NULL;
    if (AXUIElementCopyAttributeValue(field, kAXRoleAttribute, &role) != kAXErrorSuccess ||
        !role) return false;
    bool is_text = CFEqual(role, kAXTextFieldRole) || CFEqual(role, kAXTextAreaRole);
    CFRelease(role);
    Boolean writable = false;
    if (!is_text ||
        AXUIElementIsAttributeSettable(field, kAXSelectedTextAttribute, &writable) !=
            kAXErrorSuccess || !writable) return false;

    CFStringRef text = CFStringCreateWithBytes(
        kCFAllocatorDefault, bytes, length, kCFStringEncodingUTF8, false);
    if (!text) return false;
    bool inserted = tinyvoice_check_focus(pid, field) &&
        AXUIElementSetAttributeValue(field, kAXSelectedTextAttribute, text) == kAXErrorSuccess;
    CFRelease(text);
    return inserted;
}
