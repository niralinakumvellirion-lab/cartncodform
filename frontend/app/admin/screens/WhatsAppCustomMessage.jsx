'use client';

// Phase W8: "Customise" for an automatic WhatsApp message, opened inline under its row in Messages > WhatsApp.
// The seller edits the words (with {Field} names the backend fills per customer) and picks an image header: none,
// the product's own photo, or their offer image. Submitting sends it to Meta for review; the current message keeps
// sending until Meta approves (routes/whatsappCloud.js, services/whatsappCustom.js decide everything). The phone on
// the page's dark side shows the words while they are typed (onDraft).
import { useEffect, useRef, useState } from 'react';
import { apiSend } from '../../../lib/api';
import { Button, Option } from '../look';

const IMAGE_OPTIONS = [
  { value: 'none', label: 'No image' },
  { value: 'product', label: 'Product photo' },
  { value: 'offer', label: 'Your offer image' },
];
const OFFER_TYPES = ['image/jpeg', 'image/png'];
const OFFER_MAX_BYTES = 5 * 1024 * 1024;

export const CUSTOM_CSS = `
.wa-edit{display:grid;gap:14px;padding:2px 0 6px}.wa-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.wa-chips button{height:28px;padding:0 11px;border-radius:99px;font-size:13px;color:#292524;box-shadow:inset 0 0 0 1px #D6D3CE}.wa-chips button:hover{background:#F4F3F0}
.wa-img{display:flex;flex-wrap:wrap;gap:10px 22px;min-width:0;margin:0;padding:0;border:0}.wa-img legend{position:absolute;left:-9999px}
.wa-offer{display:flex;align-items:center;gap:12px}.wa-thumb{width:44px;height:44px;border-radius:10px;object-fit:cover}
.wa-actions{display:flex;justify-content:space-between;gap:8px}
`;

/** The message with each {Field} replaced by its example, for the preview. Unknown names stay as written. */
export function previewText(text, examples) {
  const byName = {};
  for (const [label, value] of Object.entries(examples || {})) byName[label.toLowerCase()] = value;
  return String(text || '').replace(/\{([^{}\n]{1,40})\}/g, (all, name) => {
    const v = byName[name.trim().toLowerCase()];
    return v == null ? all : v;
  });
}

/** What happened to the seller's newest version (not the one sending), or null. { text, tone }. */
export function customStatusText(custom) {
  const latest = custom && custom.latest;
  if (!latest) return null;
  const reason = latest.reason ? ` ${String(latest.reason).replace(/\.?$/, '.')}` : '';
  const keeps = custom.sending ? ' Your current message keeps sending.' : ' The ready-made message keeps sending.';
  switch (latest.status) {
    case 'PENDING':
    case 'IN_APPEAL':
    case 'NOT_CREATED':
      if (latest.status === 'NOT_CREATED' && latest.reason) return { text: `Your new message is not in your WhatsApp account.${reason}${keeps}`, tone: 'wa-err' };
      return { text: `Your new message is with Meta for review.${keeps}`, tone: 'wa-p' };
    case 'REJECTED':
      return { text: `Meta rejected your new message.${reason}${keeps}`, tone: 'wa-err' };
    case 'CREATE_FAILED':
      return { text: `Your new message did not reach Meta.${reason}${keeps}`, tone: 'wa-err' };
    default:
      return { text: `Meta status of your new message: ${String(latest.status).toLowerCase().replace(/_/g, ' ')}.${keeps}`, tone: 'wa-p' };
  }
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the image.'));
    reader.readAsDataURL(file);
  });
}

/**
 * The editor. `custom`: this message's entry of the backend's `custom` ({ fields, examples, readyMade,
 * readyMadeHeader, buttons, sending, latest }). Starts from the newest version, else the one sending, else the ready-made words. `onSaved(custom)`
 * gets the backend's new `custom` for every message; `onClose` closes the editor; `onDraft` gets { text, header,
 * offerImageUrl } as they change.
 */
export function CustomMessageEditor({ shop, setting, custom, onDraft, onSaved, onClose }) {
  const start = custom.latest || custom.sending || null;
  const [text, setText] = useState(start ? start.text : custom.readyMade || '');
  const [header, setHeader] = useState(start ? start.header : custom.readyMadeHeader || 'none');
  const [offer, setOffer] = useState((start && start.offerImageUrl) || null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const areaRef = useRef(null);
  const fileRef = useRef(null);
  const base = `/api/whatsapp-cloud/${encodeURIComponent(shop)}`;
  useEffect(() => { if (onDraft) onDraft({ text, header, offerImageUrl: offer }); }, [text, header, offer, onDraft]);

  function insert(label) {
    const token = `{${label}}`;
    const el = areaRef.current;
    const from = el && typeof el.selectionStart === 'number' ? el.selectionStart : text.length;
    const to = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : text.length;
    setText(text.slice(0, from) + token + text.slice(to));
    const at = from + token.length;
    setTimeout(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(at, at);
    }, 0);
  }

  async function pickImage(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!OFFER_TYPES.includes(file.type)) return setErr('Use a JPG or PNG image.');
    if (file.size > OFFER_MAX_BYTES) return setErr('Use an image under 5 MB.');
    setBusy('image');
    setErr('');
    try {
      const res = await apiSend(`${base}/offer-image`, 'POST', { dataUrl: await readAsDataUrl(file) });
      setOffer(res.url);
    } catch (e2) {
      setErr(e2.message || 'Could not add the image. Try again.');
    } finally {
      setBusy('');
    }
    return undefined;
  }

  async function submit(e) {
    e.preventDefault();
    if (header === 'offer' && !offer) return setErr('Add your offer image first.');
    setBusy('save');
    setErr('');
    try {
      const res = await apiSend(`${base}/messages/${setting}/custom`, 'PUT', {
        text,
        header,
        offerImageUrl: header === 'offer' ? offer : null,
      });
      onSaved(res.custom);
      onClose();
    } catch (e2) {
      setErr(e2.message || 'Could not save. Try again.');
      setBusy('');
    }
    return undefined;
  }

  const id = `wa-text-${setting}`;
  return (
    <form className="wa-edit" onSubmit={submit} data-testid={`wa-edit-${setting}`}>
      <div>
        <label htmlFor={id} className="wa-sr">Message</label>
        <textarea id={id} ref={areaRef} className="lo-i" rows={7} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />
        <div className="wa-chips">
          {(custom.fields || []).map((label) => <button type="button" key={label} aria-label={`Insert ${label}`} onClick={() => insert(label)}>+ {label}</button>)}
        </div>
      </div>
      <fieldset className="wa-img">
        <legend>Image</legend>
        {IMAGE_OPTIONS.map((o) => <Option key={o.value} name={`wa-img-${setting}`} value={o.value} checked={header === o.value} onChange={() => setHeader(o.value)}>{o.label}</Option>)}
      </fieldset>
      {header === 'offer' ? (
        <div className="wa-offer">
          {offer ? <img className="wa-thumb" src={offer} alt="Your offer image" /> : null}
          <Button kind="l" small onClick={() => fileRef.current && fileRef.current.click()} disabled={busy !== ''}>{offer ? 'Change image' : 'Choose image'}</Button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png" style={{ display: 'none' }} onChange={pickImage} data-testid={`wa-offer-file-${setting}`} />
        </div>
      ) : null}
      {err ? <p className="wa-err" role="alert">{err}</p> : null}
      <div className="wa-actions">
        <Button kind="l" onClick={onClose} disabled={busy === 'save'}>Cancel</Button>
        <Button type="submit" disabled={!text.trim() || busy !== ''}>Submit for review</Button>
      </div>
    </form>
  );
}
