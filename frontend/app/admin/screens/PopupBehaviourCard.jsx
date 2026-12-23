'use client';
// Phase 109c: "When to show the popup" — the seller picks the moments.
// Saved on its own (PATCH /popup { behaviour }); the backend checks values.
import { useState, useEffect } from 'react';
import { apiSend } from '../../../lib/api';

const DEFAULTS = { land: true, landDelay: 3, product: true, productDelay: 3, scroll: false, cart: true, exit: false, repeat: 'next', maxPerVisit: 3 };

const MOMENTS = [
  { id: 'land', title: 'Lands on the store', desc: 'The first page of the visit, any page.', delayKey: 'landDelay' },
  { id: 'product', title: 'Opens a product page', desc: 'Good for shoppers who come straight from an ad to a product.', delayKey: 'productDelay' },
  { id: 'scroll', title: 'Scrolls halfway down a page', desc: 'Shows interest before you ask.' },
  { id: 'cart', title: 'Taps Add to cart', desc: 'Shows your offer right after the product goes in the cart.' },
  { id: 'exit', title: 'Is about to leave', desc: 'Computer: the mouse moves up to close the tab. Phone: a fast scroll back up.' },
];
const REPEATS = [['never', 'No, not this visit'], ['next', 'On the next moment'], ['30s', 'After 30 seconds']];
const REPEAT_HINT = {
  never: 'Closed once = no more popups this visit.',
  next: 'It can open again at the next moment you picked above.',
  '30s': 'It opens again 30 seconds after a close, on the same page or the next one.',
};
const MAXES = [1, 2, 3, 5];
const JOURNEY = [['land', 'Lands on the home page'], ['scroll', 'Scrolls halfway down'], ['product', 'Opens a product page'], ['cart', 'Taps Add to cart'], ['exit', 'Goes to leave the store']];

// Phase 109d: one line for the folded card ("Manage behaviour").
export function behaviourSummary(b) {
  const parts = [];
  if (b.land) parts.push(`lands on the store${b.landDelay ? ` (${b.landDelay} s)` : ''}`);
  if (b.product) parts.push(`opens a product${b.productDelay ? ` (${b.productDelay} s)` : ''}`);
  if (b.scroll) parts.push('scrolls halfway');
  if (b.cart) parts.push('adds to cart');
  if (b.exit) parts.push('is about to leave');
  const when = parts.length ? `Shows when a shopper ${parts.join(', ')}` : 'Shows only when a shopper taps “Unlock this price”';
  const times = b.maxPerVisit === 1 ? 'once' : `up to ${b.maxPerVisit} times`;
  return `${when}. ${times.charAt(0).toUpperCase()}${times.slice(1)} per visit.`;
}

// One visit, the shopper closes the popup each time.
export function walkThrough(b) {
  let shown = 0;
  const steps = JOURNEY.map(([id, where]) => {
    const wait = id === 'land' ? b.landDelay : id === 'product' ? b.productDelay : 0;
    let ok = false; let why;
    if (!b[id]) why = 'This moment is switched off.';
    else if (shown >= b.maxPerVisit) why = `Limit reached: ${b.maxPerVisit === 1 ? 'once' : `${b.maxPerVisit} times`} per visit.`;
    else if (shown > 0 && b.repeat === 'never') why = 'They closed it once, so it stays away this visit.';
    else { ok = true; why = `${wait ? `After ${wait} seconds. ` : ''}${b.repeat === '30s' && shown > 0 ? 'At least 30 seconds after the last close.' : 'They close it.'}`; }
    if (ok) shown += 1;
    return { id, where, ok, why };
  });
  return { steps, shown };
}

function pill(sel) {
  return { borderRadius: 8, padding: '8px 12px', minHeight: 36, fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', background: sel ? '#303030' : '#fff', color: sel ? '#fff' : '#303030', border: `1px solid ${sel ? '#303030' : '#c9c9c9'}` };
}
const card = { background: '#fff', borderRadius: 12, boxShadow: '0 1px 0 #e3e3e3, 0 0 0 1px #ebebeb', padding: 20 };

export default function PopupBehaviourCard({ shop, initial, onSaved }) {
  const start = { ...DEFAULTS, ...(initial || {}) };
  const [b, setB] = useState(start);
  const [saved, setSaved] = useState(JSON.stringify(start));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(false); // Phase 109d: folded until "Manage behaviour"
  useEffect(() => {
    const s = { ...DEFAULTS, ...(initial || {}) };
    setB(s); setSaved(JSON.stringify(s));
  }, [JSON.stringify(initial || {})]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => { setMsg(''); setB((o) => ({ ...o, [k]: v })); };
  const dirty = JSON.stringify(b) !== saved;
  async function save() {
    setBusy(true); setMsg('');
    try {
      await apiSend(`/api/profiles/${encodeURIComponent(shop)}/popup`, 'PATCH', { behaviour: b });
      setSaved(JSON.stringify(b)); setMsg('Saved');
      if (onSaved) onSaved(b);
    } catch (e) {
      setMsg(e.message || 'Could not save');
    } finally { setBusy(false); }
  }
  const { steps, shown } = walkThrough(b);

  if (!open) {
    return (
      <section className="st-card" aria-label="Popup behaviour" style={{ padding: '12px 16px', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 650, color: '#303030' }}>Popup behaviour</div>
            <div style={{ fontSize: 13, color: '#616161', marginTop: 2, lineHeight: 1.45 }}>{behaviourSummary(b)}{dirty ? <b style={{ color: '#B45309' }}> Not saved yet.</b> : null}</div>
          </div>
          <button type="button" aria-expanded="false" onClick={() => setOpen(true)} style={{ background: '#fff', color: '#303030', border: '1px solid #c9c9c9', borderRadius: 8, padding: '8px 14px', fontSize: 14, fontWeight: 600, minHeight: 40, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }}>
            Manage behaviour
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="When to show the popup" style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#1a1a1a' }}>When to show the popup</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#616161' }}>Pick the moments your popup appears. Shoppers who already filled it never see it again.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" aria-expanded="true" onClick={() => setOpen(false)} style={{ background: '#fff', color: '#303030', border: '1px solid #c9c9c9', borderRadius: 8, padding: '10px 14px', fontSize: 14, fontWeight: 600, minHeight: 40, cursor: 'pointer', fontFamily: 'inherit' }}>
            Close
          </button>
          {msg ? <span role={msg === 'Saved' ? 'status' : 'alert'} style={{ fontSize: 13, color: msg === 'Saved' ? '#29845A' : '#DC2626' }}>{msg}</span> : null}
          <button type="button" onClick={save} disabled={!dirty || busy} style={{ background: dirty ? '#303030' : '#b5b5b5', color: '#fff', border: 0, borderRadius: 8, padding: '10px 18px', fontSize: 14, fontWeight: 600, minHeight: 40, cursor: dirty && !busy ? 'pointer' : 'default', fontFamily: 'inherit' }}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: '999 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={card}>
            <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 650, color: '#1a1a1a' }}>Show the popup when the shopper…</h3>
            {MOMENTS.map((m) => {
              const on = !!b[m.id];
              return (
                <div key={m.id} style={{ display: 'flex', gap: 14, alignItems: 'flex-start', padding: '12px 0', borderTop: '1px solid #f0f0f0' }}>
                  <button type="button" role="switch" aria-checked={on} aria-label={m.title} onClick={() => set(m.id, !on)}
                    style={{ width: 40, height: 24, borderRadius: 12, border: 0, padding: 0, position: 'relative', flexShrink: 0, cursor: 'pointer', marginTop: 2, background: on ? '#29845A' : '#B5B5B5' }}>
                    <span style={{ position: 'absolute', top: 3, left: on ? 19 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
                  </button>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#1a1a1a' }}>{m.title}</div>
                    <div style={{ fontSize: 13, color: '#616161', lineHeight: 1.45 }}>{m.desc}</div>
                    {m.delayKey && on ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 13, color: '#616161' }}>Wait</span>
                        {[0, 3, 5, 10].map((n) => (
                          <button key={n} type="button" aria-pressed={b[m.delayKey] === n} onClick={() => set(m.delayKey, n)} style={pill(b[m.delayKey] === n)}>{n === 0 ? 'No wait' : `${n} sec`}</button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', paddingTop: 12, borderTop: '1px solid #f0f0f0' }}>
              <span aria-hidden="true" style={{ width: 40, height: 24, borderRadius: 12, background: '#8a8a8a', position: 'relative', flexShrink: 0, opacity: 0.55 }}>
                <span style={{ position: 'absolute', top: 3, left: 19, width: 18, height: 18, borderRadius: '50%', background: '#fff' }} />
              </span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#1a1a1a' }}>Taps “Unlock this price” or a tier box <span style={{ fontSize: 12, fontWeight: 500, color: '#616161', background: '#f1f1f1', borderRadius: 6, padding: '2px 6px', marginLeft: 4 }}>Always on</span></div>
                <div style={{ fontSize: 13, color: '#616161', lineHeight: 1.45 }}>The shopper asked for it, so it always opens. It doesn’t count toward the limit below.</div>
              </div>
            </div>
          </div>
          <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 650, color: '#1a1a1a' }}>If the shopper closes it</h3>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Show it again</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {REPEATS.map(([v, label]) => <button key={v} type="button" aria-pressed={b.repeat === v} onClick={() => set('repeat', v)} style={pill(b.repeat === v)}>{label}</button>)}
              </div>
              <div style={{ fontSize: 12, color: '#616161', marginTop: 6, lineHeight: 1.4 }}>{REPEAT_HINT[b.repeat]}</div>
            </div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Most times per visit</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {MAXES.map((n) => <button key={n} type="button" aria-pressed={b.maxPerVisit === n} onClick={() => set('maxPerVisit', n)} style={pill(b.maxPerVisit === n)}>{n === 1 ? 'Once' : `${n} times`}</button>)}
              </div>
            </div>
            <div style={{ fontSize: 13, color: '#616161', background: '#f7f7f7', borderRadius: 8, padding: '10px 12px', lineHeight: 1.45 }}>Once the shopper fills the popup, it stops for good on every page.</div>
          </div>
        </div>
        <div style={{ ...card, flex: '1 1 300px', minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 650, color: '#1a1a1a' }}>What a shopper sees</h3>
          <p style={{ margin: '4px 0 14px', fontSize: 13, color: '#616161', lineHeight: 1.45 }}>One visit, step by step. The shopper closes the popup each time it opens.</p>
          {steps.map((s, i) => (
            <div key={s.id} style={{ display: 'flex', gap: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 28, flexShrink: 0 }}>
                <div style={{ width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 600, background: s.ok ? '#303030' : '#f1f1f1', color: s.ok ? '#fff' : '#616161' }}>{i + 1}</div>
                <div style={{ width: 2, flex: 1, minHeight: 14, background: '#e3e3e3' }} />
              </div>
              <div style={{ flex: 1, paddingBottom: 14, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#1a1a1a' }}>{s.where}</div>
                <div style={{ alignSelf: 'flex-start', fontSize: 12, fontWeight: 600, borderRadius: 6, padding: '2px 8px', background: s.ok ? '#cdfee1' : '#f1f1f1', color: s.ok ? '#0c5132' : '#4a4a4a' }}>{s.ok ? 'Popup opens' : 'No popup'}</div>
                <div style={{ fontSize: 12, color: '#616161', lineHeight: 1.4 }}>{s.why}</div>
              </div>
            </div>
          ))}
          <div style={{ fontSize: 13, color: '#1a1a1a', background: '#eaf4ff', borderRadius: 8, padding: '10px 12px' }}>Popup opens <b>{shown}</b> {shown === 1 ? 'time' : 'times'} in this visit.</div>
        </div>
      </div>
    </section>
  );
}
