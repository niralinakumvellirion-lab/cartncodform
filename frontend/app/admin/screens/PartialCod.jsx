'use client';

import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { useStoreProduct } from '../../../lib/storeProduct';
import { LiveStatus } from '../components/CodButtonSetup';
import { money, currencySymbol } from '../components/money';
import InlineStyle from '../../components/InlineStyle';
import { Button, Loading, Note, Page, SaveBar, Section, Seg, Side, TabSwitch } from '../look';
import { FormPreview } from './CodFormDesign';
import { Amount, CodStyle, Off, PlanNote, TITLE, Try, useFormDesign } from './CodParts';

const SAMPLE_TOTAL = 1000;

/** Same rule as backend/utils/partialCod.computeAdvance (whole amount; 0 = no part payment for this order). */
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

const FIELDS = ['enabled', 'advanceType', 'value', 'maxAdvance', 'mustAbove'];
const NUMERIC = ['value', 'maxAdvance', 'mustAbove'];
export function hasChanges(form, saved) {
  if (!form || !saved) return false;
  return FIELDS.some((k) => (NUMERIC.includes(k) ? Number(form[k]) !== Number(saved[k]) : form[k] !== saved[k]));
}

/** The payment choice exactly as shoppers see it, in the COD form. */
function Preview({ s, total, currency, shop }) {
  const product = useStoreProduct(shop);
  const design = useFormDesign(shop);
  const fmt = (n) => money(n, currency);
  const adv = previewAdvance(s, total);
  const must = previewMust(s, total);
  if (!s.enabled) return <div className="lo-win cf-win"><FormPreview design={design} product={product} /></div>;
  return (
    <div className="lo-win cf-win" aria-label="Preview of the COD form">
      <FormPreview design={design} product={product} price={fmt(total)}>
        {adv ? (
          <>
            <div className="cfd-sec">How do you want to pay?</div>
            <div className="pc-o on" data-testid="preview-partial">
              <i /><span><strong>Pay {fmt(adv)} now</strong><small>and {fmt(Math.round((total - adv) * 100) / 100)} in cash on delivery.</small></span>
            </div>
            {must ? (
              <p className="pc-m">A small advance is needed on this order. Pay the rest in cash when it arrives.</p>
            ) : (
              <div className="pc-o"><i /><span><strong>Pay all on delivery</strong><small>{fmt(total)} in cash when it arrives.</small></span></div>
            )}
            <div className="cfd-btn">Pay {fmt(adv)} &amp; place order</div>
          </>
        ) : null}
      </FormPreview>
    </div>
  );
}

/** Partial COD settings (phase 111). Phase AR9: the advance is paid at the store's Shopify checkout. */
export default function PartialCod({ shop, frame = {}, onSaved = null, onSetupButton = null }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sample, setSample] = useState(String(SAMPLE_TOTAL));

  function apply(d) {
    setData(d);
    setForm({ ...d.settings });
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

  async function save(next = form) {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const body = {
        enabled: !!next.enabled,
        advanceType: next.advanceType,
        value: Number(next.value),
        maxAdvance: Number(next.maxAdvance) || 0,
        mustAbove: Number(next.mustAbove) || 0,
      };
      const d = await apiSend(`/api/partial-cod/${encodeURIComponent(shop)}`, 'PUT', body);
      apply(d);
      setSaved(true);
      if (onSaved) onSaved(d);
    } catch (err) {
      setError(err.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    setForm({ ...data.settings });
    setError('');
    setSaved(false);
  }

  if (!data || !form) {
    return (
      <Page title={TITLE} {...frame} side={<Side />}>
        <CodStyle />{error ? <Note bad>{error}</Note> : <Loading label="Loading Partial COD" />}
      </Page>
    );
  }

  const off = (
    <Off title="A small advance online, the rest in cash">Customers who paid something rarely refuse the parcel. They pay the advance at your Shopify checkout.</Off>
  );
  if (!data.allowed) {
    return (
      <Page title={TITLE} {...frame} side={<Side><Preview s={{ ...form, enabled: true }} total={SAMPLE_TOTAL} currency={data.currency} shop={shop} /></Side>}>
        <CodStyle /><InlineStyle css={CSS} /><PlanNote name="Partial COD" data={data} />{off}
      </Page>
    );
  }
  const live = !!data.settings.enabled;
  const pct = form.advanceType === 'percent';
  const total = Number(sample) > 0 ? Math.round(Number(sample) * 100) / 100 : SAMPLE_TOTAL;
  const dirty = hasChanges(form, data.settings);
  const sign = currencySymbol(data.currency);
  const none = form.enabled && !previewAdvance(form, total);

  return (
    <Page
      title={TITLE}
      {...frame}
      side={(
        <Side>
          {form.enabled ? <Try label="Order total" name="Sample order total" sign={sign} value={sample} onChange={setSample} /> : null}
          <Preview s={form} total={total} currency={data.currency} shop={shop} />
          {none ? <p className="cf-say">No part payment on a {money(total, data.currency)} order: the advance would be under {money(1, data.currency)} or the whole order.</p> : null}
        </Side>
      )}
    >
      <CodStyle />
      <InlineStyle css={CSS} />
      <TabSwitch on={form.enabled} disabled={saving} onChange={(v) => save({ ...form, enabled: v })}
        name="Ask for a small advance on COD orders">Ask for an advance</TabSwitch>
      {/* Phase 111c: the details show only while the switch is on. */}
      {form.enabled ? (
        <Section title="How much" right={(
          <Seg label="Advance type" value={form.advanceType} onChange={changeType} list={[['fixed', `Fixed ${sign}`], ['percent', 'Percent %']]} />
        )}>
          <div className={`lo-g cf-g${pct ? ' is-3' : ''}`}>
            {pct ? (
              <>
                <Amount label="Part of the order" name="Advance (%)" suffix="%" min="1" max="90" value={form.value} onChange={(e) => set('value', e.target.value)} />
                <Amount label="Top limit" name={`Top limit (${sign}, 0 = no limit)`} hint="0 = no limit" sign={sign} min="0" value={form.maxAdvance} onChange={(e) => set('maxAdvance', e.target.value)} />
              </>
            ) : (
              <Amount label="Advance" name={`Advance (${sign})`} sign={sign} min="1" value={form.value} onChange={(e) => set('value', e.target.value)} />
            )}
            <Amount label="Must pay above" name={`Must pay advance above (${sign}, 0 = never)`} hint="0 = never" sign={sign} min="0" value={form.mustAbove} onChange={(e) => set('mustAbove', e.target.value)} />
          </div>
          <p className="cf-p">Up to that amount, customers can also choose to pay all on delivery.</p>
        </Section>
      ) : off}

      {form.enabled ? (
        <Section title="On each order">
          <p className="cf-p">The customer pays the advance at your Shopify checkout. The order then shows in Shopify as Partially paid, and its balance is the cash to collect.</p>
        </Section>
      ) : null}

      {/* Phase 112: is the COD form (with Partial COD inside) live on the store? */}
      <Section title="On your store" right={<LiveStatus seenAt={data.codFormSeenAt} />}>
        <div className="pc-li">
          <p className="cf-p">
            {!data.codFormSeenAt
              ? 'Add the COD button to your product page first. Partial COD shows inside that form.'
              : live
                ? 'Completed: shoppers see Partial COD in your COD form.'
                : 'The COD button is live. Turn Partial COD on to show it in the form.'}
          </p>
          {!data.codFormSeenAt && onSetupButton ? <Button kind="l" small onClick={onSetupButton}>Set up the COD button</Button> : null}
        </div>
      </Section>

      <SaveBar error={error} saved={saved} dirty={dirty} saving={saving} onSave={() => save()} onDiscard={discard} />
    </Page>
  );
}

const CSS = `
.pc-li{display:flex;align-items:center;justify-content:space-between;gap:10px 16px;flex-wrap:wrap}.pc-li p{flex:1 1 240px}
.pc-o{display:flex;gap:10px;align-items:flex-start;margin-top:8px;padding:10px;border:1px solid #D4D4D8;border-radius:10px;font-size:13px}.pc-o.on{border-color:#18181B;box-shadow:0 0 0 1px #18181B}
.pc-o i{flex:none;width:16px;height:16px;margin-top:1px;border-radius:50%;border:1.5px solid #A1A1AA}.pc-o.on i{border:5px solid #18181B}
.pc-o strong,.pc-o small{display:block}.pc-o small,.pc-m{margin-top:4px;font-size:12px;line-height:1.45;color:#52525B}.pc-m{margin-top:8px}
`;
