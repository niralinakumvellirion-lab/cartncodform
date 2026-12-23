'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';

const ACCENT = '#303030'; // phase 76: simple design, same as the other admin pages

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

/** The lines on a plan card, from the plan's limits. */
export function planFeatures(plan) {
  const l = plan.limits || {};
  const line = (v, one, many) => (v === null || v === undefined ? `Unlimited ${many}` : `${fmt(v)} ${one}`);
  const out = [
    line(l.codOrders, 'COD orders / month', 'COD orders'),
    line(l.subscribers, 'push subscribers', 'push subscribers'),
    line(l.messages, 'automated messages / month', 'automated messages'),
    'Product reviews',
  ];
  if (plan.prepaidOffer) out.push('Prepaid offer on the COD form');
  if (plan.aiCopy) out.push('AI-written messages');
  if (plan.prioritySupport) out.push('Priority support');
  return out;
}

/** Tier named by Shopify's plan_handle (welcome link back from the plan page), or null. */
export function tierFromHandle(handle) {
  const h = String(handle || '').toLowerCase();
  for (const t of ['growth', 'starter', 'pro', 'free']) {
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

// Poppins from Google Fonts, added once to the page (the same way the platform pages load their fonts).
export const POPPINS_HREF = 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap';
export function usePoppins() {
  useEffect(() => {
    if (typeof document === 'undefined' || document.querySelector('link[data-ccf-poppins]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = POPPINS_HREF;
    link.setAttribute('data-ccf-poppins', '');
    document.head.appendChild(link);
  }, []);
}

export const TAGLINES = {
  free: 'Try the app on a new store',
  starter: 'For stores getting their first orders',
  growth: 'For brands growing every month',
  pro: 'For high-volume stores',
};

const Check = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" style={{ flex: '0 0 auto', marginTop: 1 }}>
    <circle cx="10" cy="10" r="10" fill="#E8F5EE" />
    <path d="M6 10.4l2.6 2.6L14 7.6" fill="none" stroke="#0E8A4F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Shield = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: '0 0 auto' }}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" />
  </svg>
);

function UsageRow({ id, used, limit, plain }) {
  const unlimited = limit === null || limit === undefined;
  const pct = unlimited ? 0 : Math.min(100, Math.round(((used || 0) / Math.max(1, limit)) * 100));
  const reached = !unlimited && used >= limit;
  const color = reached ? '#D72C0D' : pct >= 80 ? '#B98900' : ACCENT;
  return (
    <div style={ui.usageTile} data-usage={id}>
      <div style={ui.usageLabel}>{LIMIT_LABELS[id]}</div>
      <div style={ui.usageNum}>
        {unlimited ? `${fmt(used || 0)} · Unlimited` : `${fmt(used || 0)} of ${fmt(limit)}`}
      </div>
      {unlimited ? (
        plain ? null : <div style={ui.usageFoot}>No limit on your plan</div>
      ) : (
        <>
          <div
            style={ui.track}
            role="progressbar"
            aria-label={LIMIT_LABELS[id]}
            aria-valuemin={0}
            aria-valuemax={limit}
            aria-valuenow={Math.min(used || 0, limit)}
          >
            <div style={{ ...ui.fill, width: `${pct}%`, background: color }} />
          </div>
          <div style={{ ...ui.usageFoot, ...(reached ? ui.reached : null) }}>{reached ? 'Limit reached' : `${pct}% used`}</div>
        </>
      )}
    </div>
  );
}

/** Plans and usage: current plan, how much of each limit is used, and the four plans. */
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
      .then((d) => {
        // Back from Shopify with its $0 Free plan, which Shopify may not list as a subscription: record
        // Free as the plan choice so the app does not ask "Choose your plan" again (unlocks nothing).
        if (d && d.needsPlanChoice === true && tierFromHandle(handle) === 'free') {
          return apiSend(`/api/billing/${encodeURIComponent(shop)}/choose-free`, 'POST', {})
            .then(() => setData({ ...d, needsPlanChoice: false }))
            .catch(() => setData(d));
        }
        return setData(d);
      })
      .catch((err) => setError(err.message || 'Could not load your plan.'));
  }, [shop, handle]);

  useEffect(() => { load(); }, [load]);

  function openPlans() {
    if (data && data.upgradeUrl) window.open(data.upgradeUrl, '_top');
  }

  // Early access: the store pays us directly, so no Shopify plans, prices or plan button here (phase 160).
  const early = !!(data && data.earlyAccess);

  const header = (
    <div style={ui.header}>
      <div>
        <h1 style={ui.title}>Plans and usage</h1>
        {early ? null : (
          <p style={ui.subtitle}>
            Every plan includes web push, cart emails, the COD form, birthday gifts, quantity discounts and reviews.
          </p>
        )}
      </div>
      {early ? null : <span style={ui.chip}><Shield />Billed securely by Shopify</span>}
    </div>
  );

  if (error) {
    return (
      <div style={ui.page}>
        {header}
        <div role="alert" style={ui.error}>
          {error}{' '}
          <button type="button" onClick={load} style={ui.linkBtn}>Try again</button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div style={ui.page}>
        {header}
        <p style={ui.loading} role="status">Loading your plan…</p>
      </div>
    );
  }

  const plans = data.plans || [];
  const current = plans.find((p) => p.id === data.tier) || data.plan || { name: 'Free' };
  const currentIndex = plans.findIndex((p) => p.id === data.tier);
  const reached = data.reached || [];
  const onFree = data.tier === 'free';

  return (
    <div style={ui.page}>
      {header}

      {handle ? (() => {
        const expected = tierFromHandle(handle);
        const confirmed = expected ? expected === data.tier : data.tier !== 'free';
        return confirmed ? (
          <div role="status" style={ui.ok}>
            <strong>Your {current.name} plan is active.</strong> Thanks! The new limits apply now.
          </div>
        ) : (
          <div role="status" style={ui.info}>
            Shopify has not confirmed your new plan yet. This can take a minute.{' '}
            <button type="button" onClick={load} style={ui.linkBtn}>Check again</button>
          </div>
        );
      })() : null}

      {reached.length ? (
        <div role="alert" style={ui.warn}>
          <strong>You have reached a limit of the {current.name} plan.</strong>{' '}
          {reached.includes('codOrders') ? 'The COD form is paused. ' : ''}
          {reached.includes('subscribers') ? 'New push sign-ups are paused. ' : ''}
          {reached.includes('messages') ? 'Automated messages are paused. ' : ''}
          {reached.includes('emails') ? 'Emails to your customers are paused. ' : ''}
          {early
            ? `Usage resets on ${resetDate(data.resetsAt)}.`
            : `Upgrade to continue${reached.some((k) => k !== 'subscribers') ? `, or wait for the reset on ${resetDate(data.resetsAt)}` : ''}.`}
        </div>
      ) : null}

      <section style={ui.current} aria-labelledby="ccf-current-plan">
        <div style={ui.currentHead}>
          <div>
            {early ? null : <div style={ui.eyebrow}>Current plan</div>}
            <h2 id="ccf-current-plan" style={ui.currentName}>
              {current.name}
              {early ? null : <span style={ui.currentPrice}>{priceLabel(current.price)}/month</span>}
            </h2>
            <div style={ui.resets}>Monthly usage resets on {resetDate(data.resetsAt)}</div>
          </div>
          {early ? null : <button type="button" onClick={openPlans} style={ui.changeBtn}>Change plan</button>}
        </div>
        <div style={ui.usageGrid}>
          {['codOrders', 'subscribers', 'messages', ...(early ? ['emails'] : [])].map((k) => (
            <UsageRow key={k} id={k} used={data.usage?.[k]?.used} limit={data.usage?.[k]?.limit} plain={early} />
          ))}
        </div>
      </section>

      {early ? null : (
        <>
          <h2 style={ui.sectionTitle}>Choose the plan that fits your store</h2>
          <div style={ui.grid}>
            {plans.map((p, i) => {
              const isCurrent = p.id === data.tier;
              const popular = p.id === 'growth';
              const label = isCurrent ? 'Current plan' : i > currentIndex ? `Upgrade to ${p.name}` : `Switch to ${p.name}`;
              let btnStyle = ui.btnSecondary;
              if (isCurrent) btnStyle = ui.btnCurrent;
              else if (i > currentIndex) btnStyle = popular ? null : ui.btnDark;
              return (
                <section
                  key={p.id}
                  data-plan={p.id}
                  aria-label={`${p.name} plan`}
                  style={{ ...ui.plan, ...(isCurrent ? ui.planCurrent : popular ? ui.planPopular : null) }}
                >
                  {popular && !isCurrent ? <div style={ui.badge}>Most popular</div> : null}
                  {isCurrent ? <div style={{ ...ui.badge, background: '#303030' }}>Your plan</div> : null}
                  <h3 style={ui.planName}>{p.name}</h3>
                  <p style={ui.tagline}>{TAGLINES[p.id] || ''}</p>
                  <div style={ui.planPrice}>
                    {priceLabel(p.price)}<span style={ui.per}>/month</span>
                  </div>
                  <div style={ui.trialRow}>
                    {p.price && onFree && Number(data.trialDays) > 0 ? (
                      <span style={ui.trial}>{data.trialDays}-day free trial</span>
                    ) : null}
                  </div>
                  <button type="button" disabled={isCurrent} onClick={openPlans} style={{ ...ui.btn, ...btnStyle }}>
                    {label}
                  </button>
                  <div style={ui.divider} />
                  <ul style={ui.list}>
                    {planFeatures(p).map((f) => (
                      <li key={f} style={ui.li}><Check />{f}</li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>

          <p style={ui.note}>
            <Shield />
            <span>
              Plans are billed by Shopify and appear on your Shopify bill. You choose or change your plan on
              Shopify&apos;s plan page; this page updates when you come back.
            </span>
          </p>
        </>
      )}
    </div>
  );
}

const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "San Francisco", "Segoe UI", Roboto, sans-serif';
const CARD_SHADOW = '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)';
const ui = {
  page: { maxWidth: 1040, margin: '0 auto', padding: '20px 16px 64px', fontFamily: FONT, color: '#303030', WebkitFontSmoothing: 'antialiased', MozOsxFontSmoothing: 'grayscale' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 16 },
  title: { fontSize: 20, fontWeight: 650, margin: 0, color: '#303030', lineHeight: '28px' },
  subtitle: { margin: '2px 0 0', fontSize: 13, color: '#616161', maxWidth: 640, lineHeight: 1.5 },
  chip: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 550, color: '#0C5132', background: '#CDFEE1', borderRadius: 8, padding: '3px 8px', whiteSpace: 'nowrap' },
  loading: { fontSize: 13, color: '#616161' },
  error: { background: '#FEE9E8', color: '#8E1F0B', borderRadius: 12, padding: '12px 16px', fontSize: 13 },
  linkBtn: { background: 'none', border: 'none', color: '#005BD3', fontWeight: 550, cursor: 'pointer', padding: 0, fontSize: 13, fontFamily: 'inherit' },
  ok: { background: '#CDFEE1', color: '#0C5132', borderRadius: 12, padding: '12px 16px', fontSize: 13, lineHeight: 1.5, marginBottom: 16 },
  info: { background: '#EAF4FF', color: '#00527C', borderRadius: 12, padding: '12px 16px', fontSize: 13, lineHeight: 1.5, marginBottom: 16 },
  warn: { background: '#FFF1E3', color: '#5E4200', borderRadius: 12, padding: '12px 16px', fontSize: 13, lineHeight: 1.5, marginBottom: 16 },
  current: { background: '#fff', borderRadius: 12, padding: 16, marginBottom: 24, boxShadow: CARD_SHADOW },
  currentHead: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 14 },
  eyebrow: { fontSize: 12, fontWeight: 550, color: '#616161' },
  currentName: { fontSize: 16, fontWeight: 650, margin: '2px 0 2px', display: 'flex', alignItems: 'baseline', gap: 8, color: '#303030' },
  currentPrice: { fontSize: 13, fontWeight: 450, color: '#616161' },
  resets: { fontSize: 13, color: '#616161' },
  changeBtn: { height: 32, padding: '0 12px', borderRadius: 8, border: 'none', background: '#fff', color: '#303030', fontWeight: 550, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', boxShadow: '0 0 0 1px #E3E3E3, 0 1px 0 0 rgba(0,0,0,.05)' },
  usageGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 },
  usageTile: { background: '#F7F7F7', borderRadius: 10, padding: '12px 14px' },
  usageLabel: { fontSize: 13, color: '#616161', fontWeight: 450 },
  usageNum: { fontSize: 16, fontWeight: 600, margin: '4px 0 8px', fontVariantNumeric: 'tabular-nums', color: '#303030' },
  usageFoot: { fontSize: 12, color: '#616161', marginTop: 6 },
  track: { height: 6, background: '#E3E3E3', borderRadius: 99, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 99, transition: 'width .3s ease' },
  reached: { fontWeight: 600, color: '#8E1F0B' },
  sectionTitle: { fontSize: 14, fontWeight: 650, margin: '0 0 18px', color: '#303030' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, alignItems: 'stretch' },
  plan: { position: 'relative', background: '#fff', borderRadius: 12, padding: '22px 16px 16px', display: 'flex', flexDirection: 'column', boxShadow: CARD_SHADOW },
  planCurrent: { boxShadow: '0 0 0 2px #303030' },
  planPopular: { boxShadow: '0 0 0 2px #29845A, 0 6px 18px rgba(0,0,0,.06)' },
  badge: { position: 'absolute', top: -11, left: 16, background: '#29845A', color: '#fff', fontSize: 11.5, fontWeight: 550, borderRadius: 8, padding: '3px 8px' },
  planName: { fontSize: 15, fontWeight: 650, margin: 0, color: '#303030' },
  tagline: { fontSize: 13, color: '#616161', margin: '4px 0 14px', minHeight: 38, lineHeight: 1.45 },
  planPrice: { fontSize: 26, fontWeight: 650, letterSpacing: '-0.01em', lineHeight: 1, color: '#303030' },
  per: { fontSize: 13, fontWeight: 450, color: '#616161', marginLeft: 4, letterSpacing: 0 },
  trialRow: { minHeight: 24, margin: '10px 0 14px' },
  trial: { display: 'inline-block', fontSize: 12, fontWeight: 550, color: '#0C5132', background: '#CDFEE1', borderRadius: 8, padding: '3px 8px' },
  btn: { height: 36, borderRadius: 8, border: 'none', background: '#303030', color: '#fff', fontWeight: 550, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' },
  btnDark: { background: '#303030' },
  btnSecondary: { background: '#fff', color: '#303030', boxShadow: '0 0 0 1px #E3E3E3, 0 1px 0 0 rgba(0,0,0,.05)' },
  btnCurrent: { background: '#F1F1F1', color: '#8A8A8A', cursor: 'default' },
  divider: { height: 1, background: '#EBEBEB', margin: '16px 0 12px' },
  list: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  li: { display: 'flex', gap: 8, fontSize: 13, color: '#303030', lineHeight: 1.45 },
  note: { display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 20, fontSize: 13, color: '#616161', lineHeight: 1.55 },
};
