/**
 * The CSS variable (on <html>) for where toasts sit above the bottom of the screen on
 * phones: set by BottomBar, read by the toaster (NotificationsProvider). On its own
 * so the layout need not import the providers.
 */
export const TOAST_OFFSET_VAR = "--toast-offset-bottom";
