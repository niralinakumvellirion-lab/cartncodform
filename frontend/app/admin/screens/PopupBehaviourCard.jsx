'use client';
// Phase 109c: "When to show the popup": the seller picks the moments. Phase 191: a tab of the Popup page.
// Sent on its own (PATCH /popup { behaviour }); the backend checks the values.
import { useState, useEffect } from 'react';
import { apiSend } from '../../../lib/api';
import { Option, Pick, Section, Seg, Side, Switch } from '../look';
import { Line } from '../settings/fields';

const DEFAULTS = { land: true, landDelay: 3, product: true, productDelay: 3, scroll: false, cart: true, exit: false, repeat: 'next', maxPerVisit: 3 };

const MOMENTS = [
  { id: 'land', title: 'Lands on the store', delayKey: 'landDelay' },
  { id: 'product', title: 'Opens a product page', delayKey: 'productDelay' },
  { id: 'scroll', title: 'Scrolls halfway down a page' },
  { id: 'cart', title: 'Taps Add to cart' },
  { id: 'exit', title: 'Is about to leave' },
];
const WAITS = [[0, 'No wait'], [3, 'After 3 seconds'], [5, 'After 5 seconds'], [10, 'After 10 seconds']];
const REPEATS = [['never', 'No, not this visit'], ['next', 'At the next moment'], ['30s', 'After 30 seconds']];
const MAXES = [1, 2, 3, 5];
const JOURNEY = [['land', 'Lands on the home page'], ['scroll', 'Scrolls halfway down'], ['product', 'Opens a product page'], ['cart', 'Taps Add to cart'], ['exit', 'Is about to leave']];

// One visit, the shopper closes the popup each time.
export function walkThrough(b) {
  let shown = 0;
  const steps = JOURNEY.map(([id, where]) => {
    const wait = id === 'land' ? b.landDelay : id === 'product' ? b.productDelay : 0;
    let ok = false; let why;
    if (!b[id]) why = 'Switched off';
    else if (shown >= b.maxPerVisit) why = b.maxPerVisit === 1 ? 'Already shown once' : `Already shown ${b.maxPerVisit} times`;
    else if (shown > 0 && b.repeat === 'never') why = 'Closed once, so not again this visit';
    else { ok = true; why = [wait ? `After ${wait} seconds` : '', b.repeat === '30s' && shown > 0 ? 'At least 30 seconds after the last close' : ''].filter(Boolean).join('. '); }
    if (ok) shown += 1;
    return { id, where, ok, why };
  });
  return { steps, shown };
}

/** The choices, kept by the page so they stay while the seller looks at another tab. */
export function useBehaviour({ shop, initial, onSaved }) {
  const start = { ...DEFAULTS, ...(initial || {}) };
  const [b, setB] = useState(start);
  const [saved, setSaved] = useState(JSON.stringify(start));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  useEffect(() => {
    const s = { ...DEFAULTS, ...(initial || {}) };
    setB(s); setSaved(JSON.stringify(s));
  }, [JSON.stringify(initial || {})]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => { setError(''); setDone(false); setB((o) => ({ ...o, [k]: v })); };
  async function save() {
    setBusy(true); setError(''); setDone(false);
    try {
      await apiSend(`/api/profiles/${encodeURIComponent(shop)}/popup`, 'PATCH', { behaviour: b });
      setSaved(JSON.stringify(b)); setDone(true);
      if (onSaved) onSaved(b);
    } catch (e) {
      setError(e.message || 'Could not save');
    } finally { setBusy(false); }
  }
  const discard = () => { setB(JSON.parse(saved)); setError(''); setDone(false); };
  return { b, set, save, discard, busy, error, done, dirty: JSON.stringify(b) !== saved };
}

export default function BehaviourTab({ b, set }) {
  return (
    <div role="region" aria-label="When to show the popup">
      <Section title="Show it when a shopper">
        <div className="pb-l">
          {MOMENTS.map((m) => {
            const on = !!b[m.id];
            return (
              <Line key={m.id} label={m.title}>
                {m.delayKey && on ? <Pick label={`${m.title}: wait`} value={b[m.delayKey]} list={WAITS} onChange={(v) => set(m.delayKey, Number(v))} /> : null}
                <Switch on={on} label={m.title} onChange={(v) => set(m.id, v)} />
              </Line>
            );
          })}
          <Line label="Taps “Unlock this price”"><span className="lo-ch">Always</span></Line>
        </div>
      </Section>
      <Section title="If they close it, show it again?">
        <div className="pb-r" role="radiogroup" aria-label="Show it again">
          {REPEATS.map(([v, name]) => <Option key={v} box name="pb-repeat" checked={b.repeat === v} onChange={() => set('repeat', v)}>{name}</Option>)}
        </div>
        <div className="pb-m">
          <Line label="Most times in one visit"><Seg label="Most times in one visit" value={b.maxPerVisit} list={MAXES.map((n) => [n, n === 1 ? 'Once' : `${n} times`])} onChange={(n) => set('maxPerVisit', n)} /></Line>
        </div>
      </Section>
    </div>
  );
}

/** On the dark side: what happens in one visit, step by step. */
export function VisitSide({ b }) {
  const { steps, shown } = walkThrough(b);
  return (
    <Side>
      <div className="pb-v">
        <h2>One visit</h2>
        <ol>
          {steps.map((s) => (
            <li key={s.id} className={s.ok ? 'on' : ''}>
              <i /><div><b>{s.where}</b>{s.why ? <small>{s.why}</small> : null}</div><span>{s.ok ? 'Popup opens' : 'No popup'}</span>
            </li>
          ))}
        </ol>
        <p>The popup opens <b>{shown === 1 ? 'once' : `${shown} times`}</b></p>
      </div>
    </Side>
  );
}

export const BEHAVIOUR_CSS = `
.pb-l>.st-ln+.st-ln{border-top:1px solid #EFEDE9}.pb-l .st-ln>div{gap:18px}
.pb-r{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.pb-m{margin-top:10px}
.pb-v{display:flex;flex-direction:column;flex:1;align-self:stretch;padding:4px 8px 0}
.pb-v h2{font-family:var(--disp);font-weight:600;font-size:22px;line-height:30px;letter-spacing:-.025em}
.pb-v ol{flex:1;margin-top:20px}.pb-v li{position:relative;display:flex;gap:14px;min-height:84px;color:rgba(255,255,255,.62)}.pb-v li>div{flex:1;min-width:0}
.pb-v li i{position:relative;flex:none;width:14px;height:14px;margin-top:3px;border-radius:50%;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.4)}.pb-v li.on i{background:#fff;box-shadow:none}
.pb-v li:not(:last-child)::before{content:"";position:absolute;left:6.500px;top:23px;bottom:3px;width:1px;background:rgba(255,255,255,.2)}
.pb-v li b{display:block;font-weight:550;color:rgba(255,255,255,.62)}.pb-v li.on b{color:#fff}.pb-v li small{display:block;font-size:13px;line-height:18px}
.pb-v li>span{flex:none;align-self:flex-start;padding:0 10px;border-radius:99px;background:rgba(255,255,255,.1);font-size:13px;line-height:24px;font-weight:550;white-space:nowrap}.pb-v li.on>span{background:#fff;color:#0B0B12}
.pb-v p{padding-top:16px;border-top:1px solid rgba(255,255,255,.16);color:rgba(255,255,255,.72)}.pb-v p b{font-weight:600;color:#fff}
@media (min-width:1620px){.pb-v{padding:8px 16px 0;font-size:15.5px;line-height:22px}.pb-v h2{font-size:26px;line-height:34px}.pb-v ol{margin-top:28px}.pb-v li{min-height:108px}.pb-v li small{margin-top:2px;font-size:14px;line-height:20px}}
@media (max-width:1349px){.pb-r{grid-template-columns:minmax(0,1fr)}}
@media (max-width:1099px){.pb-v li>span{display:none}.pb-v{padding:4px 6px 0}}
@media (max-width:759px){.pb-v li>span{display:inline}.pb-v li{min-height:72px}.pb-l .st-ln>div{gap:12px}.pb-m .st-ln{flex-direction:column;align-items:flex-start;gap:8px;padding-top:12px}}
`;
