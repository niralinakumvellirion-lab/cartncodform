/**
 * Phase 78 (Built for Shopify 4.2.3) — is our storefront app embed switched on?
 * Read from App Bridge `shopify.app.extensions()`, so the setup guide reflects the theme without the merchant
 * having to tell us. The embed is the `push-notifications` block (target "body") of the `cartncodform-push`
 * theme app extension.
 */

/** true / false from the extensions list; null when the list says nothing about our embed. */
export function embedActiveFrom(extensions) {
  if (!Array.isArray(extensions)) return null;
  const ext = extensions.find((e) => e && (e.handle === 'cartncodform-push' || e.type === 'theme_app_extension'));
  if (!ext) return null;
  const acts = Array.isArray(ext.activations) ? ext.activations : [];
  const embed = acts.filter((a) => a && (a.handle === 'push-notifications' || a.target === 'body'));
  if (embed.length) return true;
  // Listed but no embed activation: the embed is off in the live theme.
  return ext.status === 'active' && !acts.length ? null : false;
}

/** Ask App Bridge; null when it can't tell (old App Bridge, not embedded, error). */
export async function readEmbedActive(win = typeof window !== 'undefined' ? window : undefined) {
  try {
    const fn = win && win.shopify && win.shopify.app && win.shopify.app.extensions;
    if (typeof fn !== 'function') return null;
    return embedActiveFrom(await fn.call(win.shopify.app));
  } catch (e) {
    return null;
  }
}
