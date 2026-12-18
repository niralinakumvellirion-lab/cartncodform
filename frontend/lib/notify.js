// Embedded admin messages (phase AR7): an App Bridge toast instead of window.alert, which looks out of place
// inside the Shopify admin and can be blocked in the app's iframe.
export function showError(message) {
  try {
    if (typeof window !== 'undefined' && window.shopify && window.shopify.toast) {
      window.shopify.toast.show(message, { isError: true });
      return;
    }
  } catch {
    // fall through to the console
  }
  if (typeof console !== 'undefined') console.warn(message);
}
