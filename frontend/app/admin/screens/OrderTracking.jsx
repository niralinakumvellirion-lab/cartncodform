'use client';

/**
 * Order tracking (phase 144, approved preview docs/previews/order-tracking-preview.html).
 * First visit: Turn on. After that two tabs: the page's link and look with its preview, and the orders on their
 * way (last 60 days, one page at a time). The live preview is the shopper's real page
 * (backend/utils/trackingPage.js) with a made-up order, so nothing about the page is drawn twice. Phase 148:
 * Mobile and Desktop previews. Phase 191: the look every admin page has; Save stays at the foot of the sheet.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { apiGet, apiSend } from '../../../lib/api';
import { formatMoney, useStoreProduct } from '../../../lib/storeProduct';
import { Button, Empty, Field, Foot, Loading, Note, Option, Page, Pick, Places, Section, Seg, Side, Switch, Window } from '../look';
import { Hex } from './discountParts';

const CORNERS = [[0, 'Square'], [10, 'Rounded'], [26, 'Pill']];
const TABS = [
  ['attempted', 'Delivery attempted', ['attempted']],
  ['notdelivered', 'Not delivered', ['notdelivered']],
  ['ofd', 'Out for delivery', ['ofd']],
  ['way', 'On the way', ['shipped', 'way', 'pickup']],
  ['delivered', 'Delivered', ['delivered', 'pickedup']],
];
const TONE = { attempted: 'wait', notdelivered: 'wait', ofd: 'tap', pickup: 'tap', delivered: 'ok', pickedup: 'ok' };

/** All, then each stage that has orders. "+" while Shopify has more pages than are loaded. */
export function orderTabs(orders, more) {
  const n = (list) => `${list.length}${more ? '+' : ''}`;
  return [{ id: 'all', label: `All ${n(orders)}`, rows: orders }].concat(TABS.map(([id, label, states]) => {
    const rows = orders.filter((o) => states.includes(o.state));
    return { id, label: `${label} ${n(rows)}`, rows };
  }).filter((t) => t.rows.length));
}

/** Copies text. Shopify's admin frame can block the clipboard; the older way still works there. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    const box = document.createElement('textarea');
    box.value = text;
    box.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.appendChild(box);
    box.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    box.remove();
    return ok;
  }
}

/** true on a tablet or computer. Also true where the browser can't say (first server render). */
function useWide(query = '(min-width: 760px)') {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const m = window.matchMedia(query);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return wide;
}

const Box = ({ width }) => (
  <svg width={width} viewBox="0 0 200 206" aria-hidden="true">
    <ellipse cx="102" cy="180" rx="84" ry="19" fill="#000" opacity=".07" />
    <path d="M20 78l80 40v84l-80-40z" fill="#CFA271" /><path d="M180 78l-80 40v84l80-40z" fill="#B98754" /><path d="M100 38l80 40-80 40-80-40z" fill="#E4BF93" />
    <path d="M53.6 61.2l12.8-6.4 80 40-12.8 6.4z" fill="#F4E3CB" /><path d="M133.6 101.2l12.8-6.4v25l-12.8 6.4z" fill="#E3CDAF" />
    <path d="M33 128l34 17v25l-34-17z" fill="#FFFDF9" /><path d="M39 138l22 11M39 145l14 7" stroke="#B9AB9A" strokeWidth="2.6" strokeLinecap="round" />
    <ellipse cx="100" cy="78" rx="13" ry="6" fill="#000" opacity=".16" /><path d="M100 78C88 60 78 48 78 34a22 22 0 0 1 44 0c0 14-10 26-22 44z" fill="#241C15" /><circle cx="100" cy="34" r="8.5" fill="#FFFDF9" />
  </svg>
);

// Real sizes; the preview is laid out at these and scaled down to fit. Phone: screen 390 x 844 plus its edge.
const PHONE = { w: 414, h: 868 };
const DESK = { w: 1024, h: 700, bar: 38 };
const DEVICES = [['mobile', 'Mobile'], ['desktop', 'Desktop']];

/** How much to shrink the phone or the browser page so that all of it fits. big = the full-screen preview. */
export function fitScale(device, width, viewport, big) {
  if (device === 'desktop') return big ? Math.min(width / DESK.w, Math.max(300, viewport - 140 - DESK.bar) / DESK.h, 1.2) : width / DESK.w;
  const height = big ? Math.max(400, viewport - 130) : Math.min(680, Math.max(420, viewport - 160));
  return Math.min(width / PHONE.w, height / PHONE.h, 1);
}

/** The phone or browser window around the preview. Same elements for both, so switching never reloads the page. */
function Fit({ device, url, big, label, children }) {
  const box = useRef(null);
  const [size, setSize] = useState({ w: 440, h: 768 });
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === 'undefined') return undefined;
    const read = () => { if (box.current && box.current.clientWidth) setSize({ w: box.current.clientWidth, h: window.innerHeight }); };
    const ro = new ResizeObserver(read);
    ro.observe(box.current);
    window.addEventListener('resize', read);
    return () => { ro.disconnect(); window.removeEventListener('resize', read); };
  }, []);
  return (
    <div ref={box} className="otx-fit" {...(label ? { role: 'group', 'aria-label': label } : {})}>
      <div className={`otx-dvc is-${device}`} style={{ '--s': fitScale(device, size.w, size.h - (big ? 90 : 150), big) }}>
        <div className="otx-body">
          <div className="otx-chrome" aria-hidden="true">
            {device === 'desktop' ? (
              <><i /><i /><i /><span><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg><b>{url}</b></span></>
            ) : (
              <><b>9:41</b><em /><svg width="68" height="16" viewBox="0 0 68 16" fill="currentColor"><rect x="0" y="9" width="3" height="5" rx="1" /><rect x="5" y="6.500" width="3" height="7.500" rx="1" /><rect x="10" y="4" width="3" height="10" rx="1" /><rect x="15" y="1.500" width="3" height="12.500" rx="1" /><path d="M31 2.500c-3 0-5.700 1.200-7.600 3.100l1.500 1.600a8.700 8.700 0 0 1 12.200 0l1.500-1.600A10.800 10.800 0 0 0 31 2.500zm0 4.300c-1.800 0-3.400.7-4.600 1.900L31 13.500l4.600-4.800A6.500 6.500 0 0 0 31 6.800z" /><rect x="43.500" y="2" width="20" height="11" rx="3.200" fill="none" stroke="currentColor" opacity=".45" /><rect x="45.200" y="3.700" width="16.600" height="7.600" rx="1.800" /><path d="M65 5.600v3.800c.8-.3 1.300-1 1.300-1.900S65.800 5.900 65 5.600z" opacity=".5" /></svg></>
            )}
          </div>
          <div className="otx-screen">{children}</div>
        </div>
      </div>
    </div>
  );
}

/** The shopper's page. Colours and the store's own product are sent in as they change. */
function PagePreview({ html, settings, product }) {
  const frame = useRef(null);
  const send = useCallback(() => {
    const w = frame.current && frame.current.contentWindow;
    if (!w) return;
    const { look, button, buttonText, corners } = settings;
    w.postMessage({
      type: 'ccft', look, button, buttonText, corners,
      product: product && product.price != null ? { title: product.title, image: product.image, price: formatMoney(product.price, product.currency) } : null,
    }, '*');
  }, [settings, product]);
  useEffect(send, [send]);
  return <iframe ref={frame} title="Tracking page preview" sandbox="allow-scripts" srcDoc={html} onLoad={send} />;
}

function Orders({ list, onMore, onRetry, wide }) {
  const [tab, setTab] = useState('all');
  const { orders, next, loading, error } = list;
  if (!orders.length && loading) return <Loading label="Loading your orders" />;
  if (!orders.length && !next) {
    return error
      ? <Empty title={error} action={<Button onClick={onRetry}>Try again</Button>} />
      : <Empty title="No shipped orders in the last 60 days" action={<a className="lo-btn" href="shopify://admin/orders">Open orders</a>} />;
  }
  const tabs = orderTabs(orders, !!next);
  const on = tabs.find((t) => t.id === tab) || tabs[0];
  const choices = tabs.map((t) => [t.id, t.label]);
  return (
    <section aria-label="Shipped orders">
      <div className="otx-top">
        {wide ? <Seg label="Delivery status" value={on.id} list={choices} onChange={setTab} /> : <Pick label="Delivery status" value={on.id} list={choices} onChange={setTab} />}
        <span className="lo-q">Last 60 days</span>
      </div>
      <table className="lo-t">
        {wide ? <thead><tr><th scope="col">Order</th><th scope="col" className="otx-it">Items</th><th scope="col">Courier</th><th scope="col">Status</th><th scope="col">Delivery</th><th scope="col" className="is-r">To collect</th></tr></thead> : null}
        <tbody>
          {on.rows.map((o) => (
            <tr key={o.id}>
              <td><a className="lo-a" href={`shopify://admin/orders/${o.id}`}>{o.name}</a></td>
              {wide ? (
                <>
                  <td className="otx-it" title={o.items}>{o.items}</td>
                  <td>{o.url ? <a className="lo-a" href={o.url} target="_blank" rel="noopener noreferrer">{o.courier}</a> : o.courier || '–'}</td>
                </>
              ) : null}
              <td><span className={`lo-ch${TONE[o.state] ? ` is-${TONE[o.state]}` : ''}`}>{o.status}</span></td>
              {wide ? <td>{o.date || '–'}</td> : null}
              <td className="is-r">{o.collect}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {error ? <p className="lo-er otx-more" role="alert">{error}</p> : null}
      {next ? <div className="otx-more"><Button kind="l" onClick={onMore} disabled={loading}>{loading ? 'Loading…' : 'Show more'}</Button></div> : null}
    </section>
  );
}

const NO_ORDERS = { orders: [], next: null, loading: true, error: '' };

export default function OrderTracking({ shop }) {
  const base = `/api/order-tracking/${encodeURIComponent(shop)}`;
  const wide = useWide();
  const product = useStoreProduct(shop);
  const [config, setConfig] = useState(null); // { settings, saved, pageUrl } as saved
  const [settings, setSettings] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [html, setHtml] = useState('');
  const [list, setList] = useState(NO_ORDERS);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [sheet, setSheet] = useState(false); // the large preview
  const [tab, setTab] = useState('page');
  const [device, setDevice] = useState('mobile');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const d = await apiGet(`${base}/config`);
      setConfig(d);
      setSettings(d.settings);
    } catch (e) {
      setLoadError(e.message || 'Could not load order tracking.');
    }
  }, [base]);
  useEffect(() => { if (shop) load(); }, [shop, load]);
  useEffect(() => {
    if (!shop) return undefined;
    let alive = true;
    apiGet(`${base}/preview`).then((d) => { if (alive) setHtml(d.html || ''); }).catch(() => {}); // no preview then
    return () => { alive = false; };
  }, [shop, base]);

  const loadOrders = useCallback(async (after) => {
    setList((l) => ({ ...l, loading: true, error: '' }));
    try {
      const d = await apiGet(`${base}/orders${after ? `?after=${encodeURIComponent(after)}` : ''}`);
      setList((l) => {
        const seen = new Set(after ? l.orders.map((o) => o.id) : []);
        return { orders: (after ? l.orders : []).concat(d.orders.filter((o) => !seen.has(o.id))), next: d.next, loading: false, error: '' };
      });
    } catch (e) {
      setList((l) => ({ ...l, loading: false, error: e.message || 'Could not load orders from Shopify.' }));
    }
  }, [base]);
  const started = !!(config && config.saved);
  useEffect(() => { if (started) loadOrders(''); }, [started, loadOrders]);

  async function save(next) {
    setSaving(true);
    setError('');
    try {
      const d = await apiSend(`${base}/config`, 'PUT', { settings: next });
      setConfig(d);
      setSettings(d.settings);
      setJustSaved(true);
    } catch (e) {
      setError(e.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }
  const change = (patch) => { setSettings((s) => ({ ...s, ...patch })); setJustSaved(false); };
  async function copyLink() {
    setError('');
    if (await copyText(config.pageUrl)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else setError(`Could not copy. The link is ${config.pageUrl}`);
  }

  const css = <InlineStyle css={CSS} />;
  if (!config) {
    return (
      <Page title="Order tracking">
        {loadError ? <Empty title={loadError} action={<Button onClick={load}>Try again</Button>} /> : <Loading label="Loading order tracking" />}
      </Page>
    );
  }

  // Off: shoppers have no page, so there is nothing to preview (phase 151).
  const preview = html && settings.enabled ? <PagePreview html={html} settings={settings} product={product} /> : null;
  const url = config.pageUrl.replace('https://', '');
  const devices = <Places label="Preview size" value={device} list={DEVICES} onChange={setDevice} />;
  const problem = error ? <Note bad onClose={() => setError('')}>{error}</Note> : null;

  if (!started) {
    return (
      <Page title="Order tracking" note={problem}>
        {css}
        <div className="otx-0">
          <Box width={wide ? 190 : 150} />
          <Empty title="Show shoppers where their order is" action={(
            <Button disabled={saving} onClick={() => save({ ...settings, enabled: true })}>{saving ? 'Turning on…' : 'Turn on'}</Button>
          )} />
        </div>
      </Page>
    );
  }

  const dirty = JSON.stringify(settings) !== JSON.stringify(config.settings);
  const colour = (key, label) => (
    <div className="lo-f">{label}<div><Hex label={`${label} hex`} pick={label} value={settings[key]} onPick={(v) => change({ [key]: v.toUpperCase() })} /></div></div>
  );
  const onPage = tab === 'page';
  return (
    <Page
      title="Order tracking"
      right={<span className="lo-on is-q">Show tracking page<Switch on={settings.enabled} label="Show tracking page" disabled={saving} onChange={(enabled) => save({ ...settings, enabled })} /></span>}
      note={problem}
      tabs={[
        { id: 'page', name: 'Tracking page', icon: 'near', tone: 'look' },
        { id: 'orders', name: 'Shipped orders', icon: 'truck', tone: 'done', count: list.orders.length ? ` ${list.orders.length}${list.next ? '+' : ''}` : null },
      ]}
      tab={tab}
      onTab={setTab}
      side={onPage && wide && preview ? (
        <Side auto role="complementary" aria-label="Preview">
          {devices}
          <Fit device={device} url={url}>{preview}</Fit>
          <Button kind="w" onClick={() => setSheet(true)}>Open large preview</Button>
        </Side>
      ) : null}
    >
      {css}
      {!onPage ? <Orders list={list} wide={wide} onMore={() => loadOrders(list.next)} onRetry={() => loadOrders('')} />
        : !settings.enabled ? <Empty title="The tracking page is off" /> : (<>
          <Section title="Page link">
            <div className="otx-ln">
              <span className="otx-url">{url}</span>
              <Button kind="l" small onClick={copyLink}>{copied ? 'Copied' : 'Copy'}</Button>
              <Button kind="l" small href={`https://${shop}/admin/menus`} onClick={copyLink}>Add to menu</Button>
            </div>
          </Section>
          <Section title="Look">
            <div className="otx-lk" role="radiogroup" aria-label="Look">
              {[['store', 'Match my store'], ['own', 'My own colours']].map(([id, label]) => (
                <Option key={id} box name="otx-look" checked={settings.look === id} onChange={() => change({ look: id })}>{label}</Option>
              ))}
            </div>
            {settings.look === 'own' ? (
              <div className="otx-own">
                {colour('button', 'Button')}
                {colour('buttonText', 'Button text')}
                <Field label="Corners"><select className="lo-i" value={settings.corners} onChange={(e) => change({ corners: Number(e.target.value) })}>
                  {CORNERS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select></Field>
              </div>
            ) : null}
          </Section>
        </>)}
      {onPage || dirty ? (
        <div className="otx-bar" role="region" aria-label="Save changes">
          <Foot stick>
            {dirty ? <Button kind="l" disabled={saving} onClick={() => { setSettings(config.settings); setError(''); }}>Discard</Button>
              : onPage && !wide && preview ? <Button kind="l" onClick={() => setSheet(true)}>Preview</Button> : null}
            <Button disabled={!dirty || saving} onClick={() => save(settings)}>{saving ? 'Saving…' : justSaved && !dirty ? 'Saved' : 'Save'}</Button>
          </Foot>
        </div>
      ) : null}
      {sheet && preview ? (
        <Window title="Preview" wide onClose={() => setSheet(false)}>
          <div className="otx-lg"><Side auto>{devices}<Fit device={device} url={url} big>{preview}</Fit></Side></div>
        </Window>
      ) : null}
    </Page>
  );
}

const CSS = `
.otx-bar{display:contents}
.otx-top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:10px 12px 14px}
.otx-it{max-width:340px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.otx-more{padding:14px 12px 6px;text-align:center}
.otx-0{display:flex;flex-direction:column;align-items:center;padding:72px 0 48px}.otx-0 .lo-no{flex:none;min-height:0;padding-top:22px}
.otx-ln{display:flex;align-items:center;gap:8px}.otx-url{flex:1;min-width:0;overflow:hidden;color:#57534E;text-overflow:ellipsis;white-space:nowrap}
.otx-lk{display:grid;grid-template-columns:1fr 1fr;gap:10px}.otx-own{display:flex;flex-wrap:wrap;gap:16px 28px;margin-top:18px}.otx-own .ds-hx{display:flex}.otx-own select{width:140px}
.ds-hx{width:128px}.ds-hx .lo-i{padding:0 10px 0 8px}.ds-hx input[type=color]{flex:none;width:22px;height:22px;margin-left:10px;padding:0;border:0;border-radius:50%;background:none;cursor:pointer}.ds-hx input[type=color]::-webkit-color-swatch-wrapper{padding:0}.ds-hx input[type=color]::-webkit-color-swatch{border:0;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(28,25,23,.18)}
.otx-fit{align-self:stretch;margin:auto 0}.otx-lg .lo-dk{position:relative;top:0;height:auto;min-height:0}
.otx-dvc{margin:0 auto}
.otx-screen{overflow:hidden;background:#fff}
.otx-screen iframe{display:block;border:0;transform-origin:top left}
.otx-dvc.is-mobile{width:calc(var(--s)*414px);height:calc(var(--s)*868px)}
.is-mobile .otx-body{position:relative;width:414px;height:868px;padding:12px;border-radius:62px;background:#0B0B0D;box-shadow:inset 0 0 0 2px #3C3D42,0 0 0 1px #1D1E21,0 26px 50px -14px rgba(16,24,40,.38),0 8px 18px rgba(16,24,40,.12);transform:scale(var(--s));transform-origin:top left}
.is-mobile .otx-body::before{content:"";position:absolute;top:190px;left:-4px;width:4px;height:58px;border-radius:3px 0 0 3px;background:#1D1E21;box-shadow:0 74px 0 #1D1E21}
.is-mobile .otx-body::after{content:"";position:absolute;bottom:20px;left:137px;width:140px;height:5px;border-radius:5px;background:#111;pointer-events:none}
.is-mobile .otx-chrome{position:relative;display:flex;align-items:center;justify-content:space-between;height:52px;padding:4px 26px 0 40px;border-radius:50px 50px 0 0;background:#fff;color:#111}
.is-mobile .otx-chrome b{font-size:17px;font-weight:650;letter-spacing:-.01em}
.is-mobile .otx-chrome em{position:absolute;top:11px;left:135px;width:120px;height:34px;border-radius:20px;background:#0B0B0D}
.is-mobile .otx-screen{height:792px;padding-bottom:22px;border-radius:0 0 50px 50px}
.is-mobile .otx-screen iframe{width:390px;height:770px}
.otx-dvc.is-desktop{width:calc(var(--s)*1024px);border-radius:10px;box-shadow:0 0 0 1px rgba(16,24,40,.12),0 22px 40px -14px rgba(16,24,40,.28),0 6px 14px rgba(16,24,40,.07)}
.is-desktop .otx-body{overflow:hidden;border-radius:10px;background:#fff}
.is-desktop .otx-chrome{display:flex;align-items:center;gap:6px;height:38px;padding:0 12px;border-bottom:1px solid #E1E3E6;background:#ECEEF1}
.is-desktop .otx-chrome i{flex:none;width:9px;height:9px;border-radius:50%;background:#FF5F57}
.is-desktop .otx-chrome i:nth-child(2){background:#FEBC2E}
.is-desktop .otx-chrome i:nth-child(3){background:#28C840}
.is-desktop .otx-chrome span{display:flex;align-items:center;justify-content:center;gap:5px;flex:1;min-width:0;height:24px;margin:0 27px 0 12px;padding:0 10px;border-radius:7px;background:#fff;color:#616161}
.is-desktop .otx-chrome svg{flex:none}
.is-desktop .otx-chrome b{overflow:hidden;font-size:11px;font-weight:500;text-overflow:ellipsis;white-space:nowrap}
.is-desktop .otx-screen{height:calc(var(--s)*700px)}
.is-desktop .otx-screen iframe{width:1024px;height:700px;transform:scale(var(--s))}
@media (max-width:1099px){.lo-t .otx-it{max-width:180px}}
@media (max-width:759px){.otx-ln{flex-wrap:wrap}.otx-url{flex:0 0 100%}.otx-own{gap:16px}.otx-top{padding:8px 10px}.otx-top .lo-sel{font-size:16px;font-weight:550}.otx-0{padding:36px 0 20px}.lo-t td{padding:8px 10px}.otx-lg .lo-dk{padding:14px 10px 18px}}
`;
