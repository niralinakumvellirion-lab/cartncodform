/**
 * next.config.js: a doubled /admin/admin/... URL (what Shopify opens if it joins a discount function's
 * path onto application_url, which already ends in /admin) lands on the real admin page.
 * Security headers: the staff platform on admin.shopireachboost.com can't be framed.
 */
const config = require('../next.config.js');
const { getPathMatch } = require('next/dist/shared/lib/router/utils/path-match');
const { matchHas, compileNonPath } = require('next/dist/shared/lib/router/utils/prepare-destination');

// The headers next.config.js gives a request, matched as Next.js does it (server/lib/router-utils):
// `source` against the path as requested (before middleware rewrites it), has/missing against the
// request, matched params filled into the values; when two rules set the same header, the later wins.
async function headersFor(host, pathname) {
  const req = { headers: { host } };
  const out = {};
  for (const rule of await config.headers()) {
    let params = getPathMatch(rule.source, { strict: true, removeUnnamedParams: true })(pathname);
    if (params && (rule.has || rule.missing)) {
      const hasParams = matchHas(req, {}, rule.has, rule.missing);
      params = hasParams && { ...params, ...hasParams };
    }
    if (!params) continue;
    const fill = (s) => (Object.keys(params).length ? compileNonPath(s, params) : s);
    for (const { key, value } of rule.headers) out[fill(key).toLowerCase()] = fill(value);
  }
  return out;
}

const SHOPIFY_FRAME_CSP = 'frame-ancestors https://admin.shopify.com https://*.myshopify.com';

describe('next.config headers', () => {
  let platform; // what the /platform/:path* rule sets
  beforeAll(async () => {
    const rule = (await config.headers()).find((r) => r.source === '/platform/:path*');
    platform = Object.fromEntries(rule.headers.map(({ key, value }) => [key.toLowerCase(), value]));
  });

  it('the platform rule forbids framing, sniffing, referrers and indexing', () => {
    expect(platform['x-frame-options']).toBe('DENY');
    expect(platform['content-security-policy']).toMatch(/^frame-ancestors 'none'; script-src /);
    expect(platform['content-security-policy']).toContain('connect-src ');
    expect(platform['x-content-type-options']).toBe('nosniff');
    expect(platform['referrer-policy']).toBe('no-referrer');
    expect(platform['x-robots-tag']).toBe('noindex, nofollow');
    expect(platform['cache-control']).toBe('no-store');
  });

  // Live bug: middleware serves /platform/login at admin.shopireachboost.com/login, and the
  // /platform/:path* rule never matched there, so the staff sign-in page could be framed.
  it('admin.shopireachboost.com: every path gets the platform headers', async () => {
    for (const path of ['/', '/login', '/login/', '/staff', '/audit', '/finance', '/stores/demo.myshopify.com', '/platform/login']) {
      expect(await headersFor('admin.shopireachboost.com', path)).toEqual(platform);
    }
    expect(await headersFor('Admin.ShopiReachBoost.com:443', '/login')).toEqual(platform);
  });

  // `next start` let the no-store replace Next's `public, max-age=31536000, immutable` on JS/CSS chunks.
  it('admin.shopireachboost.com: built JS/CSS chunks keep their own cache header', async () => {
    expect(await headersFor('admin.shopireachboost.com', '/_next/static/chunks/webpack-1.js')).toEqual({});
    expect(await headersFor('admin.shopireachboost.com', '/_next/static/css/a.css')).toEqual({});
    expect(await headersFor('admin.shopireachboost.com', '/logo.png')).toEqual(platform);
  });

  it('admin.shopireachboost.com: the platform CSP wins over the Shopify /admin rule', async () => {
    expect(await headersFor('admin.shopireachboost.com', '/admin/settings-page')).toEqual(platform);
  });

  it('one list: the host rule and the /platform rule set the same headers', async () => {
    const rules = await config.headers();
    const hostRule = rules.find((r) => r.has?.some((h) => h.type === 'host'));
    expect(hostRule.has).toEqual([{ type: 'host', value: 'admin.shopireachboost.com' }]);
    expect(hostRule.headers).toBe(rules.find((r) => r.source === '/platform/:path*').headers);
  });

  it('www and the app host are unchanged', async () => {
    for (const host of ['www.shopireachboost.com', 'shopireachboost.com', 'app.shopireachboost.com']) {
      expect(await headersFor(host, '/')).toEqual({});
      expect(await headersFor(host, '/privacy')).toEqual({});
      // Shopify must still be able to frame the embedded admin.
      expect(await headersFor(host, '/admin')).toEqual({ 'content-security-policy': SHOPIFY_FRAME_CSP });
      expect(await headersFor(host, '/admin/settings-page')).toEqual({ 'content-security-policy': SHOPIFY_FRAME_CSP });
    }
  });

  it('/platform/* on any host keeps the platform headers (local dev)', async () => {
    expect(await headersFor('localhost:3030', '/platform')).toEqual(platform);
    expect(await headersFor('localhost:3030', '/platform/login')).toEqual(platform);
  });
});

describe('next.config redirects', () => {
  it('sends /admin/admin/<page> to /admin/<page>, keeping the rest of the path', async () => {
    const rules = await config.redirects();
    const rule = rules.find((r) => r.source === '/admin/admin/:path*');
    expect(rule).toBeTruthy();
    expect(rule.destination).toBe('/admin/:path*');
    expect(rule.permanent).toBe(false);
  });

  it('does not redirect normal admin pages', async () => {
    const rules = await config.redirects();
    expect(rules.filter((r) => r.source.startsWith('/admin/')).map((r) => r.source)).toEqual(['/admin/admin/:path*']);
  });

  // Review 2.1.1: a plan's Redirect URL "/plans" opens on the app's origin, which answered 404.
  it('sends /plans (and every other admin page opened on the root) to /admin/..., query kept by Next.js', async () => {
    const rules = await config.redirects();
    const plans = rules.find((r) => r.source === '/plans/:path*');
    expect(plans).toMatchObject({ destination: '/admin/plans/:path*', permanent: false });
    expect(plans.missing).toEqual([{ type: 'host', value: 'admin.shopireachboost.com' }]);
    for (const page of ['dashboard', 'settings-page', 'customers', 'reviews', 'cod', 'discounts']) {
      expect(rules.find((r) => r.source === `/${page}/:path*`)).toMatchObject({ destination: `/admin/${page}/:path*` });
    }
  });

  it('every redirected name is a real admin page, and none hides a public page', async () => {
    const fs = require('fs');
    const path = require('path');
    const rules = (await config.redirects()).filter((r) => !r.source.startsWith('/admin/'));
    const appDir = path.join(__dirname, '../app');
    for (const r of rules) {
      const page = r.source.split('/')[1];
      expect(fs.existsSync(path.join(appDir, 'admin', page, 'page.js'))).toBe(true);
      expect(fs.existsSync(path.join(appDir, page))).toBe(false);
    }
  });
});
