'use client';

import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { useStoreProduct } from '../../../lib/storeProduct';
import InlineStyle from '../../components/InlineStyle';
import { Button, Loading, Note, Option, Page, SaveBar, Section, Side, TabSwitch } from '../look';
import { FormPreview } from './CodFormDesign';
import { CodStyle, Off, TITLE, useFormDesign } from './CodParts';

/**
 * Phase 117 — Fake order check (COD). The seller marks "Parcel refused" / "Fake order" on a COD order;
 * a later order from the same phone or address is flagged, and the seller picks what happens to it.
 * Renders only; rules live in backend/utils/fakeOrderCheck.js. Phase 191: a tab of the Cash on delivery page.
 */

export const ACTIONS = [
  ['warn', 'Only warn me', 'The order is placed. You see a red “Refused before” label on it, so call first.'],
  ['online', 'Ask them to pay online', 'Cash on delivery is turned off for them. The form shows a Pay online button.'],
  ['block', 'Block cash on delivery', 'They can’t place a COD order. They can still buy with your normal checkout.'],
];

export function actionLabel(action) {
  const a = ACTIONS.find(([k]) => k === action);
  return a ? a[1] : ACTIONS[0][1];
}

function fmtDate(d) {
  if (!d) return '';
  try { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); } catch (_) { return ''; }
}

/** What that shopper sees on the COD form (the words are the form's own, backend/routes/proxy.js), or what the seller sees. */
function Preview({ form, shop }) {
  const product = useStoreProduct(shop);
  const design = useFormDesign(shop);
  const refused = form.enabled && form.action !== 'warn';
  return (
    <>
      {form.enabled ? <p className="cf-say">{refused ? 'What that customer sees after Place order' : 'What you see on that order'}</p> : null}
      <div className="lo-win cf-win">
        {form.enabled && !refused ? (
          <div className="fo-od">
            <span><b>{product ? product.title : 'Cotton Kurta'} × 1</b><i className="lo-ch is-wait">Needs your call</i></span>
            <p>⚠ This phone refused or faked an order before · call first</p>
          </div>
        ) : (
          <FormPreview design={design} product={product}>
            {refused ? (
              <div className="fo-no">
                <p>Cash on delivery is not available for this order. Please pay online.</p>
                <span className="cfd-btn">Pay online</span>
              </div>
            ) : null}
          </FormPreview>
        )}
      </div>
    </>
  );
}

export default function FakeOrderCheck({ shop, frame = {}, onSaved = null }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState('');

  const url = `/api/fake-order-check/${encodeURIComponent(shop || '')}`;
  function apply(d) {
    setData(d);
    setForm({ ...d.settings });
  }

  useEffect(() => {
    if (!shop) return;
    apiGet(url).then(apply).catch((err) => setError(err.message || 'Could not load the fake order check.'));
  }, [shop]); // eslint-disable-line react-hooks/exhaustive-deps

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  async function save(next = form) {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const d = await apiSend(url, 'PUT', { enabled: !!next.enabled, action: next.action });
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

  async function unblock(key) {
    setBusy(key);
    setError('');
    try {
      const d = await apiSend(`${url}/unblock`, 'POST', { key });
      setData((old) => ({ ...old, flagged: d.flagged }));
    } catch (err) {
      setError(err.message || 'Could not unblock. Please try again.');
    } finally {
      setBusy('');
    }
  }

  if (!data || !form) {
    return (
      <Page title={TITLE} {...frame} side={<Side />}>
        <CodStyle />{error ? <Note bad>{error}</Note> : <Loading label="Loading the fake order check" />}
      </Page>
    );
  }

  const dirty = !!form.enabled !== !!data.settings.enabled || form.action !== data.settings.action;

  return (
    <Page
      title={TITLE}
      {...frame}
      side={<Side><Preview form={form} shop={shop} /></Side>}
    >
      <CodStyle />
      <InlineStyle css={CSS} />
      <TabSwitch on={form.enabled} disabled={saving} onChange={(v) => save({ ...form, enabled: v })}
        name="Check new COD orders for refused or fake orders before">Check new COD orders</TabSwitch>
      {form.enabled ? (
        <Section title="When a risky phone or address orders again">
          <div role="radiogroup" aria-label="When a risky phone or address orders again" className="cf-ops is-col">
            {ACTIONS.map(([key, label, help]) => (
              <Option key={key} box name="fake-action" checked={form.action === key} onChange={() => set('action', key)} hint={help}>{label}</Option>
            ))}
          </div>
        </Section>
      ) : (
        <Off title="Know who refused a parcel before">When the same phone number or address orders again, you get a warning, or the customer has to pay online.</Off>
      )}

      <Section title="Flagged phones">
        {data.flagged.length ? (
          <ul className="fo-l">
            {data.flagged.map((f) => (
              <li key={f.key} className="lo-rw">
                <span className="lo-nm">{f.name}<small>{[
                  f.phone, f.city,
                  f.refused ? `Refused ${f.refused}×` : '',
                  f.fake ? `Fake ${f.fake}×` : '',
                  fmtDate(f.lastAt),
                ].filter(Boolean).join(' · ')}</small></span>
                <Button kind="l" small disabled={busy === f.key} onClick={() => unblock(f.key)} aria-label={`Unblock ${f.name}`}>
                  {busy === f.key ? 'Unblocking…' : 'Unblock'}
                </Button>
              </li>
            ))}
          </ul>
        ) : <p className="cf-p">No one yet. Tap Parcel refused or Fake order on a COD order to add them here.</p>}
      </Section>

      <SaveBar error={error} saved={saved} dirty={dirty} saving={saving} onSave={() => save()} onDiscard={discard} />
    </Page>
  );
}

const CSS = `
.fo-l{margin:-8px 0 -12px}.fo-l .lo-rw{padding:0}.fo-l li+li{border-top:1px solid #EFEDE9}
.fo-od{display:grid;gap:10px;padding:18px}.fo-od>span{display:flex;align-items:center;justify-content:space-between;gap:12px}.fo-od b{min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fo-od i{font-style:normal}.fo-od p{color:#B42318;font-weight:550;font-size:13px;line-height:18px}
.fo-no{margin-top:12px;padding:12px;border-radius:10px;background:#FEF2F2}.fo-no p{color:#B91C1C;font-size:12.5px;line-height:1.45}
`;
