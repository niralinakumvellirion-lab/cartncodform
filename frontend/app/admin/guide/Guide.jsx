'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { money } from '../components/money';
import { useWhatsAppStatus } from '../screens/WhatsAppSettings';
import { useNumberCode, useWhatsAppConnect } from '../lib/useWhatsAppConnect';
import { closeGuide, saveGoals, saveGuideStep } from './guideApi';
import { GOALS, SIZE_TYPE_NAMES, SLIDERS, STEP_VALUES, SWITCHES, stepById, stepsFor } from './guideData';
import GuideFrame from './GuideFrame';
import { AppMark, Glyph, Pill } from './parts';
import ShopPhone from './ShopPhone';
import useThemeBlocks, { EMBED } from './useThemeBlocks';

const AUTO_NEXT_MS = 1700;
// While the theme editor is open: [the main button, the quiet one]. A phone has room for short words only.
const waitWords = (phone) => (phone ? ['Press Save', 'I did it'] : ['Press Save in your theme', 'I pressed Save']);
const Dot = () => <span className="gd-dot" aria-hidden="true" />;

/** Which of our blocks a step puts on the product page: [handle, the button's words]. */
function blocksOf(id, on, can, own) {
  if (id === 'theme') return [[EMBED, 'Open my theme']];
  if (id === 'cod') return [['cod-button', 'Add the button']];
  if (id === 'more') return own.more ? [] : [['quantity-tiers', 'Add to product page']];
  if (id === 'trust') {
    // Shopify puts each new block under the last one: the long reviews list comes last, or it pushes the others down.
    return SWITCHES.trust.filter((s) => on[s.key] && (!s.can || can[s.can])).sort((a, b) => (a.key === 'stars') - (b.key === 'stars')).map((s) => [s.block, s.add]);
  }
  return [];
}

function Goals({ picks, other, text, onPick, onOther, onText, onBack, backLabel, onNext, busy, error }) {
  const input = useRef(null);
  return (
    <>
      <h1>What do you want <span>from the app?</span></h1>
      <div className={`gd-pick${other ? ' has-text' : ''}`} role="group" aria-label="What do you want from the app?">
        {GOALS.map((g) => (
          <button key={g.id} type="button" role="checkbox" aria-checked={picks.includes(g.id)} onClick={() => onPick(g.id)}>
            <AppMark icon={g.icon} color={g.color} /><span className="gd-t">{g.name}</span><Dot />
          </button>
        ))}
        <button type="button" role="checkbox" aria-checked={other} onClick={() => { onOther(); if (!other) setTimeout(() => input.current && input.current.focus({ preventScroll: true }), 0); }}>
          <AppMark icon="spark" color="#3F3F4E" /><span className="gd-t">Something else</span><Dot />
        </button>
        {other ? <input ref={input} value={text} maxLength={300} placeholder="Tell us what you need" aria-label="Tell us what you need" onChange={(e) => onText(e.target.value)} /> : null}
      </div>
      {error ? <p className="gd-err" role="alert">{error}</p> : null}
      <div className="gd-foot">
        <button type="button" className="g-ghost" onClick={onBack}>{backLabel}</button>
        <Pill onClick={onNext} busy={busy} disabled={busy || !(picks.length || other)}>Continue</Pill>
      </div>
    </>
  );
}

function Slider({ row, value, range, currency, onChange }) {
  const show = row.unit === '%' ? `${value}%` : money(value, currency);
  return (
    <label className="gd-rng" style={{ '--p': `${((value - range.min) / (range.max - range.min || 1)) * 100}%` }}>
      <span>{row.name}<b>{show}</b></span>
      <input type="range" min={range.min} max={range.max} step={range.step} value={value} aria-valuetext={show} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

const Done = ({ children }) => <p className="gd-ok" role="status"><b><Glyph name="check" /></b>{children}</p>;

/** Meta did not verify the number: the code it sends by SMS, typed here. */
function NumberCode({ code }) {
  return (
    <form id="gd-code" className="gd-code" autoComplete="off" onSubmit={code.check}>
      <input inputMode="numeric" autoComplete="one-time-code" maxLength={7} aria-label="Code" placeholder="000000" value={code.code} onChange={(e) => code.setCode(e.target.value)} />
      {code.canResend ? <button type="button" className="g-ghost" onClick={code.send} disabled={code.busy !== ''}>Send again</button> : null}
    </form>
  );
}

/**
 * The setup guide (phase 180): the seller picks what they want, then gets only the steps for that, with their
 * shop changing beside it. Each step saves the features' own settings (guideApi.js).
 *
 * guide / setGuide: the server's state. mode: 'first' (a new store; continues where it was left), 'add' (picking
 * more from Home) or one goal's id (just that one). onEnd(finished): leave the guide.
 */
export default function Guide({ shop, guide, setGuide, mode = 'first', onEnd }) {
  const only = mode !== 'first' && mode !== 'add' ? mode : '';
  const blocks = useThemeBlocks(shop, guide.done.includes('theme') ? [EMBED] : []);
  const wa = useWhatsAppStatus(shop);
  const account = (wa.data && wa.data.account) || {};
  const waOn = account.status === 'connected';
  const waReview = account.status === 'in_review'; // Meta is checking the number: nothing more to do here
  const connect = useWhatsAppConnect({ shop, config: wa.data && wa.data.embeddedSignup, onDone: wa.reload });
  const code = useNumberCode({ shop, verify: account.verify, onDone: wa.reload });

  const [picks, setPicks] = useState(guide.goals);
  const [other, setOther] = useState(!!guide.other);
  const [text, setText] = useState(guide.other);
  const [touched, setTouched] = useState(guide.picked);
  const [values, setValues] = useState(guide.values);
  const [last, setLast] = useState(''); // the switch touched last: the shop shows its part
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const plan = (goals) => stepsFor(goals, { themeOn: blocks.isOn(EMBED), codOn: guide.codSeen || guide.done.includes('cod') || blocks.isOn('cod-button') });
  const [steps, setSteps] = useState(() => {
    if (only) return only === 'theme' ? ['theme'] : plan([only]);
    return mode === 'first' && guide.picked ? plan(guide.goals) : [];
  });
  const [at, setAt] = useState(() => Math.max(0, steps.findIndex((s) => !guide.done.includes(s))));
  const [asking, setAsking] = useState(steps.length === 0);
  const cameBack = useRef(false); // this step was opened with Back: it does not move on by itself

  const id = asking ? '' : steps[at];
  const step = stepById[id];
  const isLast = at === steps.length - 1;
  const { can, own, ranges, currency } = guide;
  const set = (key, v) => setValues((old) => {
    const next = { ...old, [key]: v };
    // Buying 3 always saves more than buying 2.
    if (key === 'two' && next.three <= v) next.three = Math.min(ranges.three.max, v + 1);
    if (key === 'three' && next.two >= v) next.two = Math.max(ranges.two.min, v - 1);
    if (key === 'size' && v && !next.sizeType) next.sizeType = guide.sizeTypes[0];
    return next;
  });

  // The next block of this step that is not on the product page yet: the main button adds it.
  const placed = (handle) => blocks.isOn(handle) || (handle === 'cod-button' && guide.codSeen);
  const todo = id ? blocksOf(id, values, can, own).find(([handle]) => !placed(handle)) || null : null;
  const waTodo = id === 'wa' && !waOn && !waReview;

  /** PUT the step. false: it was not saved, and the seller sees why. */
  const save = async (finish) => {
    try {
      const body = Object.fromEntries(STEP_VALUES[id].map((k) => [k, values[k]]).filter(([, v]) => v !== null && v !== ''));
      setGuide(await saveGuideStep(shop, id, body, finish));
      return true;
    } catch (e) {
      setError((e && e.message) || 'Could not save. Please try again.');
      return false;
    }
  };
  const end = async () => {
    await closeGuide(shop).then(setGuide).catch(() => {});
    onEnd(true);
  };
  const move = async () => {
    blocks.stopWaiting();
    cameBack.current = false;
    setLast('');
    if (isLast) await end();
    else setAt(at + 1);
  };
  /** finish: this step is done. Without it ("Later") its switches are still saved, and Home offers to finish it. */
  const next = async (finish) => {
    if (busy) return;
    setBusy(true);
    setError('');
    const saves = id !== 'theme' && (finish || !['cod', 'wa'].includes(id));
    if (!saves || await save(finish)) await move();
    setBusy(false);
  };
  const start = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const saved = await saveGoals(shop, { goals: picks, other: other ? text : '', something: other });
      setGuide(saved);
      const left = plan(mode === 'add' ? saved.goals.filter((g) => !saved.done.includes(g)) : saved.goals);
      if (left.length) {
        setSteps(left);
        setAt(Math.max(0, left.findIndex((x) => !saved.done.includes(x))));
        setAsking(false);
        cameBack.current = false;
      } else await end();
    } catch (e) {
      setError((e && e.message) || 'Could not save. Please try again.');
    }
    setBusy(false);
  };
  const back = () => {
    setError('');
    blocks.stopWaiting();
    setLast('');
    cameBack.current = true;
    if (at > 0) setAt(at - 1);
    else if (only) onEnd(false);
    else { setAsking(true); setTouched(true); }
  };
  const leave = async () => {
    if (mode === 'first' && !guide.closed) await closeGuide(shop).then(setGuide).catch(() => {});
    onEnd(false);
  };

  // Nothing else to choose in these two steps: once the theme says the block is on, go on by itself.
  const alone = (id === 'theme' || id === 'cod') && !todo;
  const nextRef = useRef(next);
  nextRef.current = next;
  useEffect(() => {
    if (!alone || cameBack.current) return undefined;
    const t = setTimeout(() => nextRef.current(true), AUTO_NEXT_MS);
    return () => clearTimeout(t);
  }, [alone, id]);

  // First look, before the first pick: the shop fills up with everything the app can do.
  const [intro, setIntro] = useState(0);
  const playing = asking && !touched && picks.length === 0;
  useEffect(() => {
    if (!playing || intro >= GOALS.length) return undefined;
    const t = setTimeout(() => setIntro((n) => n + 1), 420);
    return () => clearTimeout(t);
  }, [playing, intro]);

  const shopLook = useMemo(() => {
    const parts = new Set();
    const cards = new Set();
    const inPage = (g) => {
      if (g === 'cod' || g === 'more') parts.add(g);
      if (g === 'trust') SWITCHES.trust.forEach((s) => { if (values[s.key]) parts.add(s.key); });
    };
    if (asking) {
      (playing ? GOALS.slice(0, intro).map((g) => g.id) : picks).forEach((g) => {
        inPage(g);
        const card = { fake: 'flag', back: 'note', prepaid: 'pay', wa: 'chat' }[g];
        if (card) cards.add(card);
      });
      return { parts, cards, awake: true };
    }
    [...guide.done, ...steps.slice(0, at)].forEach(inPage);
    if (id === 'theme') {
      if (todo) cards.add('edit');
      return { parts, cards, awake: !todo };
    }
    if (id === 'cod') {
      if (todo) cards.add('edit'); else { parts.add('cod'); cards.add('new'); }
      return { parts, cards, awake: true, ring: !todo, low: !todo };
    }
    inPage(id);
    if (id === 'fake') {
      parts.add('cod');
      if (values.flag) cards.add('flag');
      if (values.otp) cards.add('otp');
    }
    if (id === 'back') { if (values.note) cards.add('note'); if (values.join) cards.add('join'); }
    if (id === 'prepaid') cards.add('pay');
    if (id === 'wa' && (values.order || values.cart)) cards.add('chat');
    const advance = id === 'fake' && values.adv;
    return { parts, cards, awake: true, ring: advance, low: ['more', 'trust'].includes(id) || (advance && last === 'adv') };
  }, [asking, playing, intro, picks, values, guide.done, steps, at, id, todo, last]);

  // Phone: the footer stays in reach when the step is taller than the screen.
  const panel = useRef(null);
  const [over, setOver] = useState(false);
  useEffect(() => {
    const el = panel.current;
    if (!el) return undefined;
    const look = () => setOver(el.scrollHeight > el.clientHeight + 2);
    look();
    window.addEventListener('resize', look);
    return () => window.removeEventListener('resize', look);
  });
  useEffect(() => { if (panel.current) panel.current.scrollTop = 0; }, [id]);

  const tilt = useRef(null);
  const onPoint = (x, y) => {
    if (!tilt.current) return;
    tilt.current.style.setProperty('--ry', `${-6 + x * 12}deg`);
    tilt.current.style.setProperty('--rx', `${-y * 7}deg`);
  };

  const mine = id && own[id]; // set up in another way by the seller: left alone
  const rows = (SWITCHES[id] || []).filter((s) => !s.can || can[s.can]);
  const sliders = mine ? [] : (SLIDERS[id] || []).filter((r) => r.key !== 'advance' || (values.adv && values.advance !== null));
  const slider = (r) => <Slider key={r.key} row={r} value={values[r.key]} range={ranges[r.key]} currency={currency} onChange={(v) => set(r.key, v)} />;
  const waiting = todo && blocks.waiting === todo[0];
  const needsCode = waTodo && !!account.verify;

  /** The one button that moves the step forward, and the quiet one beside it. */
  const buttons = (phone) => {
    let main = <Pill onClick={() => next(!waReview || id !== 'wa')} busy={busy} disabled={busy}>{isLast ? 'Finish' : 'Next'}</Pill>;
    if (needsCode) {
      main = account.verify.codeSent
        ? <Pill type="submit" form="gd-code" busy={code.busy === 'verify'} disabled={code.busy !== '' || code.code.replace(/\D/g, '').length !== 6}>Verify</Pill>
        : <Pill onClick={code.send} busy={code.busy === 'send'} disabled={code.busy !== ''}>Send code</Pill>;
    } else if (waTodo) {
      main = <Pill onClick={connect.start} busy={connect.busy} disabled={connect.busy || !connect.ready}>{connect.busy ? (phone ? 'Finish in Meta' : 'Finish in Meta’s window') : (phone ? 'Connect' : 'Connect WhatsApp')}</Pill>;
    } else if (todo) {
      main = <Pill onClick={() => { setError(''); blocks.open(todo[0]); if (STEP_VALUES[id] && STEP_VALUES[id].length) save(false); }} busy={waiting}>{waiting ? waitWords(phone)[0] : todo[1]}</Pill>;
    }
    const aside = waiting
      ? <button type="button" className="g-ghost" onClick={() => blocks.claim(todo[0])}>{waitWords(phone)[1]}</button>
      : (todo || waTodo) ? <button type="button" className="g-ghost" onClick={() => next(false)} disabled={busy}>Later</button> : null;
    return <>{aside}{main}</>;
  };
  const problem = error || (id === 'wa' ? connect.err || code.err : '');

  return (
    <GuideFrame cardClass={asking ? '' : 'has-shop'} onPoint={onPoint}>
      {(phone) => (
        <>
          <div ref={panel} key={id || 'goals'} className={`gd-panel${asking ? '' : ' is-step'}${over ? ' is-over' : ''}`}>
            {asking ? (
              <Goals picks={picks} other={other} text={text} busy={busy} error={error}
                onPick={(g) => { setTouched(true); setPicks((p) => (p.includes(g) ? p.filter((x) => x !== g) : [...p, g])); }}
                onOther={() => { setTouched(true); setOther(!other); }} onText={setText}
                onBack={leave} backLabel={mode === 'add' ? 'Back' : 'Skip'} onNext={start} />
            ) : (
              <>
                {steps.length > 1 ? (
                  <div className="gd-bar" role="progressbar" aria-label="Setup" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1}>
                    {steps.map((s, i) => <i key={s} className={i <= at ? 'is-on' : ''} />)}
                  </div>
                ) : null}
                <h1>{step.h[0]} <span>{step.h[1]}</span></h1>
                {id === 'theme' && !todo ? <Done>The app is on</Done> : null}
                {id === 'cod' && !todo ? <Done>The button is added</Done> : null}
                {mine ? <Done>Your offer is on</Done> : null}
                {id === 'wa' && waOn ? <Done>Your number is connected</Done> : null}
                {id === 'wa' && waReview ? <Done>Meta is checking your number</Done> : null}
                {needsCode && account.verify.codeSent ? <NumberCode code={code} /> : null}
                {id !== 'wa' && (rows.length || sliders.length) ? (
                  <ul className="gd-opts">
                    {rows.map((s) => (
                      <li key={s.key}>
                        <div className="gd-row"><AppMark icon={s.icon} color={s.color} /><span className="gd-t">{s.name}</span>
                          <button type="button" className="gd-sw" role="switch" aria-checked={!!values[s.key]} aria-label={s.name} onClick={() => { set(s.key, !values[s.key]); setLast(s.key); }} /></div>
                        {s.key === 'size' && values.size ? (
                          <div className="gd-kinds" role="radiogroup" aria-label="What do you sell?">
                            {guide.sizeTypes.map((t) => <button key={t} type="button" role="radio" aria-checked={values.sizeType === t} onClick={() => set('sizeType', t)}><Dot />{SIZE_TYPE_NAMES[t]}</button>)}
                          </div>
                        ) : null}
                      </li>
                    ))}
                    {sliders.map((r) => <li key={r.key}>{slider(r)}</li>)}
                  </ul>
                ) : null}
                {id === 'wa' && waOn ? (
                  <ul className="gd-opts">
                    {rows.map((s) => (
                      <li key={s.key} className="gd-row"><AppMark icon={s.icon} color={s.color} /><span className="gd-t">{s.name}</span>
                        <button type="button" className="gd-sw" role="switch" aria-checked={!!values[s.key]} aria-label={s.name} onClick={() => { set(s.key, !values[s.key]); setLast(s.key); }} /></li>
                    ))}
                  </ul>
                ) : null}
                {id === 'wa' && waOn ? <p className="gd-wait">Meta checks these first, up to 24 hours.</p> : null}
                {problem ? <p className="gd-err" role="alert">{problem}</p> : null}
                <div className="gd-foot"><button type="button" className="g-ghost" onClick={back}>Back</button>{buttons(phone)}</div>
              </>
            )}
          </div>
          {asking && phone ? null : (
            <ShopPhone ref={tilt} {...shopLook} values={values} currency={currency} big={ranges.advance.max > 100} joinPct={guide.joinPct}
              message={!asking && ((last === 'cart' && values.cart) || !values.order) ? 'cart' : 'order'} />
          )}
        </>
      )}
    </GuideFrame>
  );
}
