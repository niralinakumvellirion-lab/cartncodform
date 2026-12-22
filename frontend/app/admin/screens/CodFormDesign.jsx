'use client';

/**
 * Phase 141 — COD form design: the seller changes the COD form's words, colours and extra fields, and the
 * COD button's text and colours, with a live preview. Saved by the backend (utils/codFormDesign.js), which
 * the COD form page and the COD button block read. Fetch and render only.
 */
import React, { useEffect, useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { apiGet, apiSend } from '../../../lib/api';
import { useStoreProduct, formatMoney } from '../../../lib/storeProduct';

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
  ['email', 'Email', 'For order updates by email.'],
  ['city', 'City', 'Filled in from the pincode when left empty.'],
  ['landmark', 'Landmark', 'Added to the address on the order.'],
];
const HEX = /^#[0-9a-fA-F]{6}$/;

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

function ColorRow({ label, value, onChange }) {
  return (
    <div className="cfd-color">
      <span className="cfd-lbl">{label}</span>
      <span className="cfd-colorin">
        <input type="color" aria-label={`${label} picker`} value={HEX.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())} />
        <input type="text" aria-label={label} value={value} maxLength={7} onChange={(e) => onChange(e.target.value)} />
      </span>
    </div>
  );
}

function Toggle({ on, label, onChange, disabled = false }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
      className={`cfd-switch${on ? ' is-on' : ''}`} onClick={() => onChange(!on)}><span /></button>
  );
}

/** The COD form as customers see it, with the current design. */
export function FormPreview({ design, product, done = false }) {
  const d = withDefaults(design);
  const req = (k) => (d.fields[k].required ? <i className="req">*</i> : <i className="opt">(optional)</i>);
  if (done) {
    return (
      <div className="cfd-form" data-testid="cfd-form-preview">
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
      <div className="cfd-head">
        <span className="cfd-ic" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h11v9H3z" /><path d="M14 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></svg>
        </span>
        <span><b>{d.texts.title}</b><small>{d.texts.subtitle}</small></span>
      </div>
      <div className="cfd-sum">
        {product ? <img src={`${product.image}${product.image.indexOf('?') === -1 ? '?' : '&'}width=96`} alt="" /> : <span className="cfd-thumb" />}
        <span><b>{product ? product.title : 'Cotton Kurta'}</b><small>Price: {product && product.price != null ? formatMoney(product.price, product.currency) : '₹999'}</small></span>
      </div>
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
    </div>
  );
}

/** The COD button on a product page. */
export function ButtonPreview({ design, soldOut = false }) {
  const b = withDefaults(design).codButton;
  return (
    <div className="cfd-pdp" data-testid="cfd-button-preview">
      <span className="cfd-atc">Add to cart</span>
      <span className="cfd-codbtn" style={{ background: b.color, color: b.textColor, opacity: soldOut ? 0.5 : 1 }}>{soldOut ? b.soldOutLabel : b.label}</span>
    </div>
  );
}

export default function CodFormDesign({ shop, onBack = null }) {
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

  if (loadError) return <div className="ccf-cfd"><InlineStyle css={CSS} /><p role="alert" className="cfd-err">{loadError}</p></div>;
  if (!d) return <div className="ccf-cfd"><InlineStyle css={CSS} /><p className="cfd-muted">Loading…</p></div>;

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
        setMsg({ ok: true, text: r && r.synced === false
          ? 'Saved. The COD form is updated. The COD button updates when the app can reach your store; try saving again later.'
          : 'Saved. Your COD form and COD button are updated on your store.' });
      })
      .catch(() => { setSaving(false); setMsg({ ok: false, text: 'Could not save. Please try again.' }); });
  }

  return (
    <div className="ccf-cfd">
      <InlineStyle css={CSS} />
      {onBack ? <button type="button" className="cfd-back" onClick={onBack}>← Cash on delivery</button> : null}
      <div className="cfd-top">
        <div>
          <h1>COD form design</h1>
          <p className="cfd-muted">Change the words, colours and fields of your COD form, and the COD button on your product pages.</p>
        </div>
        <div className="cfd-actions">
          <button type="button" className="cfd-2" disabled={!dirty || saving} onClick={() => { setD(saved); setMsg(null); }}>Discard</button>
          <button type="button" className="cfd-1" disabled={!dirty || saving || badColor} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
      {msg ? <p role={msg.ok ? 'status' : 'alert'} className={msg.ok ? 'cfd-ok' : 'cfd-err'}>{msg.text}</p> : null}

      <div className="cfd-cols">
        <div className="cfd-main">
          <section className="cfd-card" aria-label="Form words">
            <h2>Form words</h2>
            {TEXTS.map(([k, label, max]) => (
              <div key={k} className="cfd-fieldrow">
                <label htmlFor={`cfd-${k}`} className="cfd-lbl">{label}</label>
                {k === 'thankYouText'
                  ? <textarea id={`cfd-${k}`} rows={2} maxLength={max} value={d.texts[k]} onChange={(e) => setText(k, e.target.value)} onFocus={() => setView('done')} />
                  : <input id={`cfd-${k}`} type="text" maxLength={max} value={d.texts[k]} onChange={(e) => setText(k, e.target.value)} onFocus={() => setView(k.startsWith('thankYou') ? 'done' : 'form')} />}
              </div>
            ))}
          </section>

          <section className="cfd-card" aria-label="Form colours">
            <h2>Form colours</h2>
            <ColorRow label="Button colour" value={d.colors.button} onChange={(v) => { setColor('button', v); setView('form'); }} />
            <ColorRow label="Button text colour" value={d.colors.buttonText} onChange={(v) => { setColor('buttonText', v); setView('form'); }} />
          </section>

          <section className="cfd-card" aria-label="Form fields">
            <h2>Form fields</h2>
            <p className="cfd-muted">Name, phone, address and pincode are always asked.</p>
            {FIELDS.map(([k, label, hint]) => (
              <div key={k} className="cfd-frow">
                <span className="cfd-fcopy"><b>{label}</b><small>{hint}</small></span>
                <label className="cfd-must">
                  <input type="checkbox" checked={d.fields[k].required} disabled={!d.fields[k].show}
                    onChange={(e) => { setField(k, { required: e.target.checked }); setView('form'); }} aria-label={`${label} is a must`} />
                  Must fill
                </label>
                <Toggle on={d.fields[k].show} label={`Show ${label}`} onChange={(v) => { setField(k, { show: v }); setView('form'); }} />
              </div>
            ))}
          </section>

          <section className="cfd-card" aria-label="COD button">
            <h2>COD button on product pages</h2>
            <div className="cfd-fieldrow">
              <label htmlFor="cfd-blabel" className="cfd-lbl">Button text</label>
              <input id="cfd-blabel" type="text" maxLength={40} value={d.codButton.label} onChange={(e) => setBtn('label', e.target.value)} onFocus={() => setView('button')} />
            </div>
            <div className="cfd-fieldrow">
              <label htmlFor="cfd-bsold" className="cfd-lbl">Text when sold out</label>
              <input id="cfd-bsold" type="text" maxLength={30} value={d.codButton.soldOutLabel} onChange={(e) => setBtn('soldOutLabel', e.target.value)} onFocus={() => setView('soldout')} />
            </div>
            <ColorRow label="COD button colour" value={d.codButton.color} onChange={(v) => { setBtn('color', v); setView('button'); }} />
            <ColorRow label="COD button text colour" value={d.codButton.textColor} onChange={(v) => { setBtn('textColor', v); setView('button'); }} />
            <p className="cfd-muted">This replaces the text and colours set in the theme editor. To move the button, use the theme editor.</p>
          </section>
        </div>

        <aside className="cfd-side" aria-label="Preview">
          <div className="cfd-tabs" role="tablist">
            {[['form', 'Form'], ['done', 'Thank you'], ['button', 'COD button']].map(([v, l]) => (
              <button key={v} type="button" role="tab" aria-selected={view === v || (v === 'button' && view === 'soldout')} onClick={() => setView(v)}>{l}</button>
            ))}
          </div>
          {view === 'button' || view === 'soldout'
            ? <ButtonPreview design={d} soldOut={view === 'soldout'} />
            : <FormPreview design={d} product={product} done={view === 'done'} />}
          <p className="cfd-muted cfd-note">Preview · updates as you type, before you save</p>
        </aside>
      </div>
    </div>
  );
}

export const CSS = `
.ccf-cfd{max-width:1100px;margin:0 auto;padding:16px 20px 40px;font-family:Inter,-apple-system,"Segoe UI",sans-serif;color:#303030}
.ccf-cfd h1{font-size:20px;font-weight:650;margin:0 0 4px}
.ccf-cfd h2{font-size:14px;font-weight:650;margin:0 0 10px}
.cfd-back{border:0;background:none;padding:0;margin:0 0 12px;font:inherit;font-size:13px;color:#005BD3;cursor:pointer}
.cfd-top{display:flex;justify-content:space-between;gap:16px;align-items:flex-start;margin-bottom:12px}
.cfd-actions{display:flex;gap:8px;flex-shrink:0}
.cfd-1,.cfd-2{height:32px;padding:0 14px;border-radius:8px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;border:0}
.cfd-1{background:#303030;color:#fff}.cfd-2{background:#fff;color:#303030;box-shadow:inset 0 0 0 1px #CCCCCC}
.cfd-1:disabled,.cfd-2:disabled{opacity:.45;cursor:default}
.cfd-muted{color:#616161;font-size:13px;margin:0}
.cfd-ok{background:#CDFEE1;color:#0C5132;border-radius:8px;padding:8px 12px;font-size:13px;margin:0 0 12px}
.cfd-err{background:#FEE9E8;color:#8E1F0B;border-radius:8px;padding:8px 12px;font-size:13px;margin:0 0 12px}
.cfd-cols{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:16px;align-items:start}
.cfd-main{display:flex;flex-direction:column;gap:12px}
.cfd-card{background:#fff;border-radius:12px;padding:16px;box-shadow:0 0 0 1px rgba(0,0,0,.06),0 1px 2px rgba(0,0,0,.06)}
.cfd-fieldrow{margin-bottom:10px}
.cfd-lbl{display:block;font-size:13px;font-weight:550;margin-bottom:4px}
.cfd-card input[type=text],.cfd-card textarea{width:100%;box-sizing:border-box;font:inherit;font-size:13px;padding:7px 10px;border-radius:8px;border:1px solid #8A8A8A;background:#fff}
.cfd-card input[type=text]:focus,.cfd-card textarea:focus{outline:2px solid #005BD3;outline-offset:-1px}
.cfd-color{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}
.cfd-color .cfd-lbl{margin:0}
.cfd-colorin{display:flex;gap:6px;align-items:center}
.cfd-colorin input[type=color]{width:32px;height:32px;padding:0;border:1px solid #CCCCCC;border-radius:8px;background:none;cursor:pointer}
.cfd-colorin input[type=text]{width:96px!important}
.cfd-frow{display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid #EBEBEB}
.cfd-frow:first-of-type{border-top:0}
.cfd-fcopy{flex:1;min-width:0}.cfd-fcopy b{display:block;font-size:13px;font-weight:600}.cfd-fcopy small{font-size:12px;color:#616161}
.cfd-must{display:flex;align-items:center;gap:6px;font-size:12px;color:#303030}
.cfd-switch{flex-shrink:0;width:36px;height:22px;border-radius:11px;border:0;padding:0;background:#B5B5B5;position:relative;cursor:pointer}
.cfd-switch span{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .15s}
.cfd-switch.is-on{background:#29845A}.cfd-switch.is-on span{transform:translateX(14px)}
.cfd-switch:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.cfd-side{position:sticky;top:12px;background:#F1F1F1;border-radius:12px;padding:12px}
.cfd-tabs{display:flex;gap:2px;background:#E3E3E3;border-radius:8px;padding:2px;margin-bottom:10px}
.cfd-tabs button{flex:1;border:0;background:none;font:inherit;font-size:12px;padding:5px 0;border-radius:6px;cursor:pointer;color:#4A4A4A}
.cfd-tabs button[aria-selected=true]{background:#fff;color:#303030;font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.12)}
.cfd-note{font-size:11.5px;text-align:center;margin-top:8px}
.cfd-form{background:#fff;border-radius:14px;padding:16px;box-shadow:0 2px 12px rgba(0,0,0,.08);font-size:12px;color:#18181b}
.cfd-head{display:flex;gap:10px;align-items:center;margin-bottom:10px}
.cfd-ic{width:34px;height:34px;border-radius:10px;background:#F4F4F5;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.cfd-head b{display:block;font-size:15px;font-weight:700;line-height:1.2;word-break:break-word}.cfd-head small{display:block;color:#71717A;font-size:11.5px;word-break:break-word}
.cfd-sum{display:flex;gap:8px;align-items:center;border:1px solid #E4E4E7;border-radius:10px;padding:8px}
.cfd-sum img,.cfd-thumb{width:36px;height:36px;border-radius:7px;object-fit:cover;flex-shrink:0;background:linear-gradient(135deg,#E9E4DA,#D8D0C2)}
.cfd-sum b{display:block;font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:230px}.cfd-sum small{color:#52525B}
.cfd-sec{font-size:12px;font-weight:700;margin:10px 0 2px}
.cfd-form label{display:block;font-size:11px;font-weight:600;color:#27272A;margin-top:7px}
.cfd-form i{font-style:normal}.cfd-form .req{color:#DC2626}.cfd-form .opt{color:#71717A;font-weight:400}
.cfd-in{display:block;height:26px;border:1px solid #D4D4D8;border-radius:7px;margin-top:3px}
.cfd-ta{height:44px}
.cfd-row{display:flex;gap:8px}.cfd-row>div{flex:1;min-width:0}
.cfd-btn{display:flex;align-items:center;justify-content:center;min-height:40px;border-radius:10px;font-weight:700;font-size:13px;margin-top:12px;padding:0 10px;text-align:center;word-break:break-word}
.cfd-done{text-align:center;padding:24px 8px}
.cfd-tick{display:inline-flex;width:40px;height:40px;border-radius:50%;background:#DCFCE7;color:#16A34A;align-items:center;justify-content:center;font-size:20px;font-weight:800;margin-bottom:10px}
.cfd-done b{display:block;font-size:16px;margin-bottom:6px;word-break:break-word}.cfd-done p{margin:0;color:#52525B;font-size:12.5px;line-height:1.5;word-break:break-word}
.cfd-pdp{background:#fff;border-radius:14px;padding:16px;box-shadow:0 2px 12px rgba(0,0,0,.08);display:flex;flex-direction:column;gap:8px}
.cfd-atc,.cfd-codbtn{display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:8px;font-weight:600;font-size:13px;padding:0 12px;text-align:center;word-break:break-word}
.cfd-atc{box-shadow:inset 0 0 0 1px #303030;color:#303030}
@media (max-width:900px){.cfd-cols{grid-template-columns:1fr}.cfd-side{position:static}}
`;
