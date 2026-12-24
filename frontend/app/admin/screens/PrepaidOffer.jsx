'use client';

import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { useStoreProduct } from '../../../lib/storeProduct';
import PrepaidLocked from './PrepaidLocked';
import PrepaidPreview from './PrepaidPreview';
import PrepaidButtonDesign, { Radios, DESIGN_CSS } from './PrepaidButtonDesign';
import InlineStyle from '../../components/InlineStyle';
import CORE from '../../../lib/prepaidButton';
import { useCurrency, currencySymbol, money as shopMoney } from '../components/money';

const ACCENT = '#4F46E5'; // the button colour of a store that never picked one
const SAMPLE_PRICE = 999;

/** The saving on an order: the server's own rule (0 = the order does not qualify). */
export const previewAmount = CORE.amount;

export function money(n, currency) {
  if (currency && currency !== 'INR') return shopMoney(n, currency);
  const v = Number(n) || 0;
  return `₹${Math.round(v) === v ? v.toLocaleString('en-IN') : v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const moneyIn = (n, currency) => money(n, currency);

/** One plain sentence saying how the saving in the preview was worked out. */
export function explainSaving(s, price, currency) {
  const money = (n) => moneyIn(n, currency);
  const p = Number(price);
  const min = Number(s.minOrder) || 0;
  if (p < min) return `A ${money(p)} order is below your minimum of ${money(min)}, so no offer is shown.`;
  const amount = previewAmount(s, p);
  if (s.discountType === 'fixed') {
    if (!amount) return `A ${money(Number(s.value) || 0)} discount would cover this whole ${money(p)} order, so no offer is shown.`;
    return min > 0 ? `${money(amount)} off every order of ${money(min)} or more.` : `${money(amount)} off every order.`;
  }
  const raw = Math.floor((p * Number(s.value || 0)) + 1e-6) / 100;
  const max = Number(s.maxDiscount) || 0;
  if (!amount) return 'With these settings no offer is shown for this order.';
  if (max > 0 && raw > max) return `${s.value}% of ${money(p)} is ${money(raw)}, limited to your maximum of ${money(max)}.`;
  return `${s.value}% of ${money(p)} = ${money(amount)} off.`;
}

const LAYOUTS = [['card', 'Card with button'], ['button', 'Button only']];

const NUMERIC = ['value', 'maxDiscount', 'minOrder'];
/** True when the form differs from the saved settings (numbers typed as text count as equal). */
export function hasChanges(form, saved) {
  if (!form || !saved) return false;
  return Object.keys(saved).some((k) => (NUMERIC.includes(k) ? Number(form[k]) !== Number(saved[k]) : form[k] !== saved[k]));
}

function plansHref() {
  if (typeof window === 'undefined') return '/admin/plans';
  return `/admin/plans${window.location.search || ''}`;
}

// Colours with a code being typed: the preview keeps the last complete one.
const COLOURS = ['accentColor', 'gradientTo', 'buttonTextColor'];
const drawable = (k, v) => HEX.test(v || '') || (k !== 'accentColor' && v === '');

function Stat({ label, value }) {
  return (
    <div style={ui.stat}>
      <div style={ui.statValue}>{value}</div>
      <div style={ui.statLabel}>{label}</div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="ppd-sec" aria-label={title}>
      <h2 className="ppd-h">{title}</h2>
      {children}
    </section>
  );
}

/** Text input with a money or % sign inside the box. */
function AffixInput({ label, prefix, suffix, ...props }) {
  return (
    <label style={ui.field}>
      <span style={ui.label}>{label}</span>
      <span style={ui.affix}>
        {prefix ? <span style={ui.affixSign}>{prefix}</span> : null}
        <input {...props} aria-label={label} style={ui.affixInput} />
        {suffix ? <span style={ui.affixSign}>{suffix}</span> : null}
      </span>
    </label>
  );
}

/** Settings for the "Pay online and save" offer on the COD form. */
export default function PrepaidOffer({ shop, initialData = null, onBack = null }) {
  const storeProduct = useStoreProduct(shop); // phase 139: the store's own product name in the preview
  const currency = useCurrency(); // the store's currency (₹ until known)
  const sym = currencySymbol(currency);
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sample, setSample] = useState(String(SAMPLE_PRICE));
  const [good, setGood] = useState({ accentColor: ACCENT, gradientTo: '', buttonTextColor: '' });

  useEffect(() => {
    function apply(d) {
      const settings = { ...CORE.DEFAULTS, ...d.settings };
      setData({ ...d, settings });
      setForm(settings);
      keepColours(settings);
    }
    // The COD page may already have loaded it (for the lock badge on the tab).
    if (initialData) { apply(initialData); return; }
    if (!shop) return;
    apiGet(`/api/prepaid-offer/${encodeURIComponent(shop)}`)
      .then(apply)
      .catch((err) => setError(err.message || 'Could not load the prepaid offer.'));
  }, [shop, initialData]);

  function keepColours(patch) {
    const done = COLOURS.filter((k) => patch[k] !== undefined && drawable(k, patch[k]));
    if (done.length) setGood((g) => ({ ...g, ...Object.fromEntries(done.map((k) => [k, patch[k]])) }));
  }

  function change(patch) {
    setForm((f) => ({ ...f, ...patch }));
    keepColours(patch);
    setSaved(false);
  }
  const set = (key, value) => change({ [key]: value });

  // Switching % <-> amount starts from a sensible amount instead of carrying "5" over as 5 rupees / dollars.
  function changeType(type) {
    if (type === form.discountType) return;
    setForm((f) => ({ ...f, discountType: type, value: type === 'fixed' ? 50 : 5 }));
    setSaved(false);
  }

  async function save() {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const body = {
        ...form,
        value: Number(form.value),
        maxDiscount: Number(form.maxDiscount),
        minOrder: Number(form.minOrder),
      };
      const d = await apiSend(`/api/prepaid-offer/${encodeURIComponent(shop)}`, 'PUT', body);
      const settings = { ...CORE.DEFAULTS, ...d.settings };
      setData({ ...d, settings });
      setForm(settings);
      keepColours(settings);
      setSaved(true);
    } catch (err) {
      setError(err.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  if (!data || !form) {
    return (
      <div style={ui.page}>
        {onBack ? <button type="button" onClick={onBack} style={ui.back}>← Cash on delivery</button> : null}
        <h1 style={ui.title}>Prepaid offer</h1>
        {error ?<p role="alert" style={ui.error}>{error}</p> : <p style={ui.sub} role="status">Loading…</p>}
      </div>
    );
  }

  // Old Free plan: what the offer does, a locked preview and the way to unlock it.
  if (!data.allowed) {
    return <PrepaidLocked data={data} onBack={onBack} />;
  }

  const locked = !data.allowed;
  const pct = form.discountType === 'percent';
  const st = data.stats || {};
  const shown = { ...form, ...good };
  const price = Number(sample) > 0 ? Math.round(Number(sample) * 100) / 100 : SAMPLE_PRICE;
  const dirty = hasChanges(form, data.settings);
  const liveNow = !!data.settings.enabled && !locked;

  return (
    <div className="ppd-page" style={ui.page}>
      <InlineStyle css={DESIGN_CSS} />
      {onBack ? <button type="button" onClick={onBack} style={ui.back}>← Cash on delivery</button> : null}
      <div style={ui.header}>
        <h1 style={ui.title}>Prepaid offer</h1>
        <span style={{ ...ui.pill, ...(liveNow ? ui.pillOn : null) }}>
          {liveNow ? 'Live on COD form' : 'Off'}
        </span>
      </div>

      {locked ? (
        <div role="status" style={ui.locked}>
          The prepaid offer is included in the {data.upgradePlan ? data.upgradePlan.name : 'All-in-one'} plan. You are on the {data.planName} plan.{' '}
          <a href={plansHref()} style={ui.link}>See plan</a>
        </div>
      ) : null}

      <section className="ppd-numbers" aria-label="This month">
      <h2 style={ui.statsHead}>This month</h2>
      <div className="ppd-stats" style={ui.stats}>
        <Stat label="Chose to pay online" value={st.offersTaken || 0} />
        <Stat label="Prepaid orders" value={st.prepaidOrders || 0} />
        <Stat label="Prepaid sales" value={money(Math.round(Number(st.prepaidRevenue) || 0), currency)} />
        <Stat label="Discount given" value={money(Math.round(Number(st.discountGiven) || 0), currency)} />
        <Stat label="Used code but paid COD" value={st.usedWithCod || 0} />
      </div>
      </section>

      <div className="ppd-wrap" style={ui.cols}>
        <div className="ppd-main" style={ui.main}>
        <div style={ui.card} aria-label="Offer settings">
          <Section title="Offer">
            <label style={{ ...ui.switchRow, ...(locked ? { opacity: 0.55 } : null) }}>
              <input
                type="checkbox"
                role="switch"
                aria-checked={!!form.enabled}
                checked={!!form.enabled}
                disabled={locked}
                onChange={(e) => set('enabled', e.target.checked)}
                style={ui.srOnly}
              />
              <span aria-hidden="true" style={{ ...ui.switchTrack, ...(form.enabled ? { background: '#29845A' } : null) }}>
                <span style={{ ...ui.switchKnob, ...(form.enabled ? { transform: 'translateX(18px)' } : null) }} />
              </span>
              <span style={ui.switchText}>Show the offer on the COD form</span>
            </label>
            <Radios name="layout" label="Show as" hideLabel value={form.layout} options={LAYOUTS} onChange={(v) => set('layout', v)} />
          </Section>

          <Section title="Discount">
            <Radios name="type" label="Discount type" hideLabel value={form.discountType} options={[['percent', 'Percentage'], ['fixed', `Fixed amount (${sym})`]]} onChange={changeType} />
            <div style={ui.grid}>
              {pct ? (
                <>
                  <AffixInput label="Discount (%)" suffix="%" type="number" min="1" max="90" value={form.value} onChange={(e) => set('value', e.target.value)} />
                  <AffixInput label={`Maximum discount (${sym}, 0 = no limit)`} prefix={sym} type="number" min="0" value={form.maxDiscount} onChange={(e) => set('maxDiscount', e.target.value)} />
                </>
              ) : (
                <AffixInput label={`Discount (${sym})`} prefix={sym} type="number" min="1" value={form.value} onChange={(e) => set('value', e.target.value)} />
              )}
              <AffixInput label={`Minimum order (${sym}, 0 = every order)`} prefix={sym} type="number" min="0" value={form.minOrder} onChange={(e) => set('minOrder', e.target.value)} />
            </div>
          </Section>

          <PrepaidButtonDesign form={form} shown={shown} set={change} />

          <div className="ppd-footer" style={ui.footer}>
            <div style={{ minHeight: 20 }}>
              {error ? <p role="alert" style={ui.error}>{error}</p> : null}
              {saved ? <p role="status" style={ui.ok}>Saved.</p> : null}
              {!error && !saved && dirty ? (
                <p style={ui.unsaved}>Unsaved changes</p>
              ) : null}
            </div>
            <button type="button" onClick={save} disabled={saving} style={ui.save}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>

        </div>

        {/* The column runs the full height of the settings; only the preview inside it sticks. */}
        <aside className="ppd-side" style={ui.side} aria-label="Preview">
          <div style={ui.sticky} data-testid="preview-sticky">
            <div className="ppd-sample" style={ui.sideRow}>
              <h2 className="ppd-h">Preview</h2>
              <label style={ui.sampleLabel}>
                Order amount
                <span style={ui.sampleBox}>
                  <span style={ui.affixSign}>{sym}</span>
                  <input aria-label="Sample order amount" type="number" min="1" value={sample} onChange={(e) => setSample(e.target.value)} style={ui.sampleInput} />
                </span>
              </label>
            </div>
            <PrepaidPreview s={shown} price={price} money={(n) => money(n, currency)} productName={storeProduct ? storeProduct.title : undefined} />
            <p className={previewAmount(form, price) ? 'ppd-why' : 'ppd-why is-none'} style={ui.explain} data-testid="preview-explain">{explainSaving(form, price, currency)}</p>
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
  statsHead: { fontSize: 15, fontWeight: 700, margin: '0 0 8px' },
  stats: { display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 20 },
  stat: { flex: '1 1 110px', minWidth: 0, background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: '12px 14px' },
  statValue: { fontSize: 18, fontWeight: 800, fontVariantNumeric: 'tabular-nums', lineHeight: 1.25 },
  statLabel: { fontSize: 12.5, color: '#6B7280', marginTop: 2 },
  cols: { display: 'flex', gap: 20, alignItems: 'flex-start', flexWrap: 'wrap' },
  main: { flex: '1 1 460px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 },
  card: { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 14 },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 },
  label: { fontSize: 13, fontWeight: 600, color: '#374151' },
  affix: { display: 'flex', alignItems: 'center', height: 38, border: '1px solid #D1D5DB', borderRadius: 8, background: '#fff', overflow: 'hidden' },
  affixSign: { padding: '0 10px', color: '#6B7280', fontSize: 14, background: '#F9FAFB', alignSelf: 'stretch', display: 'flex', alignItems: 'center' },
  affixInput: { flex: 1, minWidth: 0, height: '100%', border: 'none', outline: 'none', padding: '0 10px', fontSize: 14, fontFamily: 'inherit' },
  srOnly: { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap', border: 0 },
  switchRow: { display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', position: 'relative' },
  switchTrack: { width: 40, height: 22, borderRadius: 999, background: '#D1D5DB', position: 'relative', flex: '0 0 auto', transition: 'background .15s' },
  switchKnob: { position: 'absolute', top: 2, left: 2, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.2)', transition: 'transform .15s' },
  switchText: { fontSize: 14, fontWeight: 600 },
  footer: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 20px', background: '#FAFAFA' },
  error: { background: '#FFF4F4', border: '1px solid #FED3D1', color: '#8E1F0B', borderRadius: 8, padding: '8px 12px', fontSize: 13.5, margin: 0 },
  ok: { color: '#0C5132', fontSize: 14, fontWeight: 600, margin: 0 },
  save: { height: 38, padding: '0 22px', borderRadius: 10, border: 'none', background: '#303030', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit', flex: '0 0 auto' },
  side: { flex: '0 1 360px', minWidth: 280, alignSelf: 'stretch' },
  sticky: { position: 'sticky', top: 16 },
  sideRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  sampleLabel: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#6B7280', fontWeight: 600 },
  sampleBox: { display: 'flex', alignItems: 'center', height: 30, border: '1px solid #D1D5DB', borderRadius: 8, overflow: 'hidden', background: '#fff' },
  sampleInput: { width: 80, height: '100%', border: 'none', outline: 'none', padding: '0 8px', fontSize: 13, fontFamily: 'inherit' },
  explain: { fontSize: 12.5, color: '#4B5563', margin: '10px 2px 0', lineHeight: 1.5 },
  unsaved: { color: '#8A6116', fontSize: 13, fontWeight: 600, margin: 0 },
};
