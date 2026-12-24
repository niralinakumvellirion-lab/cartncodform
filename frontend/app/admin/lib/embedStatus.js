/**
 * Phase 78 (Built for Shopify 4.2.3) — is our storefront app embed switched on?
 * Read from App Bridge `shopify.app.extensions()`, so the setup guide reflects the theme without the merchant
 * having to tell us. The embed is the `push-notifications` block (target "body") of the `cartncodform-push`
 * theme app extension.
 */

/**
 * true / false from the extensions list; null when the list says nothing about our embed.
 * Shopify lists every block of the extension, switched on or not, each with its own `status`:
 * 'active' = on in the published theme, 'available' / 'unavailable' = off. So being listed means nothing.
 */
export function embedActiveFrom(extensions) {
  if (!Array.isArray(extensions)) return null;
  const blocks = extensions
    .filter((e) => e && e.type === 'theme_app_extension' && Array.isArray(e.activations))
    .flatMap((e) => e.activations);
  const embed = blocks.find((b) => b && b.handle === 'push-notifications');
  if (!embed || typeof embed.status !== 'string') return null;
  return embed.status === 'active';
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
