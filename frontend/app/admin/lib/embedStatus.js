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
  const blocks = blocksFrom(extensions);
  return blocks && 'push-notifications' in blocks ? blocks['push-notifications'] : null;
}

/**
 * Phase 180: every block of our theme app extension -> { 'cod-button': true, 'reels': false, … }: is it in the
 * published theme? A block without a status is left out. null when the list says nothing about our blocks.
 */
export function blocksFrom(extensions) {
  if (!Array.isArray(extensions)) return null;
  const blocks = extensions
    .filter((e) => e && e.type === 'theme_app_extension' && Array.isArray(e.activations))
    .flatMap((e) => e.activations)
    .filter((b) => b && b.handle && typeof b.status === 'string');
  return blocks.length ? Object.fromEntries(blocks.map((b) => [b.handle, b.status === 'active'])) : null;
}

/** Ask App Bridge; null when it can't tell (old App Bridge, not embedded, error). */
export async function readBlocks(win = typeof window !== 'undefined' ? window : undefined) {
  try {
    const fn = win && win.shopify && win.shopify.app && win.shopify.app.extensions;
    if (typeof fn !== 'function') return null;
    return blocksFrom(await fn.call(win.shopify.app));
  } catch (e) {
    return null;
  }
}

/** The app embed alone: true / false / null (unknown). */
export async function readEmbedActive(win) {
  const blocks = await readBlocks(win);
  return blocks && 'push-notifications' in blocks ? blocks['push-notifications'] : null;
}
