'use client';

import InlineStyle from '../../components/InlineStyle';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { useMoney } from '../components/money';
import EmptyState from '../components/EmptyState';

function maskPhone(phone) {
  if (!phone) return '—';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 6) return phone;
  return `+91 ${digits.slice(-10, -6)}•••• ••${digits.slice(-3)}`;
}

function formatOrderTime(date) {
  if (!date) return '—';
  const d = new Date(date);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday = d.toDateString() === yesterday.toDateString();
  const time = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (isToday) return `Today ${time}`;
  if (isYesterday) return `Yesterday ${time}`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

const STATUS = {
  pending: { label: 'Needs your call', cls: 'is-pending' },
  confirmed: { label: 'Confirmed', cls: 'is-confirmed' },
  cancelled: { label: 'Cancelled', cls: 'is-cancelled' },
  delivered: { label: 'Delivered', cls: 'is-delivered' },
};

/**
 * Amount to collect: the saved total (one discount applied, Phase 36), or price × qty − the tier saving for
 * older orders. Same rule as backend/utils/codMoney.codTotal.
 */
export function orderTotal(o) {
  if (o && o.total !== null && o.total !== undefined && Number.isFinite(Number(o.total))) return Number(o.total);
  const sub = (Number(o && o.productPrice) || 0) * (Number(o && o.quantity) || 1);
  const off = Number(o && o.tierDiscount && o.tierDiscount.amount) || 0;
  return Math.max(0, Math.round((sub - off) * 100) / 100);
}

/** Phase 111 — Partial COD: the advance the shopper paid online (0 = none). */
export function orderAdvance(o) {
  return Number(o && o.advance && o.advance.amount) || 0;
}

/**
 * Phase AR8 — the order in Shopify: "#1023" and its admin link, or null while it is not there.
 * App Bridge opens shopify://admin links inside the Shopify admin.
 */
export function shopifyOrder(o) {
  const s = o && o.shopify;
  // Phase AR9: a Partial COD order is in Shopify from checkout on, before the product is added (mode 'edit').
  const inShopify = s && (s.status === 'created' || s.mode === 'edit' || s.mode === 'deposit');
  if (!inShopify || !/^\d+$/.test(String(s.orderNumber || ''))) return null;
  return { name: s.orderName || `#${s.orderNumber}`, href: `shopify://admin/orders/${s.orderNumber}` };
}

/** Phase AR8 — orders that did not reach Shopify, and whether the app's permission is the reason. */
export function notInShopify(orders) {
  const failed = (orders || []).filter((o) => o && o.shopify && o.shopify.status === 'failed');
  return {
    count: failed.length,
    permission: failed.some((o) => o.shopify.error === 'permission'),
    // Phase AR9: Partial COD orders whose product is not added yet (they are in Shopify already).
    edits: failed.filter((o) => o.shopify.mode === 'edit').length,
  };
}

/**
 * Phase 52 — COD results and orders. Orders that need a call come first; filter chips keep the list short.
 * onOrders(list) tells the page how many orders there are (for its setup checklist).
 */
/** Phase 117: "This phone refused or faked 2 orders before · call first". */
export function riskText(risk) {
  const n = Number(risk && risk.count) || 0;
  const who = risk && risk.by === 'address' ? 'This address' : 'This phone';
  return `${who} refused or faked ${n === 1 ? 'an order' : `${n} orders`} before · call first`;
}

export default function CodOrders({ shop, onOrders }) {
  const fmt = useMoney(); // the store's currency
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState(null); // null = picked after loading: "pending" when any need a call
  const [busy, setBusy] = useState('');
  const [retrying, setRetrying] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!shop) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiGet(`/api/stores/${encodeURIComponent(shop)}/orders`);
      // The endpoint returns a bare array; tolerate { orders: [...] } too.
      const list = Array.isArray(data) ? data : Array.isArray(data?.orders) ? data.orders : [];
      setOrders(list);
      if (onOrders) onOrders(list);
    } catch (err) {
      setError(err.message || 'Failed to load COD orders');
    } finally {
      setLoading(false);
    }
  }, [shop]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  async function updateStatus(orderId, status) {
    setBusy(orderId);
    try {
      await apiSend(`/api/cod/order/${orderId}`, 'PATCH', { status });
      await loadOrders();
    } catch (err) {
      setError(err.message || 'Failed to update order');
    } finally {
      setBusy('');
    }
  }

  // Phase 117 — Fake order check: mark a refused parcel / fake order ('' = undo).
  async function setFlag(orderId, flag) {
    setBusy(orderId);
    try {
      await apiSend(`/api/fake-order-check/${encodeURIComponent(shop)}/orders/${orderId}/flag`, 'POST', { flag });
      await loadOrders();
    } catch (err) {
      setError(err.message || 'Failed to mark the order');
    } finally {
      setBusy('');
    }
  }

  // Phase AR8: approve the new permission when that is the reason (fresh token), then send them again.
  async function retryShopify(permission) {
    setRetrying(true);
    setError('');
    try {
      if (permission) await apiSend(`/api/auth/${encodeURIComponent(shop)}/reconnect`, 'POST', {});
      await apiSend(`/api/stores/${encodeURIComponent(shop)}/orders/shopify-retry`, 'POST', {});
      await loadOrders();
    } catch (err) {
      setError(permission
        ? 'Could not refresh the permission. Close the app, open it again from Apps, and try once more.'
        : (err.message || 'Could not try again'));
    } finally {
      setRetrying(false);
    }
  }

  const missing = useMemo(() => notInShopify(orders), [orders]);

  const stats = useMemo(() => {
    const total = orders.length;
    const pending = orders.filter((o) => o.status === 'pending').length;
    const confirmed = orders.filter((o) => o.status === 'confirmed').length;
    const cancelled = orders.filter((o) => o.status === 'cancelled').length;
    return {
      total,
      pending,
      confirmed,
      cancelled,
      confirmRate: total > 0 ? `${Math.round((confirmed / total) * 100)}%` : '—',
      confirmedRevenue: orders.filter((o) => o.status === 'confirmed').reduce((s, o) => s + orderTotal(o), 0),
    };
  }, [orders]);

  const shown = filter || (stats.pending > 0 ? 'pending' : 'all');
  const visible = shown === 'all' ? orders : orders.filter((o) => o.status === shown);
  const FILTERS = [
    ['pending', 'Needs your call', stats.pending],
    ['confirmed', 'Confirmed', stats.confirmed],
    ['cancelled', 'Cancelled', stats.cancelled],
    ['all', 'All', stats.total],
  ];

  return (
    <>
      <InlineStyle css={CSS} />
      {error && <div className="co-error" role="alert">{error}</div>}
      {missing.count > 0 && (
        <div className="co-warn" role="status">
          <span>
            {missing.count === 1 ? '1 order is' : `${missing.count} orders are`} {missing.edits ? 'not finished in Shopify yet.' : 'not in your Shopify orders yet.'}
            {missing.permission ? ' The app needs your permission to add them.' : ''}
          </span>
          <button type="button" className="co-btn is-primary" disabled={retrying} onClick={() => retryShopify(missing.permission)}>
            {missing.permission ? 'Approve permission' : 'Try again'}
          </button>
        </div>
      )}

      <section className="co-card" aria-label="Results">
        <h2 className="co-title">Results <span className="co-opt">all orders</span></h2>
        <div className="co-stats">
          <div className="co-stat"><span className="co-statlabel">COD orders</span><span className="co-statvalue">{stats.total}</span><span className="co-statsub">{stats.confirmed} confirmed</span></div>
          <div className="co-stat"><span className="co-statlabel">Confirmed</span><span className="co-statvalue">{stats.confirmRate}</span><span className="co-statsub">{stats.confirmed} of {stats.total}</span></div>
          <div className="co-stat"><span className="co-statlabel">Confirmed sales</span><span className="co-statvalue is-money">{fmt(stats.confirmedRevenue)}</span><span className="co-statsub">from confirmed orders</span></div>
          <div className="co-stat"><span className="co-statlabel">Needs your call</span><span className={`co-statvalue${stats.pending ? ' is-warn' : ''}`}>{stats.pending}</span><span className="co-statsub">{stats.pending ? 'call to confirm' : 'all done'}</span></div>
        </div>
      </section>

      <section className="co-card co-orders" aria-label="Orders" data-tour="cod">
        <div className="co-ordershead">
          <h2 className="co-title">Orders</h2>
          {orders.length > 0 && (
            <div className="co-filters" role="group" aria-label="Show orders">
              {FILTERS.map(([k, l, n]) => (
                <button key={k} type="button" aria-pressed={shown === k} onClick={() => setFilter(k)}>
                  {l} <span className="co-count">{n}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {shown === 'pending' && stats.pending > 0 && (
          <p className="co-help">
            {visible.some((o) => shopifyOrder(o))
              ? 'Call each shopper to check the order, then tap Confirm. To cancel, open its order number in Shopify.'
              : 'Call each shopper to check the order, then tap Confirm or Cancel.'}
          </p>
        )}

        {loading ? (
          <div className="co-loading" role="status">Loading orders…</div>
        ) : orders.length === 0 ? (
          <EmptyState
            title="No COD orders yet"
            text="Orders placed with the cash on delivery form on your store show up here, with their status."
            action={shop ? { label: 'Open your store', href: `https://${shop}`, external: true } : undefined}
          />
        ) : visible.length === 0 ? (
          <p className="co-none">No orders here.</p>
        ) : (
          <ul className="co-list" aria-label="COD orders">
            {visible.map((o) => {
              const st = STATUS[o.status] || STATUS.pending;
              const so = shopifyOrder(o);
              return (
                <li key={o._id} className="co-row">
                  <div className="co-who">
                    <span className="co-name">{o.name}</span>
                    <span className="co-sub">{maskPhone(o.phone)}{o.city ? ` · ${o.city}` : ''}</span>
                    {/* Phase 113: phone OTP result (null = not asked). */}
                    {o.phoneVerified === true ? <span className="co-sub co-paid">✓ Phone verified</span> : null}
                    {o.phoneVerified === false ? <span className="co-sub co-unver">Phone not verified · call first</span> : null}
                    {/* Phase 117: refused / fake before from the same phone or address. */}
                    {o.risk && o.risk.count > 0 ? (
                      <span className="co-sub co-risk">⚠ {riskText(o.risk)}</span>
                    ) : null}
                    {o.flag ? <span className="co-sub co-flagged">{o.flag === 'fake' ? 'Marked fake order' : 'Marked parcel refused'}</span> : null}
                  </div>
                  <div className="co-what">
                    <span className="co-prod">{o.productName} × {o.quantity}</span>
                    <span className="co-sub">
                      <b>{fmt(orderTotal(o))}</b> · {formatOrderTime(o.createdAt)}
                      {so ? <> · <a className="co-shop" href={so.href} target="_top">{so.name}</a></> : null}
                    </span>
                    {o.shopify && o.shopify.status === 'failed' ? <span className="co-sub co-unver">{o.shopify.mode === 'edit' ? 'Product not added in Shopify yet' : 'Not in Shopify orders'}</span> : null}
                    {orderAdvance(o) > 0 && (
                      <span className="co-sub co-paid">{fmt(orderAdvance(o))} paid online · collect {fmt(Math.max(0, Math.round((orderTotal(o) - orderAdvance(o)) * 100) / 100))} in cash</span>
                    )}
                  </div>
                  <span className={`co-status ${st.cls}`}>{st.label}</span>
                  <div className="co-actions">
                    {o.flag ? (
                      <button type="button" className="co-btn co-link" disabled={busy === o._id} onClick={() => setFlag(o._id, '')} aria-label={`Undo the mark on the order from ${o.name}`}>Undo</button>
                    ) : o.status === 'confirmed' ? (
                      <button type="button" className="co-btn" disabled={busy === o._id} onClick={() => setFlag(o._id, 'refused')} aria-label={`Parcel refused: order from ${o.name}`}>Parcel refused</button>
                    ) : (
                      <button type="button" className="co-btn co-link" disabled={busy === o._id} onClick={() => setFlag(o._id, 'fake')} aria-label={`Fake order: order from ${o.name}`}>Fake order</button>
                    )}
                    {o.status === 'pending' && (
                      <>
                        {/* Phase AR8: an order in Shopify is cancelled there, from its number (stock goes back);
                            orders/cancelled then marks it cancelled here. */}
                        {so ? null : (
                          <button type="button" className="co-btn" disabled={busy === o._id} onClick={() => updateStatus(o._id, 'cancelled')} aria-label={`Cancel the order from ${o.name}`}>Cancel</button>
                        )}
                        <button type="button" className="co-btn is-primary" disabled={busy === o._id} onClick={() => updateStatus(o._id, 'confirmed')} aria-label={`Confirm the order from ${o.name}`}>Confirm</button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

const CSS = `
.co-card{background:#fff;border-radius:12px;padding:16px;box-shadow:0 1px 0 0 rgba(26,26,26,.07),inset 0 -1px 0 0 rgba(0,0,0,.08),inset 1px 0 0 0 rgba(0,0,0,.04),inset -1px 0 0 0 rgba(0,0,0,.04)}
.co-title{font-size:14px;line-height:20px;font-weight:650;margin:0;color:#303030}
.co-opt{font-weight:400;color:#8A8A8A;margin-left:4px;font-size:12px}
.co-help{font-size:13px;color:#616161;margin:8px 0 0}
.co-error{background:#FEE9E7;color:#8E1F0B;border-radius:10px;padding:10px 14px;font-size:13px}
.co-warn{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#FFF1E3;color:#5E4200;border-radius:10px;padding:10px 14px;font-size:13px;margin-bottom:12px}
.co-shop{color:#005BD3;text-decoration:none}
.co-shop:hover{text-decoration:underline}
.co-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:12px}
.co-stat{display:flex;flex-direction:column;gap:2px;background:#F7F7F7;border-radius:10px;padding:10px 12px;min-width:0}
.co-statlabel{font-size:12px;color:#616161}
.co-statvalue{font-size:20px;font-weight:650;color:#303030;overflow:hidden;text-overflow:ellipsis}
.co-statvalue.is-money{color:#0C5132}
.co-statvalue.is-warn{color:#8A6116}
.co-statsub{font-size:12px;color:#8A8A8A}
.co-ordershead{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.co-filters{display:flex;gap:6px;flex-wrap:wrap}
.co-filters button{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:999px;border:1px solid #E3E3E3;background:#fff;color:#4A4A4A;font-size:12.5px;font-weight:550;cursor:pointer;font-family:inherit}
.co-filters button[aria-pressed=true]{background:#303030;border-color:#303030;color:#fff}
.co-filters button:focus-visible,.co-btn:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.co-count{font-size:11px;font-weight:650;border-radius:999px;padding:0 6px;background:#F1F1F1;color:#4A4A4A}
.co-filters button[aria-pressed=true] .co-count{background:rgba(255,255,255,.2);color:#fff}
.co-loading,.co-none{font-size:13px;color:#616161;padding:16px 0 4px}
.co-list{list-style:none;margin:12px 0 0;padding:0;border:1px solid #EBEBEB;border-radius:10px;overflow:hidden}
.co-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr) 110px 260px;align-items:center;gap:12px;padding:12px 14px;border-top:1px solid #EBEBEB}
.co-row:first-child{border-top:0}
.co-row:hover{background:#FAFAFA}
.co-who,.co-what{display:flex;flex-direction:column;min-width:0}
.co-name{font-size:13.5px;font-weight:600;color:#303030;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.co-prod{font-size:13px;color:#303030;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.co-sub{font-size:12px;color:#616161}
.co-paid{color:#0C5132;font-weight:550}
.co-unver{color:#8A6116;font-weight:550}
.co-risk{color:#8E1F0B;font-weight:600;background:#FEE9E7;border-radius:6px;padding:1px 6px;align-self:flex-start;margin-top:2px}
.co-flagged{color:#8E1F0B;font-weight:550}
.co-btn.co-link{box-shadow:none;background:transparent;color:#616161;padding:0 6px}
.co-btn.co-link:hover{background:#F1F1F1;color:#303030}
.co-sub b{font-weight:600;color:#303030}
.co-status{justify-self:start;font-size:12px;font-weight:550;border-radius:8px;padding:2px 8px;white-space:nowrap}
.co-status.is-pending{background:#FFEF9D;color:#4F4700}
.co-status.is-confirmed{background:#CDFEE1;color:#0C5132}
.co-status.is-cancelled{background:#E3E3E3;color:#4A4A4A}
.co-status.is-delivered{background:#E0F0FF;color:#00527C}
.co-actions{display:flex;gap:8px;justify-content:flex-end}
.co-btn{height:30px;padding:0 12px;border-radius:8px;border:0;background:#fff;color:#303030;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3}
.co-btn:hover{background:#F7F7F7}
.co-btn.is-primary{background:#303030;color:#fff;box-shadow:none}
.co-btn.is-primary:hover{background:#1A1A1A}
.co-btn:disabled{opacity:.5;cursor:default}
@media (max-width:760px){
  .co-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .co-row{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"who status" "what what" "act act";gap:6px 10px}
  .co-who{grid-area:who}.co-what{grid-area:what}.co-status{grid-area:status;justify-self:end}.co-actions{grid-area:act;justify-content:stretch}
  .co-actions .co-btn{flex:1;height:36px}
}
`;
