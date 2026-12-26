'use client';

/**
 * Phase 141 — COD form design: the seller changes the COD form's words, colours and extra fields, and the
 * COD button's text and colours, with a live preview. Saved by the backend (utils/codFormDesign.js), which
 * the COD form page and the COD button block read. Fetch and render only.
 * Phase 191 — a tab of the Cash on delivery page; the other tabs show their part inside the same FormPreview.
 */
import React, { useEffect, useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { apiGet, apiSend } from '../../../lib/api';
import { useStoreProduct, formatMoney } from '../../../lib/storeProduct';
import { LiveStatus } from '../components/CodButtonSetup';
import { useMoney } from '../components/money';
import { Button, Field, Foot, Loading, Note, Option, Page, Places, Section, Side, Switch } from '../look';
import { CodStyle, Colour, HEX, TITLE } from './CodParts';

// Mirrors backend/utils/codFormDesign.js DEFAULTS / TEXT_MAX / BUTTON_MAX.
export const DEFAULTS = {
  texts: {
    title: 'Cash on Delivery',
    subtitle: 'Pay in cash when your order arrives.',
    buttonText: 'Place order · Pay on delivery',
    thankYouTitle: 'Order placed!',
    thankYouText: 'Thank you! We will call or WhatsApp you soon to confirm. Pay in cash when it arrives.',
  },
  colors: { button: '#18181B', buttonText: '#FFFFFF' },
  fields: {
    email: { show: true, required: false },
    city: { show: true, required: false },
    landmark: { show: false, required: false },
  },
  codButton: { label: 'Order with Cash on Delivery', soldOutLabel: 'Sold out', color: '#111827', textColor: '#FFFFFF' },
};
const TEXTS = [
  ['title', 'Form title', 40],
  ['subtitle', 'Line under the title', 90],
  ['buttonText', 'Place order button', 40],
  ['thankYouTitle', 'Thank-you title', 40],
  ['thankYouText', 'Thank-you message', 200],
];
const FIELDS = [
  ['email', 'Email', ''],
  ['city', 'City', 'Filled in from the pincode when left empty'],
  ['landmark', 'Landmark', ''],
];
const VIEWS = [['form', 'Form'], ['done', 'Thank you'], ['button', 'COD button']];

/** Fills blanks from the defaults (same as the backend), so the preview shows what customers will see. */
export function withDefaults(d) {
  const x = d || {};
  const pick = (v, dflt) => (String(v == null ? '' : v).trim() ? v : dflt);
  const texts = {};
  for (const [k] of TEXTS) texts[k] = pick(x.texts && x.texts[k], DEFAULTS.texts[k]);
  const fields = {};
  for (const [k] of FIELDS) {
    const f = (x.fields && x.fields[k]) || {};
    const show = typeof f.show === 'boolean' ? f.show : DEFAULTS.fields[k].show;
    fields[k] = { show, required: show && f.required === true };
  }
  const c = x.colors || {};
  const b = x.codButton || {};
  return {
    texts,
    fields,
    colors: { button: HEX.test(c.button || '') ? c.button : DEFAULTS.colors.button, buttonText: HEX.test(c.buttonText || '') ? c.buttonText : DEFAULTS.colors.buttonText },
    codButton: {
      label: pick(b.label, DEFAULTS.codButton.label),
      soldOutLabel: pick(b.soldOutLabel, DEFAULTS.codButton.soldOutLabel),
      color: HEX.test(b.color || '') ? b.color : DEFAULTS.codButton.color,
      textColor: HEX.test(b.textColor || '') ? b.textColor : DEFAULTS.codButton.textColor,
    },
  };
}

/** The COD form as customers see it, with the current design. children: a tab's own part instead of the address and button. */
export function FormPreview({ design, product, price, done = false, children }) {
  const fmt = useMoney();
  const d = withDefaults(design);
  const req = (k) => (d.fields[k].required ? <i className="req">*</i> : <i className="opt">(optional)</i>);
  const style = <InlineStyle css={PREVIEW_CSS} />;
  if (done) {
    return (
      <div className="cfd-form" data-testid="cfd-form-preview">
        {style}
        <div className="cfd-done">
          <span className="cfd-tick" aria-hidden="true">✓</span>
          <b>{d.texts.thankYouTitle}</b>
          <p>{d.texts.thankYouText}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="cfd-form" data-testid="cfd-form-preview">
      {style}
      <div className="cfd-head">
        <span className="cfd-ic" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h11v9H3z" /><path d="M14 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></svg>
        </span>
        <span><b>{d.texts.title}</b><small>{d.texts.subtitle}</small></span>
      </div>
      <div className="cfd-sum">
        {product ? <img src={`${product.image}${product.image.indexOf('?') === -1 ? '?' : '&'}width=96`} alt="" /> : <span className="cfd-thumb" />}
        <span><b>{product ? product.title : 'Cotton Kurta'}</b><small>Price: {price || (product && product.price != null ? formatMoney(product.price, product.currency) : fmt(999))}</small></span>
      </div>
      {children || <>
        <p className="cfd-sec">Delivery details</p>
        <label>Full name <i className="req">*</i></label><span className="cfd-in" />
        <label>Phone number <i className="req">*</i></label><span className="cfd-in" />
        {d.fields.email.show ? <><label>Email {req('email')}</label><span className="cfd-in" /></> : null}
        <label>Full address <i className="req">*</i></label><span className="cfd-in cfd-ta" />
        {d.fields.landmark.show ? <><label>Landmark {req('landmark')}</label><span className="cfd-in" /></> : null}
        <div className="cfd-row">
          <div><label>Pincode <i className="req">*</i></label><span className="cfd-in" /></div>
          {d.fields.city.show ? <div><label>City {d.fields.city.required ? <i className="req">*</i> : null}</label><span className="cfd-in" /></div> : null}
        </div>
        <span className="cfd-btn" style={{ background: d.colors.button, color: d.colors.buttonText }}>{d.texts.buttonText}</span>
      </>}
    </div>
  );
}

/** The COD button on a product page. */
export function ButtonPreview({ design, soldOut = false }) {
  const b = withDefaults(design).codButton;
  return (
    <div className="cfd-pdp" data-testid="cfd-button-preview">
      <InlineStyle css={PREVIEW_CSS} />
      <span className="cfd-atc">Add to cart</span>
      <span className="cfd-codbtn" style={{ background: b.color, color: b.textColor, opacity: soldOut ? 0.5 : 1 }}>{soldOut ? b.soldOutLabel : b.label}</span>
    </div>
  );
}

/** onSetupButton opens the steps that put the COD button on the store; seenAt: when it was last seen there. */
export default function CodFormDesign({ shop, frame = {}, onSetupButton = null, seenAt = null }) {
  const product = useStoreProduct(shop);
  const [saved, setSaved] = useState(null); // last saved design
  const [d, setD] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }
  const [view, setView] = useState('form'); // form · done · button · soldout

  useEffect(() => {
    if (!shop) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => apiGet(`/api/cod/${encodeURIComponent(shop)}/design`))
      .then((r) => {
        if (!live) return;
        const x = withDefaults(r && r.design);
        setSaved(x); setD(x);
      })
      .catch(() => { if (live) setLoadError('Could not load your COD form design. Please reload the page.'); });
    return () => { live = false; };
  }, [shop]);

  if (!d) {
    return (
      <Page title={TITLE} {...frame} side={<Side />} note={loadError ? <Note bad>{loadError}</Note> : frame.note}>
        <CodStyle />{loadError ? null : <Loading label="Loading the COD form design" />}
      </Page>
    );
  }

  const dirty = JSON.stringify(d) !== JSON.stringify(saved);
  const setText = (k, v) => setD({ ...d, texts: { ...d.texts, [k]: v } });
  const setColor = (k, v) => setD({ ...d, colors: { ...d.colors, [k]: v } });
  const setBtn = (k, v) => setD({ ...d, codButton: { ...d.codButton, [k]: v } });
  const setField = (k, patch) => {
    const f = { ...d.fields[k], ...patch };
    if (!f.show) f.required = false;
    setD({ ...d, fields: { ...d.fields, [k]: f } });
  };
  const badColor = [d.colors.button, d.colors.buttonText, d.codButton.color, d.codButton.textColor].some((c) => !HEX.test(c));

  function save() {
    setSaving(true); setMsg(null);
    Promise.resolve()
      .then(() => apiSend(`/api/cod/${encodeURIComponent(shop)}/design`, 'PUT', { design: d }))
      .then((r) => {
        const x = withDefaults(r && r.design);
        setSaved(x); setD(x); setSaving(false);
        setMsg({ ok: true, late: !!r && r.synced === false, text: r && r.synced === false
          ? 'Saved. The COD form is updated. The COD button updates when the app can reach your store; try saving again later.'
          : 'Saved on your store.' });
      })
      .catch(() => { setSaving(false); setMsg({ ok: false, text: 'Could not save. Please try again.' }); });
  }

  const text = (k, label, max, on) => ({ id: `cfd-${k}`, type: 'text', maxLength: max, className: 'lo-i', 'aria-label': label, onFocus: () => setView(on) });
  const colour = (label, value, on, onChange) => (
    <Colour label={label} picker={`${label} picker`} value={value} shown={value} bad={!HEX.test(value)} onChange={(v) => { onChange(v); setView(on); }} />
  );
  return (
    <Page
      title={TITLE}
      {...frame}
      note={msg && msg.late ? <Note onClose={() => setMsg(null)}><span role="status">{msg.text}</span></Note> : frame.note}
      side={(
        <Side auto role="complementary" aria-label="Preview">
          <Places label="Preview" value={view === 'soldout' ? 'button' : view} list={VIEWS} onChange={setView} />
          <div className="lo-win cf-win">
            {view === 'button' || view === 'soldout'
              ? <ButtonPreview design={d} soldOut={view === 'soldout'} />
              : <FormPreview design={d} product={product} done={view === 'done'} />}
          </div>
        </Side>
      )}
    >
      <CodStyle />
      <InlineStyle css={CSS} />
      <Section title="Words">
        <div className="lo-g cfd-g">
          {TEXTS.map(([k, label, max]) => (
            <Field key={k} label={label} className={k === 'thankYouText' ? 'lo-f cfd-all' : 'lo-f'}>
              {k === 'thankYouText'
                ? <textarea {...text(k, label, max, 'done')} type={undefined} rows={2} value={d.texts[k]} onChange={(e) => setText(k, e.target.value)} />
                : <input {...text(k, label, max, k.startsWith('thankYou') ? 'done' : 'form')} value={d.texts[k]} onChange={(e) => setText(k, e.target.value)} />}
            </Field>
          ))}
        </div>
      </Section>

      <Section title="Colours">
        <div className="lo-g cfd-g">
          {colour('Button colour', d.colors.button, 'form', (v) => setColor('button', v))}
          {colour('Button text colour', d.colors.buttonText, 'form', (v) => setColor('buttonText', v))}
        </div>
      </Section>

      <Section title="Fields" note="Name, phone, address and pincode are always asked">
        <ul>
          {FIELDS.map(([k, label, hint]) => (
            <li key={k} className="cfd-f">
              <span>{label}{hint ? <small>{hint}</small> : null}</span>
              <Option type="checkbox" checked={d.fields[k].required} disabled={!d.fields[k].show} aria-label={`${label} is a must`}
                onChange={(e) => { setField(k, { required: e.target.checked }); setView('form'); }}>Must fill</Option>
              <Switch on={d.fields[k].show} label={`Show ${label}`} onChange={(v) => { setField(k, { show: v }); setView('form'); }} />
            </li>
          ))}
        </ul>
      </Section>

      <Section title="COD button on product pages" right={onSetupButton ? <LiveStatus seenAt={seenAt} /> : null}>
        <div className="lo-g cfd-g">
          <Field label="Button text"><input {...text('blabel', 'Button text', 40, 'button')} value={d.codButton.label} onChange={(e) => setBtn('label', e.target.value)} /></Field>
          <Field label="Text when sold out"><input {...text('bsold', 'Text when sold out', 30, 'soldout')} value={d.codButton.soldOutLabel} onChange={(e) => setBtn('soldOutLabel', e.target.value)} /></Field>
          {colour('COD button colour', d.codButton.color, 'button', (v) => setBtn('color', v))}
          {colour('COD button text colour', d.codButton.textColor, 'button', (v) => setBtn('textColor', v))}
        </div>
        <div className="cfd-mv">
          <p className="lo-q">This replaces the text and colours set in the theme editor.</p>
          {onSetupButton ? <Button kind="l" small onClick={onSetupButton}>{seenAt ? 'Move the button' : 'Add it to your store'}</Button> : null}
        </div>
      </Section>

      <Foot stick>
        <Button kind="l" disabled={!dirty || saving} onClick={() => { setD(saved); setMsg(null); }}>Discard</Button>
        {msg && !msg.late && !(msg.ok && dirty) ? <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'cf-ok' : 'lo-er'}>{msg.text}</p> : dirty ? <p>Unsaved changes.</p> : null}
        <Button disabled={!dirty || saving || badColor} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
      </Foot>
    </Page>
  );
}

const CSS = `
@media (min-width:760px){.lo-g.cfd-g{grid-template-columns:1fr 1fr}}
.cfd-all{grid-column:1/-1}textarea.lo-i{min-height:64px}
.cfd-f{display:flex;align-items:center;gap:18px;min-height:50px;border-top:1px solid #EFEDE9;font-weight:550;color:#1C1917}.cfd-f:first-child{border-top:0;margin-top:-10px}.cfd-f:last-child{margin-bottom:-8px}
.cfd-f>span{flex:1;min-width:0}.cfd-f small{display:block;font-size:13px;line-height:18px;font-weight:400;color:#6B6560}.cfd-f input:disabled{opacity:.4}
.cfd-mv{display:flex;align-items:center;justify-content:space-between;gap:10px 16px;flex-wrap:wrap;margin-top:16px}
@media (min-width:760px) and (max-width:1099px){.lo-pc{column-gap:8px}}
@media (max-width:759px){textarea.lo-i{min-height:90px}.cfd-f{padding:8px 0}.lo-h:has(>small){display:block}.lo-h>small{display:block;margin:2px 0 0;line-height:18px}}
`;

const PREVIEW_CSS = `
.cfd-form,.cfd-pdp{font-family:Inter,-apple-system,"Segoe UI",sans-serif;font-size:12px;line-height:normal;color:#18181b}
.cfd-form{padding:16px}
.cfd-head{display:flex;gap:10px;align-items:center;margin-bottom:10px}
.cfd-ic{width:34px;height:34px;border-radius:10px;background:#F4F4F5;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.cfd-head b{display:block;font-size:15px;font-weight:700;line-height:1.2;word-break:break-word}.cfd-head small{display:block;color:#71717A;font-size:11.5px;word-break:break-word}
.cfd-sum{display:flex;gap:8px;align-items:center;border:1px solid #E4E4E7;border-radius:10px;padding:8px}
.cfd-sum img,.cfd-thumb{width:36px;height:36px;border-radius:7px;object-fit:cover;flex-shrink:0;background:linear-gradient(135deg,#E9E4DA,#D8D0C2)}
.cfd-sum>span:last-child{min-width:0}.cfd-sum b{display:block;font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cfd-sum small{font-size:11.5px;color:#52525B}
.cfd-form .cfd-sec{font-size:12px;font-weight:700;margin:12px 0 2px}
.cfd-form label{display:block;font-size:11px;font-weight:600;color:#27272A;margin-top:7px}
.cfd-form i{font-style:normal}.cfd-form .req{color:#DC2626}.cfd-form .opt{color:#71717A;font-weight:400}
.cfd-in{display:flex;align-items:center;height:26px;border:1px solid #D4D4D8;border-radius:7px;margin-top:3px;padding:0 9px}
.cfd-in.is-big{height:36px;border-radius:9px;font-size:13px}
.cfd-ta{height:44px}
.cfd-row{display:flex;gap:8px}.cfd-row>div{flex:1;min-width:0}
.cfd-btn{display:flex;align-items:center;justify-content:center;gap:7px;min-height:40px;border-radius:10px;font-weight:700;font-size:13px;margin-top:12px;padding:0 10px;text-align:center;word-break:break-word;background:#18181B;color:#fff}
.cfd-btn.is-line{background:#fff;color:#18181B;border:1px solid #18181B}
.cfd-form .cfd-done{text-align:center;padding:24px 8px}
.cfd-tick{display:inline-flex;width:40px;height:40px;border-radius:50%;background:#DCFCE7;color:#16A34A;align-items:center;justify-content:center;font-size:20px;font-weight:800;margin-bottom:10px}
.cfd-done b{display:block;font-size:16px;margin-bottom:6px;word-break:break-word}.cfd-done p{margin:0;color:#52525B;font-size:12.5px;line-height:1.5;word-break:break-word}
.cfd-pdp{padding:18px;display:flex;flex-direction:column;gap:8px}
.cfd-atc,.cfd-codbtn{display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:8px;font-weight:600;font-size:13px;padding:0 12px;text-align:center;word-break:break-word}
.cfd-atc{box-shadow:inset 0 0 0 1px #303030;color:#303030}
`;
