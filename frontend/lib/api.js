// Central place for the backend base URL + a small fetch helper.
export const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:4000';

import { checkSuspended, checkPlanRequired } from './checkSuspended';
export { checkSuspended };

// fetch() rejects with a bare "TypeError: Failed to fetch" for any network-level
// failure (backend down, wrong port, CORS blocked, DNS). Turn that into a
// message that actually says what to check.
function describeNetworkError(err, method, url) {
  const raw = err && err.message ? err.message : String(err);
  // Technical detail for the console only; merchants get plain words (phase AR7).
  console.warn(`[api] ${method} ${url} network error: ${raw}`);
  if (err instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(raw)) {
    return 'We could not reach ShopiReachBoost. Check your connection and try again.';
  }
  return raw;
}

// Text a merchant sees when a request fails without its own error message (phase AR7).
function failText(method, path, status) {
  console.warn(`[api] ${method} ${path} failed (${status})`);
  return `Something went wrong (${status}). Please try again.`;
}

// Auth is a Shopify App Bridge session token. App Bridge is loaded
// synchronously by a plain <script> in the root layout <head>, so by the time
// any api call runs window.shopify is normally already there; the short poll
// below just covers the first render. window.shopify.idToken() returns a
// fresh, short-lived JWT and caches/refreshes internally — no caching here.
async function getAuthToken() {
  if (typeof window === 'undefined') {
    throw new Error('Not running in browser');
  }
  let waited = 0;
  while (!window.shopify) {
    if (waited >= 10000) {
      throw new Error('App Bridge did not initialize');
    }
    await new Promise(resolve => setTimeout(resolve, 100));
    waited += 100;
  }
  return await window.shopify.idToken();
}

export async function apiGet(path) {
  const url = `${BACKEND_URL}${path}`;
  const token = await getAuthToken();
  const headers = token ? { Authorization: `Bearer ${token}` } : {};

  let res;
  try {
    res = await fetch(url, { cache: 'no-store', headers });
  } catch (err) {
    throw new Error(describeNetworkError(err, 'GET', url));
  }

  // App Bridge session tokens live ~1 minute. On a 401, wait briefly (App
  // Bridge needs a moment to mint a new one) then retry ONCE with a fresh token.
  if (res.status === 401) {
    await new Promise((r) => setTimeout(r, 500));
    const freshToken = await getAuthToken();
    let retryRes;
    try {
      retryRes = await fetch(url, {
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${freshToken}`,
          'Content-Type': 'application/json',
        },
      });
    } catch (err) {
      throw new Error(describeNetworkError(err, 'GET', url));
    }
    if (!retryRes.ok) {
      const err = await retryRes.json().catch(() => ({}));
      checkSuspended(retryRes.status, err);
      checkPlanRequired(retryRes.status, err);
      throw new Error(err.error || failText('GET', path, retryRes.status));
    }
    return retryRes.json();
  }

  if (!res.ok) {
    let bodyText = '';
    let bodyJson = {};
    try {
      bodyText = await res.text();
      bodyJson = JSON.parse(bodyText);
    } catch {}
    checkSuspended(res.status, bodyJson);
    checkPlanRequired(res.status, bodyJson);
    throw new Error(bodyJson.error || failText('GET', path, res.status));
  }
  return res.json();
}

// 30s client-side cutoff so a hung backend request doesn't leave the UI
// showing "Saving..." indefinitely — fetch() has no built-in timeout.
const REQUEST_TIMEOUT_MS = 30000;

async function fetchWithTimeout(url, options, method, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Request timed out');
    throw new Error(describeNetworkError(err, method, url));
  } finally {
    clearTimeout(timer);
  }
}

// Build a full admin.shopify.com embedded-app URL.
// Falls back to the relative path if shop is absent or not a myshopify.com domain.
export function buildShopifyAdminAppUrl(shop, path) {
  if (!shop || !shop.endsWith('.myshopify.com')) return path;
  const storeHandle = shop.replace(/\.myshopify\.com$/, '');
  // Live app: 'cartncod-form'. The dev app sets NEXT_PUBLIC_SHOPIFY_APP_HANDLE in .env.development.local.
  const appHandle = process.env.NEXT_PUBLIC_SHOPIFY_APP_HANDLE || 'cartncod-form';
  return `https://admin.shopify.com/store/${storeHandle}/apps/${appHandle}${path}`;
}

// timeoutMs: only for a call that is slow by nature, such as copying a video.
export async function apiSend(path, method, body, timeoutMs) {
  const url = `${BACKEND_URL}${path}`;
  const token = await getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const res = await fetchWithTimeout(url, {
    method,
    headers,
    body: JSON.stringify(body),
  }, method, timeoutMs);

  // App Bridge session tokens live ~1 minute. On a 401, wait briefly then
  // retry ONCE with a fresh token.
  if (res.status === 401) {
    await new Promise((r) => setTimeout(r, 500));
    const freshToken = await getAuthToken();
    const retryRes = await fetchWithTimeout(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freshToken}`,
      },
      body: JSON.stringify(body),
    }, method, timeoutMs);
    if (!retryRes.ok) {
      const err = await retryRes.json().catch(() => ({}));
      checkSuspended(retryRes.status, err);
      checkPlanRequired(retryRes.status, err);
      throw new Error(err.error || failText(method, path, retryRes.status));
    }
    return retryRes.json().catch(() => ({}));
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    checkSuspended(res.status, data);
    checkPlanRequired(res.status, data);
    const err = new Error(data.error || failText(method, path, res.status));
    if (data.field) err.field = data.field;
    throw err;
  }
  return data;
}
