'use client';

import InlineStyle from '../../components/InlineStyle';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { useMoney } from '../components/money';
import EmptyState from '../components/EmptyState';
import { Button, Loading, Note, Numbers, Seg } from '../look';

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
  pending: { label: 'Needs your call', tone: 'is-wait' },
  confirmed: { label: 'Confirmed', tone: 'is-ok' },
  cancelled: { label: 'Cancelled', tone: '' },
  delivered: { label: 'Delivered', tone: 'is-tap' },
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
 * onOrders(list) tells the page how many orders there are. live: the COD button was seen on the store.
 * Phase 191 — one line per order: every column on a big desktop, fewer on a laptop, stacked on a phone.
 */
/** Phase 117: "This phone refused or faked 2 orders before · call first". */
export function riskText(risk) {
  const n = Number(risk && risk.count) || 0;
  const who = risk && risk.by === 'address' ? 'This address' : 'This phone';
  return `${who} refused or faked ${n === 1 ? 'an order' : `${n} orders`} before · call first`;
}

export default function CodOrders({ shop, onOrders, live = false }) {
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
  ].map(([k, l, n]) => [k, <React.Fragment key={k}>{l} <small>{n}</small></React.Fragment>]);

  return (
    <>
      <InlineStyle css={CSS} />
      {error && <Note bad onClose={() => setError('')}>{error}</Note>}
      {missing.count > 0 && (
        <div className="co-nt"><Note icon="price" action={(
          <Button kind="l" small disabled={retrying} onClick={() => retryShopify(missing.permission)}>
            {missing.permission ? 'Approve permission' : 'Try again'}
          </Button>
        )}>
          {missing.count === 1 ? '1 order is' : `${missing.count} orders are`} {missing.edits ? 'not finished in Shopify yet.' : 'not in your Shopify orders yet.'}
          {missing.permission ? ' The app needs your permission to add them.' : ''}
        </Note></div>
      )}

      {orders.length > 0 ? (
        <section className="co-re" aria-label="Results">
          <Numbers items={[
            { name: 'COD orders', value: stats.total },
            { name: 'Need your call', value: stats.pending },
            { name: 'Confirmed of all orders', value: stats.confirmRate },
            { name: 'Confirmed sales', value: fmt(stats.confirmedRevenue), good: stats.confirmedRevenue > 0 },
          ]} />
        </section>
      ) : null}

      <section className="co-se" aria-label="Orders" data-tour="cod">
        {orders.length > 0 && (
          <div className="co-tp">
            <Seg label="Show orders" value={shown} list={FILTERS} onChange={setFilter} />
            {shown === 'pending' && stats.pending > 0 && (
              <p>
                {visible.some((o) => shopifyOrder(o))
                  ? 'Call each customer to check the order, then tap Confirm. To cancel, open its order number in Shopify.'
                  : 'Call each customer to check the order, then tap Confirm or Cancel.'}
              </p>
            )}
          </div>
        )}

        {loading && !orders.length ? (
          <Loading label="Loading orders" />
        ) : orders.length === 0 ? (
          error ? null : (
            <EmptyState
              title="No COD orders yet"
              text={live ? 'Your COD button is live. Try it yourself on your store, then cancel the order here.'
                : 'Orders placed with the cash on delivery form on your store show up here, with their status.'}
              action={shop ? { label: 'Open your store', href: `https://${shop}`, external: true } : undefined}
            />
          )
        ) : visible.length === 0 ? (
          <p className="co-none">No orders here.</p>
        ) : (
          <>
            <div className="co-hd" aria-hidden="true">
              <span className="co-no">Order</span><span className="co-who">Customer</span><span className="co-what">Product</span><span className="co-ct">City and pincode</span>
              <span className="co-sum">Amount</span><span className="co-ver">Phone</span><span className="co-st">Status</span>
            </div>
            <ul className={shown === 'all' ? 'co-l' : 'co-l is-one'} aria-label="COD orders">
              {visible.map((o) => {
                const st = STATUS[o.status] || STATUS.pending;
                const so = shopifyOrder(o);
                const failed = o.shopify && o.shopify.status === 'failed';
                const off = busy === o._id;
                return (
                  <li key={o._id} className={`co-row${so ? ' has-no' : ''}${typeof o.phoneVerified === 'boolean' ? ' has-ver' : ''}`}>
                    <span className="co-no">{so ? <a href={so.href} target="_top">{so.name}</a> : null}<small>{formatOrderTime(o.createdAt)}</small></span>
                    <span className="co-who"><b>{o.name}</b><small>{maskPhone(o.phone)}</small></span>
                    <span className="co-what">{o.productName} × {o.quantity}</span>
                    <span className="co-ct">{o.city}{o.pincode ? <small>{o.pincode}</small> : null}</span>
                    <b className="co-sum">{fmt(orderTotal(o))}</b>
                    {/* Phase 113: phone OTP result (null = not asked). */}
                    <span className="co-ver">{o.phoneVerified === true ? <i className="is-ok">Phone verified</i> : o.phoneVerified === false ? <i title="Call this customer first">Phone not verified</i> : null}</span>
                    <span className="co-st"><i className={`lo-ch ${st.tone}`}>{st.label}</i></span>
                    <span className="co-act">
                      {o.flag ? (
                        <>
                          <i className="co-bad">{o.flag === 'fake' ? 'Marked fake order' : 'Marked parcel refused'}</i>
                          <button type="button" className="co-q" disabled={off} onClick={() => setFlag(o._id, '')} aria-label={`Undo the mark on the order from ${o.name}`}>Undo</button>
                        </>
                      ) : o.status === 'confirmed' ? (
                        <button type="button" className="co-q" disabled={off} onClick={() => setFlag(o._id, 'refused')} aria-label={`Parcel refused: order from ${o.name}`}>Parcel refused</button>
                      ) : (
                        <button type="button" className="co-q" disabled={off} onClick={() => setFlag(o._id, 'fake')} aria-label={`Fake order: order from ${o.name}`}>Fake order</button>
                      )}
                      {o.status === 'pending' && (
                        <>
                          {/* Phase AR8: an order in Shopify is cancelled there, from its number (stock goes back);
                              orders/cancelled then marks it cancelled here. */}
                          {so ? null : (
                            <button type="button" className="co-q" disabled={off} onClick={() => updateStatus(o._id, 'cancelled')} aria-label={`Cancel the order from ${o.name}`}>Cancel</button>
                          )}
                          <Button kind="l" small disabled={off} onClick={() => updateStatus(o._id, 'confirmed')} aria-label={`Confirm the order from ${o.name}`}>Confirm</Button>
                        </>
                      )}
                    </span>
                    {/* Phase 117: refused / fake before from the same phone or address. */}
                    {(o.risk && o.risk.count > 0) || failed || orderAdvance(o) > 0 ? (
                      <span className="co-more">
                        {o.risk && o.risk.count > 0 ? <i className="co-bad">⚠ {riskText(o.risk)}</i> : null}
                        {failed ? <i className="co-warn">{o.shopify.mode === 'edit' ? 'Product not added in Shopify yet' : 'Not in Shopify orders'}</i> : null}
                        {orderAdvance(o) > 0 ? <i>{fmt(orderAdvance(o))} paid online · collect {fmt(Math.max(0, Math.round((orderTotal(o) - orderAdvance(o)) * 100) / 100))} in cash</i> : null}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </>
  );
}

// A row is two lines (a name over a small line) in columns; what is special about an order stands under it.
const CSS = `
.co-nt .lo-nx{margin:-2px 0 4px;padding:8px 4px 12px 12px;border:0;border-bottom:1px solid #EFEDE9;border-radius:0;box-shadow:none;background:none}
.co-se{display:flex;flex-direction:column;flex:1;min-height:460px}
.co-tp{display:flex;align-items:center;gap:10px 18px;padding:2px 8px 10px;flex-wrap:wrap}.co-tp p{color:#6B6560}.co-tp small{margin-left:3px;font-size:13px;font-weight:500;color:#78716C}
.co-none{padding:28px 12px;color:#57534E}
.co-hd,.co-row{display:grid;grid-template-columns:100px minmax(0,1fr) minmax(0,1.5fr) 76px 138px 216px;column-gap:14px;align-items:center;padding:0 10px 0 12px}
.co-hd{height:32px;font-size:13.5px;color:#6B6560;white-space:nowrap}.co-hd>.co-ct,.co-hd>.co-ver{display:none}
.co-row{position:relative;grid-template-rows:20px 18px;row-gap:1px;padding-block:9px;border-top:1px solid #EFEDE9;color:#57534E}
.co-row>*{min-width:0}.co-row i{font-style:normal}.co-row small{font-size:13px;line-height:18px;color:#6B6560}.co-row b{font-weight:550;color:#0B0B12}
.co-row .co-no,.co-row .co-who{display:contents}.co-no small,.co-ver{white-space:nowrap}
.co-row .co-no>*{grid-column:1}.co-row .co-no>a{grid-row:1;font-weight:550;color:#0B0B12;text-decoration:underline;text-decoration-color:#C9C6C1;text-underline-offset:3px}.co-row .co-no>small{grid-row:1/3}.co-row.has-no .co-no>small{grid-row:2}
.co-row .co-who>*{grid-column:2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.co-row .co-who>b{grid-row:1}.co-row .co-who>small{grid-row:2}
.co-row .co-what{grid-column:3;grid-row:1;color:#292524;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.co-row .co-ct{grid-column:3;grid-row:2;font-size:13px;line-height:18px;color:#6B6560;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.co-ct small{margin-left:6px}
.co-hd .co-sum,.co-row .co-sum{text-align:right}.co-row .co-sum{grid-column:4;grid-row:1/3;font-variant-numeric:tabular-nums;white-space:nowrap}
.co-row .co-st{grid-column:5;grid-row:1/3}.co-hd .co-st{padding-left:10px}.co-row .co-ver{grid-column:5;grid-row:2;padding-left:10px;font-size:13px;line-height:18px;color:#8A5300;white-space:nowrap}.co-ver .is-ok{color:#15703A}
.co-row.has-ver{grid-template-rows:24px 18px}.co-row.has-ver .co-st{grid-row:1}
.co-row .co-act{grid-column:6;grid-row:1/3;display:flex;align-items:center;justify-content:flex-end;gap:4px;white-space:nowrap}.co-act .lo-btn{margin-left:6px}
.co-q{height:32px;padding:0 9px;border-radius:99px;font-size:13.5px;font-weight:500;color:#57534E;white-space:nowrap}.co-q:hover{background:#F1F0ED;color:#0B0B12}.co-q:disabled{opacity:.5;cursor:default}
.co-row .co-more{grid-column:2/-1;grid-row:3;display:flex;flex-wrap:wrap;gap:0 18px;padding-top:2px;font-size:13px;line-height:18px}
.co-bad{color:#B42318;font-weight:550}.co-warn{color:#8A5300;font-weight:550}.co-act .co-bad{font-size:13px}
@media (min-width:1620px){
.co-hd,.co-row{grid-template-columns:104px minmax(0,1fr) minmax(0,1.7fr) 132px 84px 132px 138px 232px;column-gap:16px}.co-hd{height:38px}.co-hd>.co-ct,.co-hd>.co-ver{display:block}
.co-row,.co-row.has-ver{grid-template-rows:20px 18px;padding-block:11px}
.co-row .co-what{grid-row:1/3}.co-row .co-ct{grid-column:4;grid-row:1/3;font-size:14px;color:#57534E}.co-ct small{display:block;margin:0}
.co-row .co-sum{grid-column:5}.co-row .co-ver{grid-column:6;grid-row:1/3;padding:0;font-size:14px}.co-row .co-st,.co-row.has-ver .co-st{grid-column:7;grid-row:1/3}.co-row .co-act{grid-column:8}
}
@media (max-width:1099px){
.co-hd,.co-row{grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) 100px 138px 212px;column-gap:12px}.co-hd>.co-no{display:none}
.co-row .co-no>*,.co-row .co-no>small{grid-column:3;grid-row:2;text-align:right}.co-row.has-no .co-no>small{display:none}.co-row .co-no>a{grid-row:2;font-size:13px;line-height:18px}
.co-row .co-who>*{grid-column:1}.co-row .co-what,.co-row .co-ct{grid-column:2}.co-row .co-sum{grid-column:3;grid-row:1}.co-row .co-st,.co-row .co-ver{grid-column:4}.co-row .co-act{grid-column:5}.co-row .co-more{grid-column:1/-1}
}
@media (max-width:759px){
.co-nt .lo-nx{display:grid;justify-items:start;gap:10px;padding:8px 10px 14px}
.co-hd{display:none}.co-se{min-height:260px}.co-re .lo-nu{display:grid;grid-template-columns:1fr 1fr}.co-tp{padding:2px 4px 10px}
.co-tp .lo-seg{max-width:100%;overflow-x:auto;scrollbar-width:none}.co-tp .lo-seg::-webkit-scrollbar{display:none}.co-tp .lo-seg button{height:34px}
.co-row,.co-row.has-ver{grid-template-columns:minmax(0,1fr) auto;grid-template-rows:none;row-gap:3px;padding:13px 8px 9px}
.co-row .co-who>b,.co-row .co-who>small,.co-row .co-what,.co-row .co-ct{grid-column:1}.co-row .co-who>b{grid-row:1;font-size:15px}.co-row .co-what{grid-row:2}.co-row .co-ct{grid-row:3}.co-row .co-who>small{grid-row:4}
.co-row .co-sum{grid-column:2;grid-row:1;font-size:15px}.co-row .co-no{display:flex;align-items:baseline;justify-content:flex-end;gap:8px;grid-column:2;grid-row:2}.co-row.has-no .co-no>small{display:block}
.co-row .co-st,.co-row.has-ver .co-st{grid-column:2;grid-row:3;text-align:right}.is-one .co-row .co-st{display:none}
.co-row .co-ver{grid-column:2;grid-row:4;padding:0;text-align:right}.co-row .co-more{grid-row:5;display:grid}
.co-row .co-act{grid-column:1/-1;grid-row:6;margin-top:1px}.co-q{height:36px}
}
`;
