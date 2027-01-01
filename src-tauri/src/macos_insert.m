#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#include <stdint.h>

static Boolean attribute_equals(AXUIElementRef element, CFStringRef attribute,
                               CFStringRef expected) {
    CFTypeRef value = NULL;
    if (AXUIElementCopyAttributeValue(element, attribute, &value) != kAXErrorSuccess ||
        value == NULL) {
        return false;
    }
    Boolean equal = CFEqual(value, expected);
    CFRelease(value);
    return equal;
}

Boolean tinyvoice_insert_selected_text(pid_t pid, const uint8_t *bytes, CFIndex length) {
    AXUIElementRef application = AXUIElementCreateApplication(pid);
    if (application == NULL) return false;

    CFTypeRef focused = NULL;
    AXError status = AXUIElementCopyAttributeValue(
        application, kAXFocusedUIElementAttribute, &focused);
    CFRelease(application);
    if (status != kAXErrorSuccess || focused == NULL) return false;

    Boolean inserted = false;
    if (CFGetTypeID(focused) == AXUIElementGetTypeID()) {
        AXUIElementRef field = (AXUIElementRef)focused;
        pid_t field_pid = 0;
        Boolean writable = false;
        if (AXUIElementGetPid(field, &field_pid) == kAXErrorSuccess && field_pid == pid &&
            (attribute_equals(field, kAXRoleAttribute, kAXTextFieldRole) ||
             attribute_equals(field, kAXRoleAttribute, kAXTextAreaRole)) &&
            !attribute_equals(field, kAXSubroleAttribute, kAXSecureTextFieldSubrole) &&
            AXUIElementIsAttributeSettable(field, kAXSelectedTextAttribute, &writable) ==
                kAXErrorSuccess && writable) {
            CFStringRef text = CFStringCreateWithBytes(
                kCFAllocatorDefault, bytes, length, kCFStringEncodingUTF8, false);
            if (text != NULL) {
                @autoreleasepool {
                    if (NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier == pid) {
                        inserted = AXUIElementSetAttributeValue(
                            field, kAXSelectedTextAttribute, text) == kAXErrorSuccess;
                    }
                }
                CFRelease(text);
            }
        }
    }
    CFRelease(focused);
    return inserted;
}
