'use client';

import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { useStoreProduct } from '../../../lib/storeProduct';
import PrepaidLocked from './PrepaidLocked';
import PrepaidPreview from './PrepaidPreview';
import PrepaidButtonDesign, { Radios } from './PrepaidButtonDesign';
import InlineStyle from '../../components/InlineStyle';
import CORE from '../../../lib/prepaidButton';
import { useCurrency, currencySymbol, money as shopMoney } from '../components/money';
import { Loading, Note, Numbers, Page, SaveBar, Section, Side, TabSwitch } from '../look';
import { Amount, CodStyle, TITLE, Try } from './CodParts';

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

// Colours with a code being typed: the preview keeps the last complete one.
const COLOURS = ['accentColor', 'gradientTo', 'buttonTextColor'];
const drawable = (k, v) => HEX.test(v || '') || (k !== 'accentColor' && v === '');

/** Settings for the "Pay online and save" offer on the COD form. Phase 191: a tab of the Cash on delivery page. */
export default function PrepaidOffer({ shop, initialData = null, frame = {}, onSaved = null }) {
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

  async function save(next = form) {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const body = {
        ...next,
        value: Number(next.value),
        maxDiscount: Number(next.maxDiscount),
        minOrder: Number(next.minOrder),
      };
      const d = await apiSend(`/api/prepaid-offer/${encodeURIComponent(shop)}`, 'PUT', body);
      const settings = { ...CORE.DEFAULTS, ...d.settings };
      setData({ ...d, settings });
      setForm(settings);
      keepColours(settings);
      setSaved(true);
      if (onSaved) onSaved(d);
    } catch (err) {
      setError(err.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    setForm(data.settings);
    keepColours(data.settings);
    setError('');
    setSaved(false);
  }

  if (!data || !form) {
    return (
      <Page title={TITLE} {...frame} side={<Side />}>
        <CodStyle />{error ? <Note bad>{error}</Note> : <Loading label="Loading the prepaid offer" />}
      </Page>
    );
  }

  // Old Free plan: what the offer does, a locked preview and the way to unlock it.
  if (!data.allowed) return <PrepaidLocked data={data} frame={frame} />;

  const pct = form.discountType === 'percent';
  const st = data.stats || {};
  const shown = { ...form, ...good };
  const price = Number(sample) > 0 ? Math.round(Number(sample) * 100) / 100 : SAMPLE_PRICE;
  const dirty = hasChanges(form, data.settings);
  const whole = (n) => money(Math.round(Number(n) || 0), currency);

  return (
    <Page
      title={TITLE}
      {...frame}
      side={(
        <Side auto role="complementary" aria-label="Preview" data-testid="preview-sticky">
          <Try label="Order amount" name="Sample order amount" sign={sym} value={sample} onChange={setSample} />
          <div className="cf-win pp-win"><PrepaidPreview s={shown} price={price} money={(n) => money(n, currency)} productName={storeProduct ? storeProduct.title : undefined} /></div>
          <p className={previewAmount(form, price) ? 'cf-say' : 'cf-say is-none'} data-testid="preview-explain">{explainSaving(form, price, currency)}</p>
        </Side>
      )}
    >
      <CodStyle />
      <InlineStyle css={CSS} />
      <TabSwitch on={form.enabled} disabled={saving} onChange={(v) => save({ ...form, enabled: v })}
        name="Show the offer on the COD form">Show on COD form</TabSwitch>
      <Section title="This month">
        <Numbers items={[
          { name: 'Chose to pay online', value: st.offersTaken || 0 },
          { name: 'Prepaid orders', value: st.prepaidOrders || 0 },
          { name: 'Prepaid sales', value: whole(st.prepaidRevenue), good: Number(st.prepaidRevenue) > 0 },
          { name: 'Discount given', value: whole(st.discountGiven) },
          { name: 'Used code but paid COD', value: st.usedWithCod || 0 },
        ]} />
      </Section>

      <Section title="Discount">
        <Radios name="type" label="Discount type" hideLabel value={form.discountType} options={[['percent', 'Percentage'], ['fixed', `Fixed amount (${sym})`]]} onChange={changeType} />
        <div className="lo-g cf-g is-3">
          {pct ? (
            <>
              <Amount label="Discount" name="Discount (%)" suffix="%" min="1" max="90" value={form.value} onChange={(e) => set('value', e.target.value)} />
              <Amount label="Maximum discount" name={`Maximum discount (${sym}, 0 = no limit)`} hint="0 = no limit" sign={sym} min="0" value={form.maxDiscount} onChange={(e) => set('maxDiscount', e.target.value)} />
            </>
          ) : (
            <Amount label="Discount" name={`Discount (${sym})`} sign={sym} min="1" value={form.value} onChange={(e) => set('value', e.target.value)} />
          )}
          <Amount label="Minimum order" name={`Minimum order (${sym}, 0 = every order)`} hint="0 = every order" sign={sym} min="0" value={form.minOrder} onChange={(e) => set('minOrder', e.target.value)} />
        </div>
      </Section>

      <Section title="Show as">
        <Radios name="layout" label="Show as" hideLabel value={form.layout} options={LAYOUTS} onChange={(v) => set('layout', v)} />
      </Section>

      <PrepaidButtonDesign form={form} shown={shown} set={change} />

      <SaveBar error={error} saved={saved} dirty={dirty} saving={saving} onSave={() => save()} onDiscard={discard} />
    </Page>
  );
}

// On a phone the offer stays in view on top while the settings under it change.
const CSS = `
.lo-se>.lo-nu{padding:0}@media (max-width:1619px){.lo-se>.lo-nu{display:grid;grid-template-columns:repeat(auto-fit,minmax(138px,1fr));gap:14px 12px}.lo-nu>div{justify-content:flex-end}}
@media (max-width:899px){.pp-win .ppv{padding:14px}.pp-win .ppv.is-bare{padding:18px 14px 14px}}
@media (max-width:759px){
.lo-b:has(.pp-win){display:flex;flex-direction:column}
.lo-dk.is-auto:has(.pp-win){order:-1;position:sticky;z-index:5;top:0;align-self:stretch;min-height:0;margin:0 0 4px;padding:10px;border-radius:14px}
.lo-dk:has(.pp-win) .cf-try,.lo-dk:has(.pp-win) .cf-say:not(.is-none){display:none}
}
@media (max-width:899px) and (max-height:480px){.lo-dk.is-auto:has(.pp-win){position:relative}}
`;
