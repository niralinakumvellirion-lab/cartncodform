'use client';

import { Fragment, useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { addProductBlockUrl } from '../../../lib/themeEditor';
import { useStoreProduct } from '../../../lib/storeProduct';
import InlineStyle from '../../components/InlineStyle';
import { seenLabel } from '../components/CodButtonSetup';
import { useCurrency, useMoney } from '../components/money';
import { Button, Empty, Field, Icon, Loading, Note, Numbers, Page, Section, Seg, Side } from '../look';
import { shopMoney } from './BackInStock';
import { AddToPage, Choices, Colour, Dots, Line, OnPage, OnStore, Percent, SaveFoot, States, WidgetStyle, useStoreFace } from './widgetParts';
import PlayWinPreview, { ITEMS, topPercent, GAMES, isLuck, luckWord, isCards, cardLevelsOf, cardSmallOf, skillSeconds, isFly, flyPrizesOf, flyTop, isTruck, truckPrizesOf, isPop, popPrizesOf } from './PlayWinPreview';

/** Phase 83d — same checks as the server for the card game's discounts. '' = fine. */
export function cardsProblem(levels, small, maxPercent = 30) {
  const v = [levels.easy, levels.normal, levels.hard, small].map(Number);
  if (!v.every((n) => Number.isInteger(n) && n >= 1 && n <= maxPercent)) return `Card discounts must be 1 to ${maxPercent}%.`;
  if (!(v[0] < v[1] && v[1] < v[2])) return 'Harder levels need a bigger discount: Easy < Normal < Hard.';
  if (!(v[3] < v[0])) return 'The small card must be less than the Easy discount.';
  return '';
}
/** Phase 99 — same checks as the server for Fly the bag levels. '' = fine. */
export const FLY_MAX_LEVELS = 4;
export const FLY_MAX_GAPS = 50;
export function flyProblem(levels, maxPercent = 30) {
  if (!levels.length || levels.length > FLY_MAX_LEVELS) return `Add 1 to ${FLY_MAX_LEVELS} levels.`;
  if (!levels.every((l) => Number.isInteger(l.gaps) && l.gaps >= 1 && l.gaps <= FLY_MAX_GAPS)) return `Gaps must be 1 to ${FLY_MAX_GAPS}.`;
  if (!levels.every((l) => Number.isInteger(l.percent) && l.percent >= 1 && l.percent <= maxPercent)) return `Discounts must be 1 to ${maxPercent}%.`;
  const sorted = [...levels].sort((a, b) => a.gaps - b.gaps);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].gaps === sorted[i - 1].gaps) return 'Each level needs a different number of gaps.';
    if (sorted[i].percent <= sorted[i - 1].percent) return 'More gaps must give a bigger discount.';
  }
  return '';
}
export const flySummary = (levels) => [...levels].sort((a, b) => a.gaps - b.gaps).map((l) => `${l.gaps} gaps → ${l.percent}%`).join(' · ');
/** Phase 113 — same checks as the server for Deliver the order. '' = fine. */
export function truckProblem(t, maxPercent = 30) {
  const v = [t.first, t.half, t.warehouse];
  if (!v.every((p) => Number.isInteger(p) && p >= 1 && p <= maxPercent)) return `Discounts must be 1 to ${maxPercent}%.`;
  if (!(t.first < t.half && t.half < t.warehouse)) return 'Further along must give more: First stop < Half way < Warehouse.';
  return '';
}
/** Phase 114 — same checks as the server for Pop & pick. '' = fine. */
export function popProblem(t, maxPercent = 30) {
  if (![t.two, t.four, t.six].every((p) => Number.isInteger(p) && p >= 1 && p <= maxPercent)) return `Discounts must be 1 to ${maxPercent}%.`;
  if (!(t.two < t.four && t.four < t.six)) return 'More products must give more: 2 < 4 < 6 products.';
  return '';
}
export const popSummary = (t) => `2 products ${t.two}% · 4 products ${t.four}% · all 6 ${t.six}%`;
export const truckSummary = (t) => `First stop ${t.first}% · Half way ${t.half}% · Warehouse ${t.warehouse}%`;
export const cardsSummary = (l, sm) => `Easy ${l.easy}% · Normal ${l.normal}% · Hard ${l.hard}% · small card ${sm}%`;

const CODE_DAYS = [1, 3, 7, 14, 30];
const PLAYS = [1, 2, 3, 5, 10];
const MAX_LEVELS = 3;

/** Phase 83g — ready-made game colours: [hex, name]. Text on the game picks black or white by itself. */
export const SWATCHES = [
  ['#F5C518', 'Yellow'], ['#FF8A00', 'Orange'], ['#E11D48', 'Red'], ['#EC4899', 'Pink'],
  ['#8B5CF6', 'Purple'], ['#2563EB', 'Blue'], ['#10B981', 'Green'], ['#111111', 'Black'], // SWATCH: a seller colour choice, not admin chrome
];

/** One line per prize level: "150 → 5% · 250 → 7% · 350 → 10%". */
export function prizeSummary(prizes, luck = false) {
  // Phase 83a: luck games have no score — list the discounts, smallest (most often) first.
  if (luck) return (prizes || []).map((p) => `${p.percent}%`).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).join(', ') + ' off';
  return (prizes || []).map((p) => `${p.minScore} pts → ${p.percent}%`).join(' · ');
}

/** Same checks as the server, so the seller sees the problem before saving. '' = fine. */
export function prizeProblem(prizes, maxScore = 600, maxPercent = 30) {
  const list = prizes || [];
  if (list.length < 1 || list.length > MAX_LEVELS) return 'Add 1 to 3 prize levels.';
  for (const p of list) {
    const s = Number(p.minScore);
    const v = Number(p.percent);
    if (!Number.isInteger(s) || s < 1 || s > maxScore) return `Scores must be 1 to ${maxScore}.`;
    if (!Number.isInteger(v) || v < 1 || v > maxPercent) return `Discounts must be 1 to ${maxPercent}%.`;
  }
  const sorted = [...list].sort((a, b) => a.minScore - b.minScore);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].minScore === sorted[i - 1].minScore) return 'Each prize level needs a different score.';
    if (sorted[i].percent <= sorted[i - 1].percent) return 'A higher score must give a bigger discount.';
  }
  return '';
}

/**
 * "Play & win": on/off, which game, its look (what falls, colour, words), prizes with code days and plays per day,
 * the results, and the game itself to play on the dark side.
 */
export default function PlayWinScreen({ shop }) {
  const currency = useCurrency();
  const money = useMoney();
  const product = useStoreProduct(shop);
  const store = useStoreFace(shop);
  const [data, setData] = useState(null); // { allowed, planName, stats, limits }
  const [settings, setSettings] = useState(null);
  const [savedJson, setSavedJson] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState('game'); // game · look · prizes · results
  const [mode, setMode] = useState('strip');
  const [days, setDays] = useState(14);
  const [report, setReport] = useState(null); // null = loading · { failed } · the report

  useEffect(() => {
    if (!shop) return;
    apiGet(`/api/play-win/${shop}`)
      .then((d) => { setData(d); setSettings(d.settings); setSavedJson(JSON.stringify(d.settings)); })
      .catch((e) => setLoadError(e.message || 'Could not load Play & win'));
  }, [shop]);

  useEffect(() => {
    if (!shop) return;
    setReport(null);
    apiGet(`/api/play-win/${shop}/report?days=${days}`)
      .then((r) => setReport(r))
      .catch(() => setReport({ failed: true }));
  }, [shop, days]);

  if (loadError) return <Page title="Play & win" note={<Note bad>{loadError}</Note>}><Empty title="Nothing to show" /></Page>;
  if (!settings) return <Page title="Play & win"><Loading /></Page>;

  const limits = data.limits || { maxScore: 600, maxPercent: 30 };
  const enabled = !!settings.enabled;
  const allowed = data.allowed !== false;
  const dirty = savedJson !== '' && JSON.stringify(settings) !== savedJson;
  const cards = isCards(settings.game);
  const cl = cardLevelsOf(settings);
  const cs = cardSmallOf(settings);
  const fly = isFly(settings.game);
  const fl = flyPrizesOf(settings);
  const truck = isTruck(settings.game);
  const tp = truckPrizesOf(settings);
  const popG = isPop(settings.game);
  const pp = popPrizesOf(settings);
  const problem = cards ? cardsProblem(cl, cs, limits.maxPercent) : fly ? flyProblem(fl, limits.maxPercent) : truck ? truckProblem(tp, limits.maxPercent) : popG ? popProblem(pp, limits.maxPercent) : prizeProblem(settings.prizes, limits.maxScore, limits.maxPercent);
  const themeHref = addProductBlockUrl(shop, 'play-win');
  const luck = isLuck(settings.game);
  const top = cards ? cl.hard : fly ? flyTop(fl) : truck ? tp.warehouse : popG ? pp.six : topPercent(settings.prizes);
  const seen = seenLabel(data.seenAt);

  function set(patch) {
    setSettings((s) => ({ ...s, ...patch }));
    setMessage('');
  }
  function setPrize(i, patch) {
    set({ prizes: settings.prizes.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
  }
  function addLevel() {
    const last = settings.prizes[settings.prizes.length - 1] || { minScore: 100, percent: 4 };
    set({ prizes: [...settings.prizes, { minScore: Math.min(limits.maxScore, last.minScore + 100), percent: Math.min(limits.maxPercent, last.percent + 3) }] });
  }
  function removeLevel(i) {
    set({ prizes: settings.prizes.filter((_, j) => j !== i) });
  }
  function setFly(i, patch) {
    set({ flyPrizes: fl.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  }
  function addFly() {
    const last = fl[fl.length - 1] || { gaps: 0, percent: 0 };
    set({ flyPrizes: [...fl, { gaps: Math.min(FLY_MAX_GAPS, last.gaps + 5), percent: Math.min(limits.maxPercent, last.percent + 5) }] });
  }
  function removeFly(i) {
    set({ flyPrizes: fl.filter((_, j) => j !== i) });
  }
  function discard() {
    setSettings(JSON.parse(savedJson));
    setError('');
    setMessage('');
  }
  async function save(next = settings) {
    if (problem) { setError(problem); setTab('prizes'); return; }
    setSaving(true);
    setError('');
    try {
      const clean = { ...next, prizes: [...next.prizes].sort((a, b) => a.minScore - b.minScore), cardLevels: cl, cardSmall: cs, flyPrizes: [...fl].sort((a, b) => a.gaps - b.gaps), truckPrizes: tp, popPrizes: pp };
      const d = await apiSend(`/api/play-win/${shop}`, 'PUT', clean);
      setData(d);
      setSettings(d.settings);
      setSavedJson(JSON.stringify(d.settings));
      setMessage('Saved');
    } catch (e) {
      setError(e.message || 'Could not save');
    } finally {
      setSaving(false);
    }
  }
  // The dark side follows the tab: the strip while you change its look, the game, the prize.
  function openTab(id) {
    setTab(id);
    setMode(id === 'prizes' ? 'prize' : id === 'look' ? 'strip' : id === 'game' ? 'game' : mode);
  }

  const game = (
    <ul role="radiogroup" aria-label="Games">
      {GAMES.map(([k, emoji, title, line, kind]) => {
        const on = (settings.game || 'catch') === k;
        return (
          <li key={k} role="none" className={`lo-ro${on ? ' is-now' : ''}`}>
            <button type="button" role="radio" aria-checked={on} data-testid={`pw-game-${k}`} className="lo-rw pw-ga" onClick={() => { set({ game: k }); setMode('game'); }}>
              <i className="wg-ro" />
              <span className="lo-sq" aria-hidden="true">{emoji}</span>
              <span className="lo-nm"><span>{title}</span><small>{line}</small></span>
              <span className="lo-co">{kind === 'luck' ? 'Luck' : 'Skill'}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  const look = (
    <div role="group" aria-label="Game look">
      <Section title="What you sell">
        <Choices label="What you sell" value={settings.item} onChange={(item) => set({ item })} list={ITEMS.map(([k, emoji, name]) => [k, name, emoji])} />
        <p className="lo-q pw-hi">In the game, shoppers see the photo of the product they are looking at. This picture is used when a product has none.</p>
      </Section>
      <Section title="Colour">
        <Dots label="Ready-made colours" list={SWATCHES} value={settings.accentColor} onChange={(accentColor) => set({ accentColor })} />
        <div className="pw-co"><Colour label="" value={settings.accentColor} fallback="#F5C518" onChange={(accentColor) => set({ accentColor })} /></div>
      </Section>
      <Section title="Words on the product page">
        <div className="lo-g">
          <Field label="Title" hint={/\boff$/i.test(String(settings.title || '').trim()) ? `Shows “extra ${top}% off”, your top prize` : ''}>
            <input type="text" className="lo-i" maxLength={50} value={settings.title} onChange={(e) => set({ title: e.target.value })} aria-label="Strip title" />
          </Field>
          <Field label="Button">
            <input type="text" className="lo-i" maxLength={20} value={settings.buttonText} onChange={(e) => set({ buttonText: e.target.value })} aria-label="Button text" />
          </Field>
        </div>
      </Section>
      {seen ? <Section><OnPage href={themeHref} when={seen} /></Section> : null}
    </div>
  );

  // Prizes with a fixed name (a card level, a stop, a number of products), or levels the seller adds and removes.
  const named = cards ? [['easy', 'Easy', '5 slow swaps'], ['normal', 'Normal', '7 swaps'], ['hard', 'Hard', '10 fast swaps']].map(([k, name, how]) => ({ name, how, value: cl[k], put: (v) => set({ cardLevels: { ...cl, [k]: v } }) }))
    .concat({ name: 'Small card', how: 'A little treat', value: cs, put: (v) => set({ cardSmall: v }) })
    : popG ? [['two', '2 products'], ['four', '4 products'], ['six', 'All 6 products']].map(([k, name]) => ({ name, value: pp[k], put: (v) => set({ popPrizes: { ...pp, [k]: v } }) }))
      : truck ? [['first', 'First stop', 'A quarter of the road'], ['half', 'Half way'], ['warehouse', 'Warehouse', 'The end of the road']].map(([k, name, how]) => ({ name, how, value: tp[k], put: (v) => set({ truckPrizes: { ...tp, [k]: v } }) }))
        : null;
  const levels = fly
    ? { unit: 'gaps', max: FLY_MAX_GAPS, most: FLY_MAX_LEVELS, add: addFly, remove: removeFly, list: fl.map((l, i) => ({ at: l.gaps, percent: l.percent, put: (patch) => setFly(i, patch) })) }
    : { unit: 'score', max: limits.maxScore, most: MAX_LEVELS, add: addLevel, remove: removeLevel, list: settings.prizes.map((p, i) => ({ at: p.minScore, percent: p.percent, put: (patch) => setPrize(i, patch) })) };
  const how = cards ? 'Shoppers pick a level and follow the product card while three cards shuffle. The empty card wins nothing.'
    : popG ? 'Shoppers get 30 shots. Six balls hold your product: popping or dropping one picks it.'
      : truck ? 'A crash keeps the discount of the last stop they passed.'
        : fly ? 'It starts easy and gets a little harder.'
          : luck ? `Every ${luckWord(settings.game).noun} wins one of these. The smallest discount comes up most often, the biggest rarely${settings.prizes.length === 3 ? ': about 6 in 10, 3 in 10 and 1 in 10' : ''}.`
            : `10 points per ${settings.game === 'tap' ? 'product tapped' : 'item'}, 30 per star, 20 less per bomb, in ${skillSeconds(settings.game)} seconds. The highest score reached wins.`;

  const prizes = (
    <div role="group" aria-label="Prizes">
      <Section title="Extra discount">
        <p className="lo-q pw-how">{how}</p>
        {named ? named.map((n) => <Line key={n.name} name={n.name} note={n.how}><Percent label={`${n.name} discount`} max={limits.maxPercent} value={n.value} onChange={n.put} /></Line>) : (
          <div className={`pw-lv${luck ? ' is-luck' : ''}`}>
            {levels.list.map((l, i) => (
              <Fragment key={i}>
                {luck ? <span>Prize {i + 1}</span> : (
                  <span className="pw-at">
                    {fly ? 'After' : 'From'}
                    <input type="number" className="lo-i" min={1} max={levels.max} value={l.at} aria-label={`Level ${i + 1} ${levels.unit}`} onChange={(e) => l.put(fly ? { gaps: Number(e.target.value) } : { minScore: Number(e.target.value) })} />
                    {fly ? 'gaps' : 'points'}
                  </span>
                )}
                <span className="pw-ar">wins</span>
                <Percent label={`Level ${i + 1} discount`} max={limits.maxPercent} value={l.percent} onChange={(percent) => l.put({ percent })} />
                {levels.list.length > 1 ? <button type="button" className="lo-xx" title="Remove" aria-label={`Remove level ${i + 1}`} onClick={() => levels.remove(i)}><Icon name="bin" /></button> : <span />}
              </Fragment>
            ))}
          </div>
        )}
        {problem ? <p className="lo-er pw-hi" role="alert">{problem}</p> : null}
        {!named && levels.list.length < levels.most ? <div className="pw-add"><Button kind="l" small onClick={levels.add}>Add a level</Button></div> : null}
      </Section>
      <Section title="Rules">
        <div className="lo-g">
          <Field label="Code works for">
            <select className="lo-i" value={settings.codeDays} onChange={(e) => set({ codeDays: Number(e.target.value) })} aria-label="Code works for">
              {CODE_DAYS.map((d) => <option key={d} value={d}>{d} day{d === 1 ? '' : 's'}</option>)}
            </select>
          </Field>
          <Field label="Plays per shopper per day">
            <select className="lo-i" value={settings.playsPerDay} onChange={(e) => set({ playsPerDay: Number(e.target.value) })} aria-label="Plays per day">
              {PLAYS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </Field>
        </div>
        <p className="lo-q pw-hi">Each code works once, and one email gets one code a month. It is meant for paying online, but Shopify also accepts it if a shopper picks Cash on Delivery at checkout. Results show both.</p>
      </Section>
    </div>
  );

  const results = <ResultsCard report={report} days={days} onDays={setDays} currency={currency} />;
  const played = !!(report && !report.failed && (report.byPrize.length || (report.totals && report.totals.plays)));

  return (
    <Page
      title="Play & win"
      beside={!dirty && message ? <span className="lo-ch is-ok" role="status">{message}</span> : null}
      right={allowed ? <OnStore name="Play & win" on={enabled} disabled={saving} onChange={(v) => save({ ...settings, enabled: v })} /> : null}
      note={enabled && allowed && !data.seenAt ? <AddToPage href={themeHref} what="Play & win" where="Put it under the price" quiet={dirty} />
        : !enabled && allowed && played ? <Note icon="gift"><b>Play & win is off.</b> {OFF}</Note> : null}
      tabs={enabled && allowed ? [
        { id: 'game', name: 'Game', icon: 'gift' },
        { id: 'look', name: 'Look', icon: 'look', tone: 'offer' },
        { id: 'prizes', name: 'Prizes', icon: 'price', tone: 'cart' },
        { id: 'results', name: 'Results', icon: 'done', tone: 'done' },
      ] : undefined}
      tab={tab} onTab={openTab}
      side={(
        <Side auto>
          <PlayWinPreview settings={settings} mode={mode} shopName={store.name} money={money} product={product}
            toolbar={<States label="What shoppers see" value={mode} list={[['strip', 'Product page'], ['game', 'Play it'], ['prize', 'Prize']]} onChange={setMode} />} />
        </Side>
      )}
    >
      <WidgetStyle />
      <InlineStyle css={CSS} />
      {!allowed ? (
        <Empty title={`Play & win is included in the ${data.upgradePlanName || 'All-in-one'} plan`} action={<Button href={`/admin/plans?shop=${encodeURIComponent(shop)}`}>See plan</Button>}>
          You are on the {data.planName || 'Free'} plan.
        </Empty>
      ) : !enabled ? (played ? results : <Empty title="Play & win is off">{OFF}</Empty>)
        : tab === 'look' ? look : tab === 'prizes' ? prizes : tab === 'results' ? results : game}
      <SaveFoot dirty={dirty} saving={saving} error={error === problem ? '' : error} onSave={() => save()} onDiscard={discard} />
    </Page>
  );
}

const OFF = 'Shoppers play a quick game on your product page, leave their email and win an extra discount for paying online.';

/** "3 Dec" from "2026-12-03" (the store's day), without time-zone shifts. */
export function dayLabel(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  if (!y || !m || !d) return String(ymd);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Results: the period, totals, per prize level and day by day (days with activity, newest first). */
export function ResultsCard({ report, days, onDays, currency }) {
  const ready = report && !report.failed;
  const t = ready ? report.totals : {};
  const byPrize = ready ? report.byPrize : [];
  const active = ready ? report.byDay.filter((d) => d.plays || d.codesGiven || d.orders) : [];
  const sum = (k) => byPrize.reduce((n, l) => n + l[k], 0);
  const rate = (used, given) => (given ? <small>{Math.round((used / given) * 100)}%</small> : null);
  return (
    <section className="pw-r" aria-label="Results">
      <div className="pw-pe"><Seg label="Period" value={days} onChange={onDays} list={[[7, '7 days'], [14, '14 days'], [30, '30 days']]} /></div>
      {report && report.failed ? <div className="pw-er"><Note bad>Could not load the results.</Note></div> : !ready ? <Loading label="Loading the results" /> : !byPrize.length && !active.length ? (
        <Empty title={`No plays in the last ${days} days`}>Once shoppers play, each day shows here.</Empty>
      ) : (
        <>
          <Numbers items={[
            { name: 'Plays', value: t.plays },
            { name: 'Shoppers', value: t.players },
            { name: 'Wins', value: t.wins },
            { name: 'Codes given', value: t.codesGiven },
            { name: 'Orders', value: t.orders },
            { name: 'Sales', value: shopMoney(t.revenue || 0, currency), good: t.revenue > 0 },
          ]} />
          <h2 className="lo-h pw-h">By prize</h2>
          {byPrize.length === 0 ? <p className="lo-q pw-no">No codes given in the last {days} days yet.</p> : (
            <table className="lo-t pw-t" aria-label="Results by prize">
              <thead><tr><th>Prize</th><th>Codes given</th><th>Used</th><th className="pw-x">Paid online</th><th className="pw-x">Cash on delivery</th><th className="is-r">Sales</th></tr></thead>
              <tbody>
                {byPrize.map((l) => (
                  <tr key={l.percent}>
                    <td>{l.percent}% off</td>
                    <td>{l.codesGiven}</td>
                    <td>{l.used}{rate(l.used, l.codesGiven)}</td>
                    <td className="pw-x">{l.paidOnline}</td>
                    <td className="pw-x">{l.usedWithCod}</td>
                    <td className="is-r">{shopMoney(l.revenue, currency)}</td>
                  </tr>
                ))}
                {byPrize.length > 1 ? (
                  <tr>
                    <td>All</td>
                    <td>{sum('codesGiven')}</td>
                    <td>{sum('used')}{rate(sum('used'), sum('codesGiven'))}</td>
                    <td className="pw-x">{sum('paidOnline')}</td>
                    <td className="pw-x">{sum('usedWithCod')}</td>
                    <td className="is-r"><b>{shopMoney(sum('revenue'), currency)}</b></td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          )}
          <h2 className="lo-h pw-h">Day by day</h2>
          {active.length === 0 ? <p className="lo-q pw-no">No plays in the last {days} days yet.</p> : (
            <table className="lo-t pw-t" aria-label="Results day by day">
              <thead><tr><th>Day</th><th>Plays</th><th className="pw-x">Shoppers</th><th className="pw-x">Wins</th><th>Codes</th><th>Orders</th><th className="is-r">Sales</th></tr></thead>
              <tbody>
                {active.map((d) => (
                  <tr key={d.date}>
                    <td>{dayLabel(d.date)}</td>
                    <td>{d.plays}</td>
                    <td className="pw-x">{d.players}</td>
                    <td className="pw-x">{d.wins}</td>
                    <td>{d.codesGiven}</td>
                    <td>{d.orders}</td>
                    <td className="is-r">{shopMoney(d.revenue, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}

const CSS = `
.pw-ga{width:100%;cursor:pointer}.pw-ga .lo-sq{font-size:17px}.pw-ga .lo-nm small{white-space:normal}.pw-ga .lo-nm{padding:6px 0}
.pw-hi{margin-top:12px!important}.pw-how{margin-bottom:10px!important}.pw-co{margin-top:12px;max-width:240px}
.pw-lv{display:grid;grid-template-columns:auto auto auto 1fr;justify-content:start;align-items:center;gap:10px 14px;font-weight:550;color:#1C1917}.pw-at{display:flex;align-items:center;gap:10px}.pw-at .lo-i{width:78px;text-align:right;appearance:textfield;-moz-appearance:textfield}.pw-at .lo-i::-webkit-inner-spin-button{display:none}
.pw-ar{color:#6B6560;font-weight:400}.pw-add{margin-top:14px}
.pw-pe{display:flex;justify-content:flex-end;padding:12px 12px 0}.pw-er{padding:12px}.pw-h{padding:0 12px;margin:14px 0 4px!important}.pw-no{padding:0 12px 12px!important}.pw-t{margin-bottom:12px}.pw-t small{margin-left:6px;font-size:13px;color:#6B6560}.pw-t td{font-variant-numeric:tabular-nums;white-space:nowrap}
@media (max-width:1619px){.pw-r .lo-nu{gap:14px 26px}.pw-t th,.pw-t td{padding-left:8px;padding-right:8px}.pw-t th:first-child,.pw-t td:first-child{padding-left:12px}.pw-t th:last-child,.pw-t td:last-child{padding-right:12px}}
@media (max-width:759px){.pw-x,.pw-ar{display:none}.pw-lv{grid-template-columns:1fr auto auto;gap:10px}.pw-at{gap:8px}.pw-at .lo-i{width:70px}}
`;
