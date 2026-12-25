'use client';

// Phase W8: "Customise" for an automatic WhatsApp message, opened inline under its row in Settings > WhatsApp.
// The seller edits the words (with {Field} names the backend fills per customer) and picks an image header: none,
// the product's own photo, or their offer image. Submitting sends it to Meta for review; the current message keeps
// sending until Meta approves (routes/whatsappCloud.js, services/whatsappCustom.js decide everything). Desktop
// shows a WhatsApp-style preview beside the editor; phone shows the editor only.
import { useRef, useState } from 'react';
import { Button } from '@shopify/polaris';
import { apiSend } from '../../../lib/api';

const IMAGE_OPTIONS = [
  { value: 'none', label: 'No image' },
  { value: 'product', label: 'Product photo' },
  { value: 'offer', label: 'Your offer image' },
];
const OFFER_TYPES = ['image/jpeg', 'image/png'];
const OFFER_MAX_BYTES = 5 * 1024 * 1024;
const FOOTER = 'Reply STOP to unsubscribe';

export const CUSTOM_CSS =
  '.wa-links{display:flex;gap:16px;margin:4px 0 0}' +
  '.wa-edit{margin:10px 0 0}' +
  '.wa-text{width:100%;box-sizing:border-box;min-height:120px;border:1px solid #8A8A8A;border-radius:8px;padding:8px 10px;font:inherit;font-size:13px;line-height:20px;resize:vertical}' +
  '.wa-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}' +
  '.wa-chip{border:1px solid #D4D4D4;background:#fff;border-radius:999px;padding:2px 10px;font:inherit;font-size:12px;line-height:20px;color:#303030;cursor:pointer}' +
  '.wa-chip:hover{background:#F7F7F7}' +
  '.wa-radios{border:0;margin:12px 0 0;padding:0;min-width:0}' +
  '.wa-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
  '.wa-row .wa-radio{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:400;color:#303030;padding:3px 0;cursor:pointer}' +
  '.wa-radio input{margin:0;width:16px;height:16px;accent-color:#303030}' +
  '.wa-offer{display:flex;align-items:center;gap:10px;margin:4px 0 0 24px}' +
  '.wa-thumb{width:40px;height:40px;border-radius:6px;object-fit:cover;border:1px solid #EBEBEB}' +
  '.wa-actions{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:12px 0 0}' +
  '.wa-preview{display:none}' +
  '@media (min-width:768px){' +
  '.wa-edit{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:20px;align-items:start}' +
  '.wa-preview{display:block;background:#EFE7DD;border-radius:10px;padding:12px}' +
  '.wa-bubble{background:#fff;border-radius:8px;padding:4px;box-shadow:0 1px 1px rgba(0,0,0,.12)}' +
  '.wa-bubble img,.wa-bubble .wa-ph{display:block;width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:6px}' +
  '.wa-ph{background:#E3E3E3;color:#616161;font-size:12px;display:flex !important;align-items:center;justify-content:center}' +
  '.wa-bubble p{margin:0;padding:6px 6px 0;font-size:13px;line-height:19px;color:#111;white-space:pre-wrap;overflow-wrap:anywhere}' +
  '.wa-bubble p.wa-ft{color:#8A8A8A;font-size:12px;padding:4px 6px 4px}' +
  '.wa-btn{display:block;margin:0 -4px;padding:8px 0;border-top:1px solid #EBEBEB;color:#1B8755;font-size:13px;line-height:18px;font-weight:500;text-align:center}' +
  '.wa-btn:last-child{margin-bottom:-4px}' +
  '}';

/** The message with each {Field} replaced by its example, for the preview. Unknown names stay as written. */
export function previewText(text, examples) {
  const byName = {};
  for (const [label, value] of Object.entries(examples || {})) byName[label.toLowerCase()] = value;
  return String(text || '').replace(/\{([^{}\n]{1,40})\}/g, (all, name) => {
    const v = byName[name.trim().toLowerCase()];
    return v == null ? all : v;
  });
}

/** WhatsApp shows *words* between stars in bold; so does the preview. */
export function boldParts(text) {
  return String(text || '').split(/(\*[^*\n]+\*)/).filter(Boolean).map((part, i) => (
    /^\*[^*\n]+\*$/.test(part) ? <strong key={i}>{part.slice(1, -1)}</strong> : part
  ));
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
 * gets the backend's new `custom` for every message; `onClose` closes the editor.
 */
export function CustomMessageEditor({ shop, setting, custom, onSaved, onClose }) {
  const start = custom.latest || custom.sending || null;
  const [text, setText] = useState(start ? start.text : custom.readyMade || '');
  const [header, setHeader] = useState(start ? start.header : custom.readyMadeHeader || 'none');
  const [offer, setOffer] = useState((start && start.offerImageUrl) || null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const areaRef = useRef(null);
  const fileRef = useRef(null);
  const base = `/api/whatsapp-cloud/${encodeURIComponent(shop)}`;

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
        <textarea id={id} ref={areaRef} className="wa-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />
        <div className="wa-chips">
          {(custom.fields || []).map((label) => (
            <button type="button" key={label} className="wa-chip" aria-label={`Insert ${label}`} onClick={() => insert(label)}>
              + {label}
            </button>
          ))}
        </div>
        <fieldset className="wa-radios">
          <legend className="wa-sr">Image</legend>
          {IMAGE_OPTIONS.map((o) => (
            <div key={o.value}>
              <label className="wa-radio">
                <input type="radio" name={`wa-img-${setting}`} value={o.value} checked={header === o.value} onChange={() => setHeader(o.value)} />
                {o.label}
              </label>
              {o.value === 'offer' && header === 'offer' ? (
                <div className="wa-offer">
                  {offer ? <img className="wa-thumb" src={offer} alt="Your offer image" /> : null}
                  <Button onClick={() => fileRef.current && fileRef.current.click()} loading={busy === 'image'} disabled={busy === 'save'}>
                    {offer ? 'Change image' : 'Choose image'}
                  </Button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png"
                    style={{ display: 'none' }}
                    onChange={pickImage}
                    data-testid={`wa-offer-file-${setting}`}
                  />
                </div>
              ) : null}
            </div>
          ))}
        </fieldset>
        {err ? <p className="wa-err" role="alert">{err}</p> : null}
        <div className="wa-actions">
          <Button onClick={onClose} disabled={busy === 'save'}>Cancel</Button>
          <Button submit variant="primary" loading={busy === 'save'} disabled={!text.trim() || busy === 'image'}>
            Submit for review
          </Button>
        </div>
      </div>
      <div className="wa-preview" aria-hidden="true">
        <div className="wa-bubble">
          {header === 'product' ? <div className="wa-ph">Product photo</div> : null}
          {header === 'offer' ? (offer ? <img src={offer} alt="" /> : <div className="wa-ph">Your offer image</div>) : null}
          <p>{boldParts(previewText(text, custom.examples))}</p>
          <p className="wa-ft">{FOOTER}</p>
          {(custom.buttons || []).map((b) => <span className="wa-btn" key={b}>{b}</span>)}
        </div>
      </div>
    </form>
  );
}
