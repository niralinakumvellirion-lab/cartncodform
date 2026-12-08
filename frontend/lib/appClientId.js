// The App Bridge key (client ID) for the store opening the admin. Early-access stores run their own
// custom app ("ShopiReachBoost AI T001", ...) on this same frontend, so the key comes from the backend
// (GET /api/app-config?shop=). Falls back to NEXT_PUBLIC_SHOPIFY_CLIENT_ID on any miss.

export const CLIENT_ID_HEADER = 'x-ccf-client-id';

const CACHE_MS = 5 * 60 * 1000;
const cache = new Map(); // shop -> { clientId, at }

const SHOP_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const ID_RE = /^[a-zA-Z0-9]{16,64}$/;

export function defaultClientId() {
  return process.env.NEXT_PUBLIC_SHOPIFY_CLIENT_ID || '';
}

export async function clientIdForShop(rawShop, fetchImpl = fetch) {
  const shop = String(rawShop || '').trim().toLowerCase();
  if (!SHOP_RE.test(shop)) return defaultClientId();

  const hit = cache.get(shop);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.clientId;

  try {
    const base = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:4000').replace(/\/+$/, '');
    const res = await fetchImpl(`${base}/api/app-config?shop=${encodeURIComponent(shop)}`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return defaultClientId();
    const data = await res.json();
    const clientId = ID_RE.test(data?.clientId || '') ? data.clientId : defaultClientId();
    cache.set(shop, { clientId, at: Date.now() });
    return clientId;
  } catch {
    return defaultClientId();
  }
}
