'use client';

import { chartOf } from './model';
import {
  FIELDS, LOOK, STEPS, buttonsOf, fillOffer, fullName, goesOut, ideaName, isOpenAt, nameOf, openIdeas, openStep, placesOf, samplesOf,
  sentenceOf, shownProduct, startsWith, summaryOf, ticketOf, whyOf, wordsOf,
} from './offerModel';
import { Chart, Choice, Fields, Icon, Phone, Switch } from './parts';

// Every piece gets the same `x`: { of (useOffers), page, messages, nums, product, money, size, phone, isNew, linked, connect, link, guard, ask, barred }.

/** The store's offers, then what its own orders suggest. */
export function OfferList({ x }) {
  const { of, phone, money, isNew, nums, size } = x;
  const { offers, days } = of.data;
  const ideas = openIdeas(of.data.ideas, offers);
  const now = offers.find((o) => o.id === of.row) || offers[0];
  const chart = !phone && offers.length < (size === 'big' ? 7 : 5)
    ? chartOf({ ...nums, days: days.map((d) => ({ ...d, id: 'offer', sent: 0 })) }, [{ id: 'offer' }], 'event', 'offer') : null;
  return (
    <>
      {offers.length && !isNew ? <div className="hd"><span>Offer</span><span>Got it</span><span>Waiting</span><span>Used</span><span>Earned</span></div> : null}
      {offers.length ? (
        <ul className="ofl">
          {offers.map((o) => {
            const { big, after } = nameOf(o, money);
            const isNow = !phone && now && o.id === now.id;
            const n = o.numbers;
            return (
              <li key={o.id} className={`ro c-offer${isNow ? ' is-now' : ''}${o.enabled ? '' : ' is-off'}`}>
                <div className="rw">
                  <span className="ic"><Icon name="gift" />{o.buy.image ? <img src={o.buy.image} alt="" /> : null}</span>
                  <button type="button" className="nm" aria-pressed={isNow} onClick={() => (phone ? of.open(o, o.id) : of.setRow(o.id))}>{phone ? <>{big}<small>After {after}</small></> : `${big} after ${after}`}</button>
                  <span className="co">{n.got}</span><span className="co">{n.waiting}</span><span className="co">{n.used}</span>
                  <span className={`vl${o.isNew ? ' is-q' : ''}`}>{o.isNew ? 'New' : money(n.earned)}</span>
                  <Switch on={o.enabled} label={fullName(o, money)} onChange={(on) => of.turn(o, on)} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      <h2 className="of-t">{ideas.some((i) => i.why) ? 'Ideas from your last 60 days of orders' : 'Ideas to start with'}</h2>
      <ul className="of-i">
        {ideas.map((i) => {
          const [icon, tone] = LOOK[i.id];
          const why = whyOf(i);
          return (
            <li key={i.id} className={`ro ${tone}`}>
              <div className="rw">
                <span className="ic"><Icon name={icon} /></span>
                <button type="button" className="nm" onClick={() => of.open(i.offer, null)}>{ideaName(i)}{phone && why ? <small>{why}</small> : null}</button>
                {phone ? null : <span className="wy">{why}</span>}<Icon name="next" />
              </div>
            </li>
          );
        })}
      </ul>
      {chart ? <Chart chart={chart} money={money} /> : null}
    </>
  );
}

/** The phone with one step of an offer in it. */
function Shown({ x, o, step, place, draft, off }) {
  const { of, page, messages, product, money } = x;
  const item = shownProduct(o, product);
  const ticket = place === 'track' ? ticketOf(o, step, money) : null;
  const found = ticket ? null : wordsOf(o, step, place, { texts: of.data, messages });
  // WhatsApp's own order messages bring their own samples (order number, total).
  const samples = { ...(found && found.order ? Object.fromEntries(Object.entries(found.order.ways.whatsapp.examples || {}).map(([k, v]) => [k.toLowerCase(), v])) : {}), 'store name': page.store.name, ...samplesOf(o, { money, product: item }) };
  const words = ticket ? { title: ticket.head, body: `${ticket.big} ${ticket.on}` } : { title: fillOffer((draft || found).title, samples), body: fillOffer((draft || found).body, samples) };
  const m = { id: 'offer', ways: { whatsapp: { photo: true, buttons: ticket ? [] : buttonsOf(o, step, found) } } };
  return <Phone m={m} way={place} words={words} store={page.store} product={item} money={money} off={off} ticket={ticket} link={isOpenAt(o, step) ? 'Use my offer' : 'Track your order'} />;
}

export function OfferPlaces({ x }) {
  const { of, page } = x;
  const { step, place } = of;
  return (
    <div className="pc" role="group" aria-label="Where they see it">
      {placesOf(step, page.whatsapp.available).map(([id, name]) => <button type="button" key={id} className={id === place ? 'on' : ''} aria-pressed={id === place} onClick={() => of.setPlace(id)}><i className="rd" />{name}</button>)}
    </div>
  );
}

/** "Email me a test" and "Edit message" (WhatsApp's words are the ones Meta approved, the tracking page has none). */
export function OfferButtons({ x, cls = ['bt is-g', 'bt is-w'] }) {
  const { of, linked, connect, link } = x;
  return (
    <>
      <button type="button" className={cls[0]} disabled={of.busy} onClick={of.test}>{of.tested ? 'Test sent' : 'Email me a test'}</button>
      {of.kept ? <button type="button" className={cls[1]} onClick={() => of.setDraft({ title: of.kept.title, body: of.kept.body })}>Edit message</button> : null}
      {of.place === 'whatsapp' && !linked ? <button type="button" className={cls[1]} disabled={connect.busy} onClick={link}>Connect WhatsApp</button> : null}
    </>
  );
}

/** The offer being written, on a phone. */
export const OfferPhone = ({ x }) => {
  const { of } = x;
  return <Shown x={x} o={of.make.now} step={of.step} place={of.place} draft={of.draft} off={of.make.now.off.includes(STEPS[of.step].key)} />;
};

/** The dark side: the offer picked in the list, or the one being written. */
export function OfferSide({ x }) {
  const { of, money, guard } = x;
  if (of.make) {
    return (
      <div className={`dk is-mk is-${of.place}`}>
        <div className="dl">{of.draft ? null : <OfferPlaces x={x} />}</div>
        <OfferPhone x={x} />
        {of.draft ? null : <OfferButtons x={x} />}
      </div>
    );
  }
  const { offers, ideas } = of.data;
  const saved = offers.find((o) => o.id === of.row) || offers[0];
  const o = saved || ideas[0].offer;
  const n = saved && saved.numbers;
  const why = saved ? '' : whyOf(ideas[0]);
  const [says, text] = saved ? (saved.enabled ? ['Running', startsWith(o)] : ['Stopped', 'Nobody new gets it']) : why ? ['From your orders', why] : ['Your first offer', fullName(o, money)];
  return (
    <div className="dk is-track">
      <div className="dl">
        {saved && !saved.isNew ? (
          <dl className="nu">
            <div><dt>Got it</dt><dd>{n.got}</dd></div><div><dt>Waiting</dt><dd>{n.waiting}</dd></div>
            <div><dt>Used</dt><dd>{n.used}</dd></div><div className="gr"><dt>Earned</dt><dd>{money(n.earned)}</dd></div>
          </dl>
        ) : <p className="go-w"><small>{says}</small>{text}</p>}
      </div>
      <Shown x={x} o={o} step={2} place="track" off={!!saved && !saved.enabled} />
      <button type="button" className="bt is-w" onClick={guard(() => of.open(o, saved ? saved.id : null))}>{saved ? 'Open offer' : 'Create offer'}</button>
    </div>
  );
}

/** "When a customer buys …, give …": every underlined part is a choice. */
export function Sentence({ x }) {
  const { of, money } = x;
  const s = sentenceOf(of.make.now, money, of.data.currency);
  const part = (key, label) => <Choice label={label} value={s[key].value} list={s[key].list} onChange={(v) => of.set(key, v)} />;
  return (
    <p className="of-s">When a customer buys <span>{part('buy', 'What they buy')},</span> give {part('give', 'What they get')} <span>{part('target', 'On what')}.</span> It opens {part('opens', 'When it opens')} and ends {part('days', 'How long it lasts')} later.</p>
  );
}

/** The six messages from the order to the last day, and what they add up to. */
export function Steps({ x }) {
  const { of, messages, linked, product, money } = x;
  const o = of.make.now;
  const saved = of.make.id ? of.data.offers.find((y) => y.id === of.make.id) : null;
  const counted = !!saved && !saved.isNew;
  const at = openStep(o);
  const when = goesOut(o);
  const samples = samplesOf(o, { money, product: shownProduct(o, product) });
  const sum = summaryOf(o, { messages, linked, currency: of.data.currency });
  return (
    <>
      <div className={`of-m${counted ? ' has-q' : ''}`}>
        <div className="of-h"><span>Message</span><span>Goes out</span><span>Customer reads</span>{counted ? <span>Sent</span> : null}</div>
        <ol className="of-l">
          {STEPS.map((s, i) => (
            <li key={s.key} className={`${i >= at ? 'c-offer' : 'c-done'}${i === of.step ? ' is-now' : ''}${o.off.includes(s.key) ? ' is-off' : ''}`}>
              <span className="ic"><Icon name={s.icon} /></span>
              <button type="button" className="nm" aria-pressed={i === of.step} onClick={() => of.go(i)}>{s.name}</button>
              {i === at ? <em>Offer opens</em> : null}
              <span className="sr">{when[i][0]}</span><span className="gl">{when[i][1]}</span>
              <span className="rd-t">{fillOffer(wordsOf(o, i, 'push', { texts: of.data, messages: [] }).body, samples)}</span>
              {counted ? <span className="ct">{saved.sent[s.key] || 0}</span> : null}
              <Switch on={!o.off.includes(s.key)} label={s.name} onChange={() => of.flip(s.key)} />
            </li>
          ))}
        </ol>
      </div>
      <dl className="of-n">
        <div><dt>{sum.count}</dt><dd>{sum.span}</dd></div>
        {sum.cost ? <div><dt>{sum.cost}</dt><dd>per customer on WhatsApp</dd></div> : null}
        <div><dt>Stops</dt><dd>once it’s used or refunded</dd></div>
      </dl>
    </>
  );
}

export const OfferError = ({ of }) => (of.refused ? <p className="er" role="alert">{of.refused}</p> : null);

export const OfferFields = ({ x }) => {
  const { of } = x;
  return <Fields m={{ id: 'offer' }} way={of.place} draft={of.draft} fields={FIELDS(of.make.now, of.step)} onChange={of.setDraft} />;
};

/** Back and Start offer, or Cancel and Done while words change, or the question before leaving. A running offer is saved in
 *  Shopify's bar (phase 193), so only Back stands here. */
export function OfferFoot({ x, cls }) {
  const { of, guard, ask, barred } = x;
  if (ask) return <div className={`${cls} is-q`}>{ask}</div>;
  if (of.draft) {
    return (
      <div className={cls}>
        <button type="button" className="bt is-l" onClick={() => of.setDraft(null)}>Cancel</button>
        <button type="button" className="bt" disabled={!of.wordsReady} onClick={of.keepWords}>Done</button>
      </div>
    );
  }
  return (
    <div className={cls}>
      <button type="button" className="bt is-l" onClick={guard(of.reset)}>Back</button>
      {barred ? null : <button type="button" className="bt" disabled={of.busy || (!!of.make.id && of.unchanged)} onClick={of.save}>{of.make.id ? 'Save' : 'Start offer'}</button>}
    </div>
  );
}

/** The left side on a computer. */
export function OfferDesk({ x }) {
  const { of } = x;
  if (!of.make) return <OfferList x={x} />;
  if (of.draft) {
    return <div className="fd"><h2>{STEPS[of.step].name}<small>{of.place === 'push' ? 'Notification' : 'Email'}</small></h2><OfferFields x={x} /><OfferFoot x={x} cls="ft" /></div>;
  }
  return <div className="of"><Sentence x={x} /><Steps x={x} /><OfferError of={of} /><OfferFoot x={x} cls="ft" /></div>;
}

/** The sheet on a phone. */
export const sheetName = ({ of, money }) => (of.draft ? STEPS[of.step].name : of.make.id ? fullName(of.make.was, money) : 'New offer');
export function OfferSheet({ x }) {
  const { of } = x;
  return (
    <>
      <div className="sh-c">
        <div className={`dk is-mk is-${of.place}${of.draft ? ' is-ed' : ''}`}><OfferPhone x={x} /></div>
        {of.draft ? <div className="fd"><OfferFields x={x} /></div> : (
          <><Sentence x={x} /><OfferPlaces x={x} /><div className="of-b"><OfferButtons x={x} cls={['cn', 'cn']} /></div><Steps x={x} /></>
        )}
        <OfferError of={of} />
      </div>
      <OfferFoot x={x} cls="sh-f" />
    </>
  );
}
