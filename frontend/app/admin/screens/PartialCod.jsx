'use client';

import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { LiveStatus } from '../components/CodButtonSetup';

const ACCENT = '#303030'; // admin buttons are dark, no purple (adminLook test)
const SAMPLE_TOTAL = 1000;

/** Same rule as backend/utils/partialCod.computeAdvance (whole rupees; 0 = no part payment for this order). */
export function previewAdvance(s, total) {
  const t = Number(total);
  if (!s || !(t > 0)) return 0;
  let a = s.advanceType === 'percent' ? (t * Number(s.value)) / 100 : Number(s.value);
  if (s.advanceType === 'percent' && Number(s.maxAdvance) > 0) a = Math.min(a, Number(s.maxAdvance));
  a = Math.floor(a + 1e-6);
  return a >= 1 && a < t ? a : 0;
}

/** Same rule as backend/utils/partialCod.advanceRequired. */
export function previewMust(s, total) {
  const must = Number(s && s.mustAbove) || 0;
  return must > 0 && Number(total) >= must && previewAdvance(s, total) > 0;
}

export function rupees(n) {
  const v = Number(n) || 0;
  return `₹${Math.round(v) === v ? v.toLocaleString('en-IN') : v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const FIELDS = ['enabled', 'advanceType', 'value', 'maxAdvance', 'mustAbove', 'keyId'];
const NUMERIC = ['value', 'maxAdvance', 'mustAbove'];
export function hasChanges(form, saved) {
  if (!form || !saved) return false;
  if (form.keySecret) return true;
  return FIELDS.some((k) => (NUMERIC.includes(k) ? Number(form[k]) !== Number(saved[k]) : form[k] !== saved[k]));
}

function plansHref() {
  if (typeof window === 'undefined') return '/admin/plans';
  return `/admin/plans${window.location.search || ''}`;
}

function Section({ title, hint, children }) {
  return (
    <section style={ui.section}>
      <div style={ui.sectionHead}>
        <h2 style={ui.sectionTitle}>{title}</h2>
        {hint ? <p style={ui.sectionHint}>{hint}</p> : null}
      </div>
      <div style={ui.sectionBody}>{children}</div>
    </section>
  );
}

function MoneyInput({ label, suffix, ...props }) {
  return (
    <label style={ui.field}>
      <span style={ui.label}>{label}</span>
      <span style={ui.affix}>
        {suffix ? null : <span style={ui.affixSign}>₹</span>}
        <input aria-label={label} style={ui.affixInput} {...props} />
        {suffix ? <span style={ui.affixSign}>{suffix}</span> : null}
      </span>
    </label>
  );
}

/** The payment choice exactly as shoppers see it on the COD form. */
function Preview({ s, total }) {
  const adv = previewAdvance(s, total);
  const must = previewMust(s, total);
  return (
    <div style={ui.device} aria-label="Preview of the COD form">
      <div style={ui.pvSec}>How do you want to pay?</div>
      {adv ? (
        <>
          <div style={{ ...ui.pvOpt, ...ui.pvOptOn }} data-testid="preview-partial">
            <span style={{ ...ui.pvRadio, ...ui.pvRadioOn }} />
            <span>
              <strong style={{ display: 'block' }}>Pay {rupees(adv)} now</strong>
              <span style={ui.pvSub}>and {rupees(Math.round((total - adv) * 100) / 100)} in cash on delivery. UPI, card or netbanking.</span>
            </span>
          </div>
          {must ? (
            <p style={ui.pvSub}>A small advance is needed on this order. Pay the rest in cash when it arrives.</p>
          ) : (
            <div style={ui.pvOpt}>
              <span style={ui.pvRadio} />
              <span>
                <strong style={{ display: 'block' }}>Pay all on delivery</strong>
                <span style={ui.pvSub}>{rupees(total)} in cash when it arrives.</span>
              </span>
            </div>
          )}
          <div style={ui.pvPlace}>Pay {rupees(adv)} &amp; place order</div>
        </>
      ) : (
        <div style={ui.pvNone}>No part payment on a {rupees(total)} order: the advance would be under ₹1 or the whole order. Shoppers see the normal COD form.</div>
      )}
    </div>
  );
}

/** Phase 111 — Partial COD settings: advance amount and the seller's Razorpay keys. */
export default function PartialCod({ shop, onBack = null, onSetupButton = null }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sample, setSample] = useState(String(SAMPLE_TOTAL));

  function apply(d) {
    setData(d);
    setForm({ ...d.settings, keySecret: '' });
  }

  useEffect(() => {
    if (!shop) return;
    apiGet(`/api/partial-cod/${encodeURIComponent(shop)}`)
      .then(apply)
      .catch((err) => setError(err.message || 'Could not load Partial COD.'));
  }, [shop]);

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  function changeType(type) {
    if (type === form.advanceType) return;
    setForm((f) => ({ ...f, advanceType: type, value: type === 'fixed' ? 99 : 10 }));
    setSaved(false);
  }

  async function save() {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const body = {
        enabled: !!form.enabled,
        advanceType: form.advanceType,
        value: Number(form.value),
        maxAdvance: Number(form.maxAdvance) || 0,
        mustAbove: Number(form.mustAbove) || 0,
        keyId: String(form.keyId || '').trim(),
        keySecret: String(form.keySecret || '').trim(),
      };
      apply(await apiSend(`/api/partial-cod/${encodeURIComponent(shop)}`, 'PUT', body));
      setSaved(true);
    } catch (err) {
      setError(err.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const back = onBack ? <button type="button" onClick={onBack} style={ui.back}>← Cash on delivery</button> : null;

  if (!data || !form) {
    return (
      <div style={ui.page}>
        {back}
        <h1 style={ui.title}>Partial COD</h1>
        {error ? <p role="alert" style={ui.error}>{error}</p> : <p style={ui.sub} role="status">Loading…</p>}
      </div>
    );
  }

  const header = (
    <div style={ui.header}>
      <div>
        <h1 style={ui.title}>Partial COD</h1>
        <p style={ui.sub}>
          Shoppers pay a small advance online now and the rest in cash on delivery. Fewer fake orders and fewer
          parcels coming back. The advance goes straight to your own Razorpay account.
        </p>
      </div>
      <span style={{ ...ui.pill, ...(data.settings.enabled && data.allowed ? ui.pillOn : null) }}>
        {data.settings.enabled && data.allowed ? 'Live on COD form' : 'Off'}
      </span>
    </div>
  );

  if (!data.allowed) {
    return (
      <div style={ui.page}>
        {back}
        {header}
        <div role="status" style={ui.locked}>
          Partial COD is included in the {data.upgradePlanName} plan and above. You are on the {data.planName} plan.{' '}
          <a href={plansHref()} style={ui.link}>See plans</a>
        </div>
      </div>
    );
  }
  if (!data.inr) {
    return (
      <div style={ui.page}>
        {back}
        {header}
        <div role="status" style={ui.locked}>Partial COD works only for stores that sell in Indian rupees (₹).</div>
      </div>
    );
  }

  const pct = form.advanceType === 'percent';
  const total = Number(sample) > 0 ? Math.round(Number(sample) * 100) / 100 : SAMPLE_TOTAL;
  const dirty = hasChanges(form, data.settings);
  const s = data.settings;

  return (
    <div style={ui.page}>
      {back}
      {header}

      <div style={ui.cols}>
        <div style={ui.main}>
          <div style={ui.card} aria-label="Partial COD settings">
            <Section title="On or off" hint="Show the choice on your COD form.">
              <label style={ui.switchRow}>
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={!!form.enabled}
                  checked={!!form.enabled}
                  onChange={(e) => set('enabled', e.target.checked)}
                  style={ui.srOnly}
                />
                <span aria-hidden="true" style={{ ...ui.switchTrack, ...(form.enabled ? { background: '#29845A' } : null) }}>
                  <span style={{ ...ui.switchKnob, ...(form.enabled ? { transform: 'translateX(18px)' } : null) }} />
                </span>
                <span style={ui.switchText}>Ask for a small advance on COD orders</span>
              </label>
            </Section>

            {/* Phase 111c: the details show only while the switch is on. */}
            {form.enabled ? (<>
            <Section title="Advance" hint="Worked out on the order total after discounts. Rounded down to whole rupees.">
              <div role="radiogroup" aria-label="Advance type" style={ui.segment}>
                {[['fixed', 'Fixed ₹'], ['percent', 'Percent %']].map(([v, l]) => (
                  <label key={v} style={{ ...ui.segBtn, ...(form.advanceType === v ? ui.segOn : null) }}>
                    <input type="radio" name="pc-type" checked={form.advanceType === v} onChange={() => changeType(v)} style={ui.srOnly} />
                    {l}
                  </label>
                ))}
              </div>
              <div style={ui.grid}>
                {pct ? (
                  <>
                    <MoneyInput label="Advance (%)" suffix="%" type="number" min="1" max="90" value={form.value} onChange={(e) => set('value', e.target.value)} />
                    <MoneyInput label="Top limit (₹, 0 = no limit)" type="number" min="0" value={form.maxAdvance} onChange={(e) => set('maxAdvance', e.target.value)} />
                  </>
                ) : (
                  <MoneyInput label="Advance (₹)" type="number" min="1" value={form.value} onChange={(e) => set('value', e.target.value)} />
                )}
                <MoneyInput label="Must pay advance above (₹, 0 = never)" type="number" min="0" value={form.mustAbove} onChange={(e) => set('mustAbove', e.target.value)} />
              </div>
              <p style={ui.sectionHint}>
                Below that amount shoppers choose: pay the advance, or pay all on delivery. Above it, the advance is a must.
              </p>
            </Section>

            <Section title="Razorpay keys" hint="The advance is paid to your own Razorpay account. We never hold the money.">
              <div style={ui.grid}>
                <label style={ui.field}>
                  <span style={ui.label}>Key ID</span>
                  <input style={ui.input} type="text" autoComplete="off" spellCheck={false} placeholder="rzp_live_…" aria-label="Razorpay Key ID" value={form.keyId} onChange={(e) => set('keyId', e.target.value)} />
                </label>
                <label style={ui.field}>
                  <span style={ui.label}>Key Secret</span>
                  <input
                    style={ui.input}
                    type="password"
                    autoComplete="new-password"
                    spellCheck={false}
                    placeholder={s.hasSecret ? 'Saved · leave blank to keep' : 'Paste your Key Secret'}
                    aria-label="Razorpay Key Secret"
                    value={form.keySecret}
                    onChange={(e) => set('keySecret', e.target.value)}
                  />
                </label>
              </div>
              {s.mode === 'test' ? (
                <p role="status" style={ui.testNote}>Test keys: no real money moves. Switch to your live keys before you go live.</p>
              ) : null}
            </Section>
            </>) : null}

            <div style={ui.footer}>
              <div style={{ minHeight: 20 }}>
                {error ? <p role="alert" style={ui.error}>{error}</p> : null}
                {saved ? <p role="status" style={ui.ok}>Saved.</p> : null}
                {!error && !saved && dirty ? <p style={ui.unsaved}>Unsaved changes.</p> : null}
              </div>
              <button type="button" onClick={save} disabled={saving} style={ui.save}>
                {saving ? 'Checking and saving…' : 'Save'}
              </button>
            </div>
          </div>

          {form.enabled ? (
          <div style={ui.tips} aria-label="How to get your Razorpay keys">
            <div style={ui.tip}>
              <strong style={ui.tipTitle}>Get your Razorpay keys</strong>
              1. Sign up at razorpay.com and finish KYC.<br />
              2. In the Razorpay Dashboard open Account &amp; Settings → API Keys → Generate Key.<br />
              3. Copy the Key ID and Key Secret here and Save. We check them with Razorpay first.
            </div>
            <div style={ui.tip}>
              <strong style={ui.tipTitle}>On each order</strong>
              The order shows &quot;₹99 paid online · collect ₹901 in cash&quot;, and so does your new order email.
              Razorpay keeps its fee (about 2%) and pays the advance to your bank.
            </div>
          </div>
          ) : null}
        </div>

        <aside style={ui.side} aria-label="On your store and preview">
          <div style={ui.sticky}>
            {/* Phase 112: is the COD form (with Partial COD inside) live on the store? */}
            <div style={ui.liveCard} aria-label="On your store">
              <div style={ui.sideRow}>
                <span style={ui.sideHead}>On your store</span>
                <LiveStatus seenAt={data.codFormSeenAt} />
              </div>
              <p style={ui.liveText}>
                {!data.codFormSeenAt
                  ? 'Add the COD button to your product page first (theme editor or Canvas). Partial COD shows inside that form.'
                  : data.settings.enabled
                    ? 'Completed: shoppers see Partial COD in your COD form.'
                    : 'The COD button is live. Turn Partial COD on and save to show it in the form.'}
              </p>
              {!data.codFormSeenAt && (onSetupButton || onBack) ? (
                <button type="button" onClick={onSetupButton || onBack} style={ui.liveLink}>Set up the COD button →</button>
              ) : null}
            </div>
            {form.enabled ? (<>
            <div style={ui.sideRow}>
              <span style={ui.sideHead}>Preview</span>
              <label style={ui.sampleLabel}>
                Order total
                <span style={ui.sampleBox}>
                  <span style={ui.affixSign}>₹</span>
                  <input aria-label="Sample order total" type="number" min="1" value={sample} onChange={(e) => setSample(e.target.value)} style={ui.sampleInput} />
                </span>
              </label>
            </div>
            <Preview s={form} total={total} />
            </>) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}

const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const ui = {
  page: { maxWidth: 1080, margin: '0 auto', padding: '20px 20px 64px', fontFamily: FONT, color: '#111827' },
  back: { background: 'none', border: 'none', padding: '4px 0', marginBottom: 8, color: '#005BD3', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 16 },
  title: { fontSize: 20, fontWeight: 650, margin: 0, letterSpacing: '-.01em' },
  sub: { margin: '4px 0 0', fontSize: 13.5, color: '#6B7280', maxWidth: 640, lineHeight: 1.6 },
  pill: { fontSize: 12.5, fontWeight: 700, borderRadius: 999, padding: '5px 12px', background: '#F3F4F6', color: '#4B5563', whiteSpace: 'nowrap' },
  pillOn: { background: '#DCFCE7', color: '#166534' },
  locked: { background: '#F2F7FE', border: '1px solid #C6DCF8', color: '#13315C', borderRadius: 10, padding: '12px 14px', fontSize: 14, marginBottom: 16 },
  link: { color: ACCENT, fontWeight: 700, textDecoration: 'none' },
  cols: { display: 'flex', gap: 20, alignItems: 'flex-start', flexWrap: 'wrap' },
  main: { flex: '1 1 460px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 },
  card: { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 14, overflow: 'hidden' },
  section: { padding: '16px 20px', borderBottom: '1px solid #F3F4F6' },
  sectionHead: { marginBottom: 12 },
  sectionTitle: { fontSize: 15, fontWeight: 700, margin: 0 },
  sectionHint: { fontSize: 12.5, color: '#6B7280', margin: '2px 0 0' },
  sectionBody: { display: 'flex', flexDirection: 'column', gap: 12 },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 },
  label: { fontSize: 13, fontWeight: 600, color: '#374151' },
  input: { height: 38, border: '1px solid #D1D5DB', borderRadius: 8, padding: '0 10px', fontSize: 14, fontFamily: 'inherit', width: '100%', boxSizing: 'border-box', background: '#fff' },
  affix: { display: 'flex', alignItems: 'center', height: 38, border: '1px solid #D1D5DB', borderRadius: 8, background: '#fff', overflow: 'hidden' },
  affixSign: { padding: '0 10px', color: '#6B7280', fontSize: 14, background: '#F9FAFB', alignSelf: 'stretch', display: 'flex', alignItems: 'center' },
  affixInput: { flex: 1, minWidth: 0, height: '100%', border: 'none', outline: 'none', padding: '0 10px', fontSize: 14, fontFamily: 'inherit' },
  srOnly: { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: 0 },
  switchRow: { display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', position: 'relative' },
  switchTrack: { width: 40, height: 22, borderRadius: 999, background: '#D1D5DB', position: 'relative', flex: '0 0 auto', transition: 'background .15s' },
  switchKnob: { position: 'absolute', top: 2, left: 2, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.2)', transition: 'transform .15s' },
  switchText: { fontSize: 14, fontWeight: 600 },
  segment: { display: 'inline-flex', alignSelf: 'flex-start', background: '#F3F4F6', borderRadius: 10, padding: 3, gap: 2 },
  segBtn: { position: 'relative', padding: '7px 14px', borderRadius: 8, fontSize: 13.5, fontWeight: 600, color: '#4B5563', cursor: 'pointer' },
  segOn: { background: '#fff', color: '#111827', boxShadow: '0 1px 2px rgba(0,0,0,.08)' },
  testNote: { background: '#FFF8DB', border: '1px solid #F5E2A4', color: '#5E4200', borderRadius: 8, padding: '8px 12px', fontSize: 13, margin: 0 },
  footer: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 20px', background: '#FAFAFA' },
  error: { background: '#FFF4F4', border: '1px solid #FED3D1', color: '#8E1F0B', borderRadius: 8, padding: '8px 12px', fontSize: 13.5, margin: 0 },
  ok: { color: '#0C5132', fontSize: 14, fontWeight: 600, margin: 0 },
  unsaved: { color: '#8A6116', fontSize: 13, fontWeight: 600, margin: 0 },
  save: { height: 38, padding: '0 22px', borderRadius: 10, border: 'none', background: ACCENT, color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', flex: '0 0 auto' },
  tips: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 },
  tip: { fontSize: 12.5, color: '#4B5563', lineHeight: 1.6, background: '#F9FAFB', border: '1px solid #F3F4F6', borderRadius: 10, padding: '10px 12px' },
  tipTitle: { display: 'block', color: '#111827', fontSize: 13, marginBottom: 2 },
  side: { flex: '0 1 360px', minWidth: 280, alignSelf: 'stretch' },
  sticky: { position: 'sticky', top: 16 },
  liveCard: { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: '12px 14px', marginBottom: 16 },
  liveText: { fontSize: 13, color: '#4B5563', margin: '2px 0 0', lineHeight: 1.5 },
  liveLink: { background: 'none', border: 0, padding: 0, marginTop: 8, color: '#005BD3', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' },
  sideHead: { fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#6B7280' },
  sideRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  sampleLabel: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#6B7280', fontWeight: 600 },
  sampleBox: { display: 'flex', alignItems: 'center', height: 30, border: '1px solid #D1D5DB', borderRadius: 8, overflow: 'hidden', background: '#fff' },
  sampleInput: { width: 80, height: '100%', border: 'none', outline: 'none', padding: '0 8px', fontSize: 13, fontFamily: 'inherit' },
  device: { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 16, padding: 16, boxShadow: '0 8px 24px rgba(17,24,39,.06)', fontSize: 13 },
  pvSec: { fontSize: 13, fontWeight: 700, margin: '0 0 4px' },
  pvOpt: { display: 'flex', gap: 10, alignItems: 'flex-start', border: '1px solid #D4D4D8', borderRadius: 10, padding: 10, marginTop: 8 },
  pvOptOn: { borderColor: '#18181B', boxShadow: '0 0 0 1px #18181B' },
  pvRadio: { width: 16, height: 16, borderRadius: '50%', border: '1.5px solid #A1A1AA', flex: '0 0 auto', marginTop: 1, boxSizing: 'border-box' },
  pvRadioOn: { border: '5px solid #18181B' },
  pvSub: { display: 'block', fontSize: 12, color: '#52525B', marginTop: 4, lineHeight: 1.45 },
  pvPlace: { marginTop: 12, minHeight: 40, borderRadius: 10, background: '#18181B', color: '#fff', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  pvNone: { fontSize: 12.5, color: '#6B7280', background: '#F9FAFB', border: '1px dashed #E5E7EB', borderRadius: 10, padding: 12 },
};
