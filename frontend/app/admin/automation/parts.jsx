'use client';

import { useRef, useState } from 'react';
import { WHATSAPP_WAIT, hasPhoto, iconPath, isAlert, isShipping, perChoices, quietChoices, quietKey, timeChoices } from './model';

export function Icon({ name }) {
  const { d, filled } = iconPath(name);
  return (
    <svg className="au-i" viewBox="0 0 24 24" aria-hidden="true" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'}
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  );
}

export const Switch = ({ on, label, onChange }) => (
  <button type="button" className={`au-sw${on ? ' on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
);

export const Choice = ({ label, value, list, onChange, className }) => (
  <select aria-label={label} className={className} value={value} onChange={(e) => onChange(e.target.value)}>
    {list.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
  </select>
);

const Bar = ({ light }) => (
  <div className={`sb${light ? ' is-l' : ''}`}><span>9:24</span><svg viewBox="0 0 34 12" aria-hidden="true"><path d="M0 12 11 1v11z" /><rect x="18" y="2" width="15" height="9" rx="2.5" /></svg></div>
);
const Writing = () => <><div className="wr" /><div className="wr" /></>;

function Notification({ store, words, photo, today }) {
  return (
    <>
      <Bar light />
      <div className="lk">
        <div className="ck">9:24</div>
        <div className="da">{today}</div>
        <div className="nt">
          <header><span className="av">{store.letter}</span>{store.name} · now</header>
          {words ? <><b>{words.title}</b><p>{words.body}</p></> : <div style={{ marginTop: 10 }}><Writing /></div>}
          {photo ? <img src={photo} alt="" /> : null}
        </div>
      </div>
    </>
  );
}

/** *bold* the way WhatsApp shows it. */
function Line({ text }) {
  return <p>{text.split(/(\*[^*\n]+\*)/).map((t, i) => (/^\*[^*]+\*$/.test(t) ? <b key={i}>{t.slice(1, -1)}</b> : t))}</p>;
}

function WhatsApp({ store, words, photo, buttons }) {
  return (
    <>
      <Bar light />
      <div className="wa">
        <header><Icon name="left" /><span className="av">{store.letter}</span><span>{store.name}</span><Icon name="more" /></header>
        <div className="bo" tabIndex={-1}>
          <div className="bu">
            {photo ? <img src={photo} alt="" /> : null}
            {words.body.split('\n').map((t, i) => <Line key={i} text={t} />)}
            <small>Reply STOP to unsubscribe</small>
            {(buttons || []).map((b) => <div className="li" key={b}><Icon name="out" />{b}</div>)}
          </div>
        </div>
      </div>
    </>
  );
}

function Email({ m, store, words, photo, product, money, link }) {
  const price = Number(product && product.price) || 0;
  return (
    <>
      <Bar />
      <div className="em" tabIndex={-1}>
        <div className="tl"><Icon name="left" /><Icon name="bin" /><Icon name="more" /></div>
        <h3>{words ? words.title : <Writing />}</h3>
        <div className="fr"><span className="av">{store.letter}</span><div><b>{store.name}</b><small>to me</small></div></div>
        <div className="ml">
          {store.logoUrl ? <img src={store.logoUrl} alt="" /> : <b>{store.name}</b>}
          <div className="cd">
            {isAlert(m) && photo ? <img src={photo} alt="" /> : null}
            {words ? <p>{words.body}</p> : <Writing />}
            {m.cart && product ? <div className="it">{photo ? <img src={photo} alt="" /> : null}<span>{product.title}</span><span>{price ? money(price) : ''}</span></div> : null}
            {m.cart ? <span className="go">Complete your order</span> : isAlert(m) ? <span className="go is-s">Shop now</span> : <span className="ln">{link || (isShipping(m) ? 'Track your order' : 'Visit the store')}</span>}
          </div>
          <small>Unsubscribe</small>
        </div>
      </div>
    </>
  );
}

/** The order's tracking page with the offer on it. ticket: ticketOf() in offerModel.js. */
function Tracking({ store, photo, product, money, ticket: t }) {
  const price = Number(product.price) || 0;
  return (
    <>
      <Bar />
      <div className="tr">
        <header>{store.name}</header>
        <h3>{t.head}</h3>
        <p>Order #1002</p>
        <ol className={`p${t.at}`}><li /><li /><li /><li /></ol>
        <div className="it">{photo ? <img src={photo} alt="" /> : null}<span><b>{product.title}</b>{price ? `${money(price)}, cash on delivery` : 'Cash on delivery'}</span></div>
        <div className={`tk-o${t.open ? ' is-open' : ''}`}>
          <span className="gi"><Icon name={t.open ? 'gift' : 'lock'} /></span><b>{t.big}</b><span>{t.on}</span>
          <div className="cu">{t.open ? <><em>{t.code}</em><small>Use it by {t.last}</small></> : <small>{t.when}</small>}</div>
        </div>
      </div>
    </>
  );
}

/** What the customer sees. `words` null: the AI is writing them. link: the words of the email's link, when it has its own.
 *  given: this photo (or null for none) instead of the product's. */
export function Phone({ m, way, words, store, product, money, off, ticket, link, photo: given }) {
  const [today] = useState(() => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^(\w+) /, '$1, '));
  const shown = { ...store, letter: (store.name || 'S').trim().charAt(0).toUpperCase() };
  const w = m.ways.whatsapp;
  const image = product && product.imageUrl;
  const photo = given !== undefined ? given : way === 'whatsapp' ? (w.photo ? image : w.imageUrl) : hasPhoto(m) ? image : null;
  return (
    <div className={`fo${off ? ' is-no' : ''}`} role="img" aria-label={`What your customer sees: ${words ? [words.title, words.body].filter(Boolean).join('. ') : 'being written'}`}>
      <div className="sc" aria-hidden="true">
        {way === 'push' ? <Notification store={shown} words={words} photo={photo} today={today} /> : null}
        {way === 'whatsapp' ? <WhatsApp store={shown} words={words} photo={photo} buttons={w.buttons} /> : null}
        {way === 'email' ? <Email m={m} store={shown} words={words} photo={photo} product={product} money={money} link={link} /> : null}
        {ticket ? <Tracking store={shown} photo={photo} product={product} money={money} ticket={ticket} /> : null}
      </div>
    </div>
  );
}

const LIMIT = { push: { title: 65, body: 160 }, email: { title: 90, body: 1200 }, alert: { title: 90, body: 400 }, whatsapp: { body: 900 } };

/** The words of one message on one way. draft: { title, body }. */
export function Fields({ m, way, draft, fields, onChange }) {
  const at = useRef({ key: 'body', from: null, to: null }); // where the cursor was, so a field lands there
  const boxes = { title: useRef(null), body: useRef(null) };
  const max = way === 'email' && isAlert(m) ? LIMIT.alert : LIMIT[way];
  const keep = (key) => (e) => { at.current = { key, from: e.target.selectionStart, to: e.target.selectionEnd }; };
  const add = (token) => {
    const key = way === 'whatsapp' ? 'body' : at.current.key;
    const text = draft[key];
    const from = at.current.from == null || at.current.key !== key ? text.length : at.current.from;
    const to = at.current.from == null || at.current.key !== key ? text.length : at.current.to;
    const before = text.slice(0, from);
    const put = `${before && !/\s$/.test(before) ? ' ' : ''}${token}`;
    onChange({ ...draft, [key]: `${before}${put}${text.slice(to)}` });
    const end = from + put.length;
    at.current = { key, from: end, to: end };
    requestAnimationFrame(() => { const el = boxes[key].current; if (el) { el.focus(); el.setSelectionRange(end, end); } });
  };
  const bind = (key) => ({ ref: boxes[key], value: draft[key], maxLength: max[key], onSelect: keep(key), onChange: (e) => { keep(key)(e); onChange({ ...draft, [key]: e.target.value }); } });
  return (
    <>
      {way === 'whatsapp' ? null : <label>{way === 'email' ? 'Subject' : 'Title'}<input type="text" {...bind('title')} /></label>}
      <label>Message<textarea rows={way === 'whatsapp' ? 9 : way === 'email' ? 6 : 3} {...bind('body')} /></label>
      {fields && fields.length ? <div className="tk">{fields.map((f) => <button type="button" key={f.token} onClick={() => add(f.token)}>{f.name}</button>)}</div> : null}
    </>
  );
}

export function Chart({ chart, money }) {
  const name = chart.count ? 'Sent each day' : 'Earned each day';
  if (!chart.top) {
    return (
      <div className="ch is-gh">
        <h2>{name}</h2>
        <ol aria-hidden="true">{[18, 30, 24, 40, 34, 52, 44, 38, 60, 48, 66, 54, 72, 62, 80, 68, 58, 76, 88, 74, 92].map((h, i) => <li key={i}><i style={{ height: `${h}%` }} /></li>)}</ol>
        <b>{chart.count ? 'Your first message shows here' : 'Your first order shows here'}</b>
      </div>
    );
  }
  return (
    <div className="ch">
      <h2>{name}</h2>
      <ol>
        {chart.bars.map((h, i) => (
          <li key={i} className={h ? '' : 'z'}><i style={{ height: `${h}%` }} /><span>{`${chart.count ? `${chart.values[i]} sent` : money(chart.values[i])} · ${i + 1} ${chart.month}`}</span></li>
        ))}
      </ol>
      <p><span>1 {chart.month}</span>{chart.bars.length > 1 ? <span>{chart.bars.length} {chart.month}</span> : null}</p>
    </div>
  );
}

/** How often one customer may hear from the store. */
export function Limits({ limits, phone, onSave }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lm" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <button type="button" className="lm-b" aria-expanded={open} onClick={() => setOpen(!open)}>
        {phone ? <span>Limit per customer</span> : null}
        <b>{phone ? (open ? '' : `${limits.perDay} a day`) : `Max ${limits.perDay} a day per customer`}</b>
      </button>
      {open ? (
        <>
          {phone ? null : <div className="lm-x" onClick={() => setOpen(false)} />}
          <div className="lm-p">
            <label>Messages<Choice label="Messages" value={String(limits.perDay)} list={perChoices(limits.perDay, 'day')} onChange={(v) => onSave({ perDay: Number(v) })} /></label>
            <label>Offers<Choice label="Offers" value={String(limits.offers)} list={perChoices(limits.offers, 'week')} onChange={(v) => onSave({ offers: Number(v) })} /></label>
            <label>Quiet time<Choice label="Quiet time" value={quietKey(limits.quiet)} list={quietChoices(limits.quiet)} onChange={(v) => { const [start, end] = v.split('-').map(Number); onSave({ quiet: { start, end } }); }} /></label>
            <label>Order updates<Choice label="Order updates" value={limits.orderUpdates} list={[['always', 'Always go out'], ['count', 'Count as messages']]} onChange={(v) => onSave({ orderUpdates: v })} /></label>
          </div>
        </>
      ) : null}
    </div>
  );
}

/** `way` is set on a platform's own tab. */
export const Timing = ({ m, way, onChange }) => (
  <Choice label={`${m.name}: when it goes out`} list={timeChoices(m.timing, way)}
    value={m.timing.when === 'after' ? String(m.timing.minutes) : way === 'whatsapp' ? String(WHATSAPP_WAIT) : 'best'}
    onChange={(v) => onChange(v === 'best' ? { when: 'best', minutes: m.timing.minutes } : { when: 'after', minutes: Number(v) })} />
);
