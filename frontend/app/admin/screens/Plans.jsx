'use client';

import React, { useCallback, useEffect, useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { apiGet } from '../../../lib/api';
import { Button, Loading, Note, Page, Side } from '../look';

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

/** One limit: its name, how much of it is used, and what is left. */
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

/** The plan on the dark side: its name, its price (not in early access) and what it gives. */
const PlanCard = ({ plan, price, children }) => (
  <section aria-labelledby="ccf-plan">
    <h2 id="ccf-plan">{plan.name}</h2>
    {price ? <p>{priceLabel(plan.price)}<span>/month</span></p> : null}
    <ul>{planFeatures(plan).map((f) => <li key={f}>{f}</li>)}</ul>
    {children}
  </section>
);

/**
 * Plans (phase 161): the store's plan and how much of it is used. The app sells one plan, All-in-one; a store that
 * is still on an older plan sees its own limits, and All-in-one beside them with the button that switches to it.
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
      <Page title="Plans" note={error ? <Note bad action={<Button kind="l" onClick={load}>Try again</Button>}>{error}</Note> : null}>
        {error ? null : <Loading label="Loading your plan" />}
      </Page>
    );
  }

  const early = !!data.earlyAccess; // pays us directly: no Shopify price or button (phase 160)
  const plan = { ...(data.plan || { name: 'Free' }) };
  const usage = data.usage || {};
  plan.limits = { ...Object.fromEntries(Object.keys(usage).map((k) => [k, usage[k].limit])), ...plan.limits };
  const offer = !early && data.offer && data.offer.id !== data.tier ? data.offer : null;
  const reached = (data.reached || []).filter((k) => PAUSED[k]);
  const resets = resetDate(data.resetsAt);
  const expected = tierFromHandle(handle);
  const confirmed = expected ? expected === data.tier : data.tier !== 'free';

  const note = (
    <>
      {handle && confirmed ? <div role="status"><Note><b>Your {plan.name} plan is active.</b></Note></div> : null}
      {handle && !confirmed ? (
        <div role="status"><Note icon="clock" action={<Button kind="l" onClick={load}>Check again</Button>}>Shopify has not confirmed your new plan yet.</Note></div>
      ) : null}
      {reached.length ? <Note bad><b>You have reached a limit of the {plan.name} plan.</b> {reached.map((k) => PAUSED[k]).join(' ')}</Note> : null}
    </>
  );

  return (
    <Page title="Plans" note={note} data-page="plans"
      side={(
        <Side auto>
          <PlanCard plan={offer || plan} price={!early}>
            {early ? null : <Button kind="w" onClick={openPlans}>{offer ? `Switch to ${offer.name}` : 'Manage on Shopify'}</Button>}
          </PlanCard>
        </Side>
      )}>
      <InlineStyle css={CSS} />
      {offer ? <h2 className="lo-h pl-h">{plan.name}<small>{priceLabel(plan.price)}/month</small></h2> : null}
      <ul className="pl-u">
        {Object.keys(LIMIT_LABELS).filter((k) => usage[k]).map((k) => (
          <Usage key={k} id={k} used={usage[k].used} limit={usage[k].limit} resets={resets} />
        ))}
      </ul>
    </Page>
  );
}

const TICK = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%234ADE80' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 8.5l3.2 3.2L13 5'/%3E%3C/svg%3E\")";
const CSS = `
[data-page=plans] .lo-b.has-side,[data-page=plans] .lo-dk.is-auto{min-height:0;align-self:stretch}.pl-h{margin:0;padding:14px 12px 4px}
.pl-u li{display:grid;grid-template-columns:1fr auto;align-items:baseline;gap:2px 16px;padding:16px 12px}.pl-u li+li{border-top:1px solid #EFEDE9}
.pl-u .label{font-weight:550;color:#0B0B12}.pl-u .num{font-family:var(--disp);font-weight:600;font-size:22px;line-height:30px;letter-spacing:-.03em;font-variant-numeric:tabular-nums;color:#0B0B12}.pl-u .num small{font-family:var(--lo-font);font-size:14px;font-weight:400;letter-spacing:0;color:#6B6560}
.pl-u .track{grid-column:1/-1;height:6px;margin:4px 0;border-radius:9px;background:#ECEAE6;overflow:hidden}.pl-u .track i{display:block;height:100%;border-radius:9px;background:var(--ac)}.pl-u [data-state=near] .track i{background:#D97706}.pl-u [data-state=full] .track i{background:#B42318}
.pl-u .foot{grid-column:1/-1;color:#6B6560}.pl-u [data-state=full] .foot,.pl-u [data-state=full] .num{color:#B42318}
[data-page=plans] .lo-dk section{display:flex;flex-direction:column;align-items:flex-start;flex:1;width:100%;padding:14px 14px 6px}[data-page=plans] .lo-dk h2{font-family:var(--disp);font-weight:600;font-size:24px;line-height:30px;letter-spacing:-.03em}
[data-page=plans] .lo-dk p{margin-top:8px;font-family:var(--disp);font-weight:600;font-size:52px;line-height:58px;letter-spacing:-.045em}[data-page=plans] .lo-dk p span{margin-left:6px;font-family:var(--lo-font);font-size:15px;font-weight:500;letter-spacing:0;color:rgba(255,255,255,.72)}
[data-page=plans] .lo-dk ul{display:grid;gap:11px;margin:22px 0 28px}[data-page=plans] .lo-dk li{padding-left:28px;background:${TICK} 0 2px no-repeat;font-size:15px;line-height:21px;font-weight:500}[data-page=plans] .lo-dk .lo-btn{margin-top:auto}
@media (min-width:1620px){.pl-u li{padding:19px 12px}[data-page=plans] .lo-dk section{padding:22px 22px 12px}[data-page=plans] .lo-dk p{font-size:64px;line-height:70px}[data-page=plans] .lo-dk li{font-size:16px;line-height:23px;background-position:0 3.5px}}
@media (max-width:759px){[data-page=plans] .lo-dk .lo-btn{width:100%}}
`;
