'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiGet } from '../../../lib/api';

export const LIMIT_LABELS = {
  codOrders: 'COD orders this month',
  subscribers: 'Push subscribers',
  messages: 'Automated messages this month',
  emails: 'Emails this month',
};

const fmt = (n) => Number(n).toLocaleString('en-US');

export function priceLabel(price) {
  if (!price) return '$0';
  return `$${Number.isInteger(price) ? price : price.toFixed(2)}`;
}

/** What the plan gives, one short line each. */
export function planFeatures(plan) {
  const l = plan.limits || {};
  const line = (v, one, many) => (v === null || v === undefined ? `Unlimited ${many}` : `${fmt(v)} ${one}`);
  const out = [
    'Every app included',
    line(l.codOrders, 'COD orders / month', 'COD orders'),
    line(l.subscribers, 'push subscribers', 'push subscribers'),
    line(l.messages, 'automated messages / month', 'automated messages'),
  ];
  if (l.emails) out.push(`${fmt(l.emails)} emails / month`);
  if (plan.prioritySupport) out.push('Priority support');
  return out;
}

/** Tier named by Shopify's plan_handle (welcome link back from the plan page), or null. */
export function tierFromHandle(handle) {
  const h = String(handle || '').toLowerCase();
  for (const t of ['all-in-one', 'growth', 'starter', 'pro', 'free']) {
    if (new RegExp(`(^|[^a-z])${t}([^a-z]|$)`).test(h)) return t;
  }
  return null;
}

function returnedHandle() {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.search).get('plan_handle') || '';
}

function resetDate(iso) {
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  } catch {
    return '';
  }
}

/** One limit: a column on desktop, one line of the list on a phone. */
function Usage({ id, used, limit, resets }) {
  const unlimited = limit === null || limit === undefined;
  const pct = unlimited ? 0 : Math.min(100, Math.round(((used || 0) / Math.max(1, limit)) * 100));
  const state = !unlimited && used >= limit ? 'full' : pct >= 80 ? 'near' : '';
  return (
    <li data-usage={id} data-state={state || undefined}>
      <span className="label">{LIMIT_LABELS[id]}</span>
      <span className="num">{fmt(used || 0)}{unlimited ? null : <small> of {fmt(limit)}</small>}</span>
      {unlimited ? <span className="foot">Unlimited</span> : (
        <>
          <span
            className="track"
            role="progressbar"
            aria-label={LIMIT_LABELS[id]}
            aria-valuemin={0}
            aria-valuemax={limit}
            aria-valuenow={Math.min(used || 0, limit)}
          >
            <i style={{ width: `${pct}%` }} />
          </span>
          <span className="foot">
            {state === 'full' ? 'Limit reached' : `${fmt(limit - (used || 0))} left`}
            {id === 'subscribers' ? '' : ` · resets ${resets}`}
          </span>
        </>
      )}
    </li>
  );
}

const PAUSED = {
  codOrders: 'The COD form is paused.',
  subscribers: 'New push sign-ups are paused.',
  messages: 'Automated messages are paused.',
  emails: 'Emails to your customers are paused.',
};

/**
 * Plans (phase 161): the store's plan and how much of it is used. The app sells one plan, All-in-one; a store that
 * is still on an older plan also sees that one, with the button that switches to it.
 */
export default function Plans({ shop }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  // Set when Shopify sent the merchant back here after choosing a plan.
  const [handle] = useState(returnedHandle);

  const load = useCallback(() => {
    if (!shop) {
      setError('Could not find your store. Please reopen the app from Shopify admin.');
      return;
    }
    setError('');
    // refresh=1: the merchant may have just picked a plan on Shopify's page.
    apiGet(`/api/billing/${encodeURIComponent(shop)}/usage?refresh=1`)
      .then(setData)
      .catch((err) => setError(err.message || 'Could not load your plan.'));
  }, [shop]);

  useEffect(() => { load(); }, [load]);

  function openPlans() {
    if (data && data.upgradeUrl) window.open(data.upgradeUrl, '_top');
  }

  if (error || !data) {
    return (
      <div className="ccf-plans">
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
        <h1>Plans</h1>
        {error ? (
          <div role="alert" className="bar bad">
            {error} <button type="button" onClick={load} className="again">Try again</button>
          </div>
        ) : <p role="status">Loading your plan…</p>}
      </div>
    );
  }

  const early = !!data.earlyAccess; // pays us directly: no Shopify price or button (phase 160)
  const plan = data.plan || { name: 'Free' };
  const offer = !early && data.offer && data.offer.id !== data.tier ? data.offer : null;
  const reached = (data.reached || []).filter((k) => PAUSED[k]);
  const resets = resetDate(data.resetsAt);
  const expected = tierFromHandle(handle);
  const confirmed = expected ? expected === data.tier : data.tier !== 'free';
  const trial = data.tier === 'free' && Number(data.trialDays) > 0 ? Number(data.trialDays) : 0;

  return (
    <div className="ccf-plans">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <h1>Plans</h1>

      {handle && confirmed ? <div role="status" className="bar good"><strong>Your {plan.name} plan is active.</strong></div> : null}
      {handle && !confirmed ? (
        <div role="status" className="bar info">
          Shopify has not confirmed your new plan yet. <button type="button" onClick={load} className="again">Check again</button>
        </div>
      ) : null}
      {reached.length ? (
        <div role="alert" className="bar warn">
          <strong>You have reached a limit of the {plan.name} plan.</strong> {reached.map((k) => PAUSED[k]).join(' ')}
        </div>
      ) : null}

      <section aria-labelledby="ccf-plan">
        <div className="head">
          <h2 id="ccf-plan">{plan.name}</h2>
          {early ? null : <p>{priceLabel(plan.price)}<span>/month</span></p>}
          {early || offer ? null : <button type="button" onClick={openPlans}>Manage on Shopify</button>}
        </div>
        <ul className="usage">
          {Object.keys(LIMIT_LABELS).filter((k) => data.usage && data.usage[k]).map((k) => (
            <Usage key={k} id={k} used={data.usage[k].used} limit={data.usage[k].limit} resets={resets} />
          ))}
        </ul>
      </section>

      {offer ? (
        <section aria-labelledby="ccf-offer">
          <div className="head">
            <h2 id="ccf-offer">{offer.name}</h2>
            <p>{priceLabel(offer.price)}<span>/month</span></p>
            <button type="button" className="main" onClick={openPlans}>
              {trial ? `Start ${trial}-day free trial` : `Switch to ${offer.name}`}
            </button>
          </div>
          <ul className="features">
            {planFeatures(offer).map((f) => <li key={f}>{f}</li>)}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

// Desktop: the price beside the name, the button on the right, the limits as columns with what is left. Phone: the
// limits as a list, one line each (a second one only for a limit that is used up), and the button under it, full width.
const CSS = `
.ccf-plans { box-sizing: border-box; max-width: 1040px; margin: 0 auto; padding: 20px 16px 64px; color: #303030; font-size: 13px; line-height: 20px;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "San Francisco", "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased; }
.ccf-plans h1 { margin: 0 0 16px; font-size: 20px; line-height: 28px; font-weight: 650; }
.ccf-plans h2 { margin: 0; font-size: 16px; line-height: 24px; font-weight: 650; }
.ccf-plans p { margin: 0; }
.ccf-plans ul { list-style: none; margin: 0; padding: 0; }
.ccf-plans section { display: flex; flex-direction: column; margin-bottom: 16px; padding: 16px; background: #fff; border-radius: 12px; box-shadow: 0 1px 2px rgba(0,0,0,.08), 0 0 0 1px rgba(0,0,0,.05); }
.ccf-plans .head { display: contents; }
.ccf-plans .head p { font-size: 24px; line-height: 32px; font-weight: 650; letter-spacing: -.01em; }
.ccf-plans .head p span { margin-left: 2px; font-size: 13px; font-weight: 450; letter-spacing: 0; color: #616161; }
.ccf-plans section button { order: 9; margin-top: 16px; height: 44px; padding: 0 16px; border: 0; border-radius: 10px; background: #fff; color: #303030; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; box-shadow: 0 0 0 1px #D4D4D4; }
.ccf-plans section button.main { background: #303030; color: #fff; box-shadow: none; }
.ccf-plans button:focus-visible { outline: 2px solid #005BD3; outline-offset: 2px; }
.ccf-plans .usage { margin-top: 8px; }
.ccf-plans .usage li { display: grid; grid-template-columns: 1fr auto; column-gap: 12px; padding: 12px 0; border-top: 1px solid #EBEBEB; }
.ccf-plans .usage li:first-child { border-top: 0; }
.ccf-plans .num { font-weight: 600; font-variant-numeric: tabular-nums; }
.ccf-plans .num small { font-size: inherit; font-weight: 450; color: #616161; }
.ccf-plans .usage .foot { display: none; }
.ccf-plans .track { grid-column: 1 / -1; height: 6px; margin-top: 8px; background: #EBEBEB; border-radius: 99px; overflow: hidden; }
.ccf-plans .track i { display: block; height: 100%; border-radius: 99px; background: #303030; }
.ccf-plans [data-state="near"] .track i { background: #B98900; }
.ccf-plans [data-state="full"] .track i { background: #D72C0D; }
.ccf-plans [data-state="full"] .num { color: #8E1F0B; }
.ccf-plans .usage [data-state="full"] .foot { display: block; grid-column: 1 / -1; margin-top: 8px; color: #8E1F0B; }
.ccf-plans .features { margin-top: 12px; display: grid; gap: 8px; }
.ccf-plans .features li { padding-left: 24px; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%2329845A' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 8.5l3.2 3.2L13 5'/%3E%3C/svg%3E") 0 2px no-repeat; }
.ccf-plans .bar { margin-bottom: 16px; padding: 12px 16px; border-radius: 12px; }
.ccf-plans .bad { background: #FEE9E8; color: #8E1F0B; }
.ccf-plans .good { background: #CDFEE1; color: #0C5132; }
.ccf-plans .info { background: #EAF4FF; color: #00527C; }
.ccf-plans .warn { background: #FFF1E3; color: #5E4200; }
.ccf-plans .again { padding: 0; border: 0; background: none; color: #005BD3; font: inherit; font-weight: 600; cursor: pointer; }
@media (min-width: 768px) {
  .ccf-plans section { padding: 20px; }
  .ccf-plans .head { display: flex; align-items: baseline; gap: 12px; }
  .ccf-plans .head p { font-size: 16px; line-height: 24px; }
  .ccf-plans section button { order: 0; align-self: center; margin: 0 0 0 auto; height: 32px; padding: 0 12px; border-radius: 8px; font-size: 13px; }
  .ccf-plans .usage { margin-top: 20px; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; }
  .ccf-plans .usage li, .ccf-plans .usage li:first-child { display: flex; flex-direction: column; padding: 0 20px; border-top: 0; border-left: 1px solid #EBEBEB; }
  .ccf-plans .usage li:first-child { padding-left: 0; border-left: 0; }
  .ccf-plans .usage li:last-child { padding-right: 0; }
  .ccf-plans .label { color: #616161; }
  .ccf-plans .num { margin-top: 4px; font-size: 24px; line-height: 32px; font-weight: 650; }
  .ccf-plans .num small { font-size: 13px; }
  .ccf-plans .usage .foot { display: block; margin-top: 8px; color: #616161; }
  .ccf-plans .features { margin-top: 20px; grid-template-columns: repeat(3, 1fr); gap: 10px 24px; }
}
`;
