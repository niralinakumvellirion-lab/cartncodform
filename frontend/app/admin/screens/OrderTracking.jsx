'use client';

/**
 * Order tracking (phase 144, approved preview docs/previews/order-tracking-preview.html).
 * First visit: Turn on. After that: the page's switch, link and look, and the orders on their way (last 60
 * days, one page at a time). The live preview is the shopper's real page (backend/utils/trackingPage.js) with
 * a made-up order, so nothing about the page is drawn twice.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { ShimmerCard } from '../components/Shimmer';
import { apiGet, apiSend } from '../../../lib/api';
import { formatMoney, useStoreProduct } from '../../../lib/storeProduct';

const CORNERS = [[0, 'Square'], [10, 'Rounded'], [26, 'Pill']];
const TABS = [
  ['attempted', 'Delivery attempted', ['attempted']],
  ['notdelivered', 'Not delivered', ['notdelivered']],
  ['ofd', 'Out for delivery', ['ofd']],
  ['way', 'On the way', ['shipped', 'way', 'pickup']],
  ['delivered', 'Delivered', ['delivered', 'pickedup']],
];
const TONE = { attempted: 'warn', notdelivered: 'warn', ofd: 'info', pickup: 'info', delivered: 'ok', pickedup: 'ok' };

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

const Out = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 16L17 7M9.5 7H17v7.5" /></svg>
);
const Box = ({ width }) => (
  <svg width={width} viewBox="0 0 200 206" aria-hidden="true">
    <ellipse cx="102" cy="180" rx="84" ry="19" fill="#000" opacity=".07" />
    <path d="M20 78l80 40v84l-80-40z" fill="#CFA271" /><path d="M180 78l-80 40v84l80-40z" fill="#B98754" /><path d="M100 38l80 40-80 40-80-40z" fill="#E4BF93" />
    <path d="M53.6 61.2l12.8-6.4 80 40-12.8 6.4z" fill="#F4E3CB" /><path d="M133.6 101.2l12.8-6.4v25l-12.8 6.4z" fill="#E3CDAF" />
    <path d="M33 128l34 17v25l-34-17z" fill="#FFFDF9" /><path d="M39 138l22 11M39 145l14 7" stroke="#B9AB9A" strokeWidth="2.6" strokeLinecap="round" />
    <ellipse cx="100" cy="78" rx="13" ry="6" fill="#000" opacity=".16" /><path d="M100 78C88 60 78 48 78 34a22 22 0 0 1 44 0c0 14-10 26-22 44z" fill="#241C15" /><circle cx="100" cy="34" r="8.5" fill="#FFFDF9" />
  </svg>
);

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
  if (!orders.length && loading) return <div className="otx-gap"><ShimmerCard lines={5} /></div>;
  if (!orders.length && !next) {
    return (
      <section className="otx-card otx-zero" aria-label="Shipped orders">
        {error ? null : <Box width={120} />}
        <h2 className="otx-h">{error || 'No shipped orders in the last 60 days'}</h2>
        {error ? <button type="button" className="otx-btn" onClick={onRetry}>Try again</button>
          : <a className="otx-btn" href="shopify://admin/orders">Open orders<Out /></a>}
      </section>
    );
  }
  const tabs = orderTabs(orders, !!next);
  const on = tabs.find((t) => t.id === tab) || tabs[0];
  return (
    <section className="otx-card" aria-label="Shipped orders">
      <h2 className="otx-h otx-otop">Shipped orders, last 60 days</h2>
      <div className="otx-tabs" role="tablist" aria-label="Delivery status">
        {tabs.map((t) => <button key={t.id} type="button" role="tab" aria-selected={t.id === on.id} onClick={() => setTab(t.id)}>{t.label}</button>)}
      </div>
      <table className="otx-orders">
        {wide ? <thead><tr><th scope="col">Order</th><th scope="col">Items</th><th scope="col">Courier</th><th scope="col">Status</th><th scope="col">Delivery</th><th scope="col">To collect</th></tr></thead> : null}
        <tbody>
          {on.rows.map((o) => (
            <tr key={o.id}>
              <td><a href={`shopify://admin/orders/${o.id}`}>{o.name}</a></td>
              {wide ? (
                <>
                  <td className="otx-item" title={o.items}>{o.items}</td>
                  <td className="otx-cour" title={o.courier}>{o.url ? <a href={o.url} target="_blank" rel="noopener noreferrer">{o.courier}</a> : o.courier || '–'}</td>
                </>
              ) : null}
              <td><span className={`otx-badge is-${TONE[o.state] || 'plain'}`}>{o.status}</span></td>
              {wide ? <td>{o.date || '–'}</td> : null}
              <td>{o.collect}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {error ? <p className="otx-err otx-more" role="alert">{error}</p> : null}
      {next ? <div className="otx-more"><button type="button" className="otx-btn" onClick={onMore} disabled={loading}>{loading ? 'Loading…' : 'Show more'}</button></div> : null}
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
  const [sheet, setSheet] = useState(false);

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

  if (!config) {
    return (
      <div className={`otx ${wide ? 'is-wide' : 'is-phone'}`}>
        <InlineStyle css={CSS} />
        <header className="otx-head"><h1>Order tracking</h1></header>
        {loadError ? (
          <section className="otx-card otx-zero"><h2 className="otx-h">{loadError}</h2><button type="button" className="otx-btn" onClick={load}>Try again</button></section>
        ) : <ShimmerCard lines={5} />}
      </div>
    );
  }

  const preview = html ? <PagePreview html={html} settings={settings} product={product} /> : null;
  const phone = preview ? <div className="otx-fit">{preview}</div> : null;
  const side = wide && phone ? <aside className="otx-card otx-side" aria-label="Preview">{phone}</aside> : null;

  if (!started) {
    return (
      <div className={`otx ${wide ? 'is-wide' : 'is-phone'}`}>
        <InlineStyle css={CSS} />
        <header className="otx-head"><h1>Order tracking</h1></header>
        <div className={wide ? 'otx-cols is-first' : undefined}>
          <section className="otx-card otx-zero otx-day1">
            <Box width={wide ? 210 : 156} />
            <h2>Show shoppers where their order is</h2>
            {error ? <p className="otx-err" role="alert">{error}</p> : null}
            <button type="button" className="otx-btn otx-pri" disabled={saving} onClick={() => save({ ...settings, enabled: true })}>{saving ? 'Turning on…' : 'Turn on'}</button>
          </section>
          {side}
        </div>
        {!wide && phone ? <div className="otx-gap">{phone}</div> : null}
      </div>
    );
  }

  const dirty = JSON.stringify(settings) !== JSON.stringify(config.settings);
  const colour = (key, label) => (
    <label>{label}<input type="color" value={settings[key].toLowerCase()} onChange={(e) => change({ [key]: e.target.value.toUpperCase() })} /></label>
  );
  return (
    <div className={`otx ${wide ? 'is-wide' : 'is-phone'}`}>
      <InlineStyle css={CSS} />
      <header className="otx-head">
        <h1>Order tracking</h1>
        {!wide && preview ? <button type="button" className="otx-btn" onClick={() => setSheet(true)}>Preview</button> : null}
      </header>
      <div className={wide ? 'otx-cols' : undefined}>
        <div>
          <section className="otx-card" aria-label="Order tracking settings">
            <div className="otx-sec">
              <span className="otx-h">Show tracking page</span>
              <span className="otx-sw">
                <input type="checkbox" role="switch" aria-label="Show tracking page" checked={settings.enabled} onChange={(e) => change({ enabled: e.target.checked })} />
                <i aria-hidden="true" />
              </span>
            </div>
            {settings.enabled ? (
              <>
                <div className="otx-sec">
                  <span className="otx-h">Page link</span>
                  {wide ? <span className="otx-url">{config.pageUrl.replace('https://', '')}</span> : null}
                  <span className="otx-acts">
                    <button type="button" className="otx-btn" onClick={copyLink}>{copied ? 'Copied' : 'Copy'}</button>
                    <a className="otx-btn" href={`https://${shop}/admin/menus`} target="_blank" rel="noreferrer" onClick={copyLink}>Add to menu<Out /></a>
                  </span>
                </div>
                <div className="otx-sec otx-look">
                  <span className="otx-h" id="otx-look">Look</span>
                  <div className="otx-radios" role="radiogroup" aria-labelledby="otx-look">
                    {[['store', 'Match my store'], ['own', 'My own colours']].map(([id, label]) => (
                      <label key={id}><input type="radio" name="otx-look" checked={settings.look === id} onChange={() => change({ look: id })} />{label}</label>
                    ))}
                  </div>
                  {settings.look === 'own' ? (
                    <div className="otx-own">
                      {colour('button', 'Button')}
                      {colour('buttonText', 'Button text')}
                      <label>Corners<select value={settings.corners} onChange={(e) => change({ corners: Number(e.target.value) })}>
                        {CORNERS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                      </select></label>
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}
            {error ? <p className="otx-err otx-sec" role="alert">{error}</p> : null}
            <div className="otx-foot">
              <span>{dirty ? <button type="button" className="otx-btn" disabled={saving} onClick={() => { setSettings(config.settings); setError(''); }}>Discard</button> : null}</span>
              <button type="button" className="otx-btn otx-pri" disabled={!dirty || saving} onClick={() => save(settings)}>{saving ? 'Saving…' : justSaved && !dirty ? 'Saved' : 'Save'}</button>
            </div>
          </section>
          <Orders list={list} wide={wide} onMore={() => loadOrders(list.next)} onRetry={() => loadOrders('')} />
        </div>
        {side}
      </div>
      {!wide && sheet && preview ? (
        <div className="otx-sheet" role="dialog" aria-modal="true" aria-label="Preview">
          <div className="otx-shead"><span className="otx-h">Preview</span><button type="button" aria-label="Close" onClick={() => setSheet(false)}>×</button></div>
          {preview}
        </div>
      ) : null}
    </div>
  );
}

const CSS = `
.otx{max-width:1200px;margin:0 auto;padding:20px 20px 48px;color:#303030;font:14px/1.4 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
.otx *{box-sizing:border-box}
.otx button,.otx input,.otx select{font:inherit;color:inherit}
.otx-head{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:34px;margin-bottom:16px}
.otx-head h1{margin:0;font-size:20px;font-weight:650;line-height:1.3}
.otx-card{background:#fff;border:1px solid #E3E3E3;border-radius:12px}
.otx-card+.otx-card,.otx-gap{margin-top:20px}
.otx-cols{display:grid;gap:20px;align-items:start}
.otx-cols>*{min-width:0}
@media(min-width:1000px){.otx-cols{grid-template-columns:minmax(0,1fr) 352px}.otx-cols.is-first{align-items:stretch}}
.otx .otx-cols>.otx-card{margin-top:0}
.otx-sec{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:52px;padding:9px 20px;border-bottom:1px solid #EBEBEB}
.otx-h{margin:0;font-size:14px;font-weight:650;line-height:1.4}
.otx-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:62px;padding:14px 20px}
.otx .otx-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 14px;border:1px solid #BABABA;border-radius:8px;background:#fff;color:#303030;font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap;cursor:pointer}
.otx .otx-pri{border-color:#303030;background:#303030;color:#fff}
.otx .otx-pri:disabled{border-color:#D4D4D4;background:#D4D4D4;cursor:default}
.otx-btn:focus-visible,.otx-tabs button:focus-visible,.otx-orders a:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.otx-err{margin:0;color:#B42318;font-size:13px;overflow-wrap:anywhere}
.otx-sw{position:relative;display:inline-block;flex:none;width:40px;height:22px}
.otx-sw input{position:absolute;inset:0;z-index:1;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
.otx-sw i{position:absolute;inset:0;border-radius:99px;background:#C9C9C9;transition:background .15s}
.otx-sw i::after{content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .15s}
.otx-sw input:checked+i{background:#29845A}
.otx-sw input:checked+i::after{transform:translateX(18px)}
.otx-sw input:focus-visible+i{outline:2px solid #005BD3;outline-offset:2px}
.otx-url{margin-left:auto;overflow:hidden;color:#616161;text-overflow:ellipsis;white-space:nowrap}
.otx-acts{display:flex;flex:none;gap:8px}
.otx-look{flex-wrap:wrap;gap:14px 24px;padding:16px 20px}
.otx-radios{display:flex;gap:24px}
.otx-radios label{display:flex;align-items:center;gap:10px;cursor:pointer}
.otx-radios input{appearance:none;flex:none;width:18px;height:18px;margin:0;border:1.5px solid #8A8A8A;border-radius:50%;background:#fff;cursor:pointer}
.otx-radios input:checked{border-color:#303030;background:radial-gradient(#303030 0 4.5px,#fff 5px)}
.otx-radios input:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.otx-own{display:flex;flex-basis:100%;justify-content:flex-end;gap:28px}
.otx-own label{display:flex;align-items:center;gap:10px}
.otx-own input{width:34px;height:34px;padding:3px;border:1px solid #8A8A8A;border-radius:8px;background:#fff;cursor:pointer}
.otx-own select{height:34px;padding:0 10px;border:1px solid #8A8A8A;border-radius:8px;background:#fff}
.otx-zero{display:grid;justify-items:center;gap:16px;padding:40px 20px 44px;text-align:center}
.otx-zero .otx-h{font-size:16px}
.otx-day1{align-content:center;gap:24px}
.otx-day1 h2{margin:0;font-size:24px;font-weight:650;line-height:1.3;letter-spacing:-.01em}
.otx-day1 .otx-btn{height:40px;padding:0 22px;font-size:14px}
.otx-side{padding:22px 20px}
@media(min-width:1000px){.otx-side{position:sticky;top:20px}}
.otx-fit{width:312px;height:640px;margin:6px auto;overflow:hidden;border-radius:30px;background:#fff;box-shadow:0 0 0 6px #16161A}
.otx-fit iframe{display:block;width:390px;height:800px;border:0;transform:scale(.8);transform-origin:top left}
.otx-otop{padding:16px 20px 2px}
.otx-tabs{display:flex;gap:22px;padding:0 20px;border-bottom:1px solid #EBEBEB;overflow-x:auto;scrollbar-width:none}
.otx-tabs::-webkit-scrollbar{display:none}
.otx-tabs button{flex:none;padding:12px 0 10px;border:0;border-bottom:2px solid transparent;background:none;color:#616161;font-size:13px;font-weight:500;white-space:nowrap;cursor:pointer}
.otx-tabs button[aria-selected=true]{border-color:#303030;color:#303030;font-weight:650}
.otx-orders{width:100%;border-collapse:collapse}
.otx-orders th{height:40px;padding:0 14px 0 0;color:#616161;font-size:13px;font-weight:500;text-align:left}
.otx-orders td{height:46px;padding:6px 14px 6px 0;border-top:1px solid #EBEBEB;white-space:nowrap}
.otx-orders tbody:first-child tr:first-child td{border-top:0}
.otx-orders th:first-child,.otx-orders td:first-child{padding-left:20px}
.otx-orders th:last-child,.otx-orders td:last-child{padding-right:20px;text-align:right;font-variant-numeric:tabular-nums}
.otx-orders .otx-item{max-width:190px;overflow:hidden;text-overflow:ellipsis}
.otx-orders .otx-cour{max-width:120px;overflow:hidden;text-overflow:ellipsis}
.otx-orders a{color:#005BD3;font-weight:600;text-decoration:none}
.otx-orders a:hover{text-decoration:underline}
.otx-badge{display:inline-block;padding:2px 8px;border-radius:8px;background:#EBEBEB;font-size:12px;font-weight:550;line-height:1.5}
.otx-badge.is-warn{background:#FFD6A4;color:#5E3200}
.otx-badge.is-info{background:#D5EBFF;color:#003A5A}
.otx-badge.is-ok{background:#CDFEE1;color:#0C5132}
.otx-more{padding:12px 20px;border-top:1px solid #EBEBEB;text-align:center}
.otx.is-phone{padding:16px 12px 32px}
.is-phone .otx-head{min-height:40px}
.is-phone .otx-card+.otx-card{margin-top:16px}
.is-phone .otx-btn{height:40px;font-size:14px}
.is-phone .otx-sec{padding:10px 16px}
.is-phone .otx-foot{padding:14px 16px}
.is-phone .otx-look{display:grid;justify-content:stretch;gap:12px;padding:14px 16px}
.is-phone .otx-radios{display:grid;gap:12px}
.is-phone .otx-own{display:grid;justify-content:stretch;gap:12px}
.is-phone .otx-own label{justify-content:space-between}
.is-phone .otx-own input{width:40px;height:40px}
.is-phone .otx-own select{height:40px;font-size:16px}
.is-phone .otx-zero{padding:32px 16px 36px}
.is-phone .otx-day1{gap:20px;padding:40px 16px}
.is-phone .otx-day1 h2{max-width:260px;font-size:20px}
.is-phone .otx-otop{padding:14px 16px 0}
.is-phone .otx-tabs{gap:18px;padding:0 16px}
.is-phone .otx-orders td{height:48px;padding-right:12px}
.is-phone .otx-orders td:first-child{padding-left:16px}
.is-phone .otx-orders td:last-child{padding-right:16px}
.otx-sheet{position:fixed;inset:0;z-index:600;display:flex;flex-direction:column;background:#fff}
.otx-sheet iframe{flex:1;width:100%;min-height:0;border:0}
.otx-shead{display:flex;align-items:center;justify-content:space-between;padding:8px 6px 8px 16px;border-bottom:1px solid #E3E3E3}
.otx-shead button{width:40px;height:40px;padding:0;border:0;background:none;font-size:24px;line-height:1;cursor:pointer}
`;
