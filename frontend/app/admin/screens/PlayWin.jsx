'use client';

import InlineStyle from '../../components/InlineStyle';
import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import ThemeBlockSetup from '../components/ThemeBlockSetup';
import { seenLabel } from '../components/CodButtonSetup';
import { addProductBlockUrl } from '../../../lib/themeEditor';
import { useCurrency } from '../components/money';
import { shopMoney } from './BackInStock';
import PlayWinPreview, { ITEMS, topPercent, GAMES, gameInfo, isLuck, luckWord, isCards, cardLevelsOf, cardSmallOf, skillSeconds, isFly, flyPrizesOf, flyTop, isTruck, truckPrizesOf, isPop, popPrizesOf } from './PlayWinPreview';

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

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const CODE_DAYS = [1, 3, 7, 14, 30];
const PLAYS = [1, 2, 3, 5, 10];
const MAX_LEVELS = 3;

/** One line per prize level for the section summary: "150 → 5% · 250 → 7% · 350 → 10%". */
/** Phase 83g — ready-made game colours: [hex, name]. Text on the game picks black or white by itself. */
export const SWATCHES = [
  ['#F5C518', 'Yellow'], ['#FF8A00', 'Orange'], ['#E11D48', 'Red'], ['#EC4899', 'Pink'],
  ['#8B5CF6', 'Purple'], ['#2563EB', 'Blue'], ['#10B981', 'Green'], ['#111111', 'Black'], // SWATCH: a seller colour choice, not admin chrome
];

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
 * "Play & win": on/off, the game's look (falling item, colour, strip words), prize levels, code days and plays
 * per day, where it shows (theme block), this month's results and a live preview.
 */
export default function PlayWinScreen({ shop }) {
  const currency = useCurrency();
  const [data, setData] = useState(null); // { allowed, planName, stats, limits }
  const [settings, setSettings] = useState(null);
  const [savedJson, setSavedJson] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [section, setSection] = useState('');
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

  if (loadError) return <p style={ui.error} role="alert">{loadError}</p>;
  if (!settings) return <p style={ui.muted}>Loading…</p>;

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
  const top = cards ? cl.hard : fly ? flyTop(fl) : truck ? tp.warehouse : popG ? pp.six : topPercent(settings.prizes);
  const themeHref = addProductBlockUrl(shop, 'play-win');
  const itemName = (ITEMS.find(([k]) => k === settings.item) || ITEMS[0])[2];
  const luck = isLuck(settings.game);
  const gInfo = gameInfo(settings.game);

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
  async function save() {
    if (problem) { setError(problem); setSection('prizes'); return; }
    setSaving(true);
    setError('');
    try {
      const clean = { ...settings, prizes: [...settings.prizes].sort((a, b) => a.minScore - b.minScore), cardLevels: cl, cardSmall: cs, flyPrizes: [...fl].sort((a, b) => a.gaps - b.gaps), truckPrizes: tp, popPrizes: pp };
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
  function openSection(id) {
    setSection(section === id ? '' : id);
    setMode(id === 'prizes' ? 'prize' : id === 'look' ? 'strip' : id === 'game' ? 'game' : mode);
  }

  const sections = [
    { id: 'game', icon: 'game', title: 'Choose a game', summary: `${gInfo[2]} · ${cards ? 'harder levels win more' : fly ? 'more gaps win more' : truck ? 'further along wins more' : popG ? 'more products win more' : luck ? `every ${luckWord(settings.game).noun} wins` : `${skillSeconds(settings.game)}-second skill game`}` },
    { id: 'look', icon: 'game', title: 'Game look', summary: `${itemName} · ${settings.accentColor} · “${settings.buttonText}” button` },
    { id: 'prizes', icon: 'gift', title: 'Prizes', summary: `${cards ? cardsSummary(cl, cs) : fly ? flySummary(fl) : truck ? truckSummary(tp) : popG ? popSummary(pp) : prizeSummary(settings.prizes, luck)} · code works ${settings.codeDays} day${settings.codeDays === 1 ? '' : 's'}` },
    { id: 'live', icon: 'pin', title: 'Where it shows', summary: 'Product page, under the price' },
  ];

  const body = {
    game: (
      <div role="group" aria-label="Game">
        <p className="pw-help" style={{ margin: '0 0 10px' }}>Pick the game shoppers play. You can change it any time; the prizes stay the same.</p>
        <div className="pw-games" role="radiogroup" aria-label="Games">
          {GAMES.map(([k, emoji, title, line, kind]) => (
            <button key={k} type="button" role="radio" aria-checked={(settings.game || 'catch') === k} data-testid={`pw-game-${k}`} onClick={() => { set({ game: k }); setMode('game'); }}>
              <span className="pw-gameemoji" aria-hidden="true">{emoji}</span>
              <span className="pw-gametext"><b>{title}</b><small>{line}</small><em>{kind === 'luck' ? 'Luck' : 'Skill'}</em></span>
            </button>
          ))}
        </div>
      </div>
    ),
    look: (
      <div role="group" aria-label="Game look">
        <div style={ui.field}>
          <span>What you sell</span>
          <span style={ui.hint}>Shoppers catch the photo of the product they are looking at. This name goes in the words (“Catch the saree”) and its picture is used only if a product has no photo.</span>
          <div className="pw-items" role="radiogroup" aria-label="What you sell">
            {ITEMS.map(([k, emoji, label]) => (
              <button key={k} type="button" role="radio" aria-checked={settings.item === k} onClick={() => set({ item: k })}>
                <span aria-hidden="true">{emoji}</span>{label}
              </button>
            ))}
          </div>
        </div>
        <div style={ui.field}>
          <span>Colour</span>
          {/* Phase 83g: ready-made colours — one click; the picker and hex stay for any other colour */}
          <div className="pw-swatches" role="radiogroup" aria-label="Ready-made colours">
            {SWATCHES.map(([hex, name]) => (
              <button key={hex} type="button" role="radio" aria-checked={String(settings.accentColor).toUpperCase() === hex} aria-label={name} title={name} onClick={() => set({ accentColor: hex })} style={{ background: hex }} />
            ))}
          </div>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="color" value={HEX_RE.test(settings.accentColor) ? settings.accentColor : '#F5C518'} onChange={(e) => set({ accentColor: e.target.value })} style={ui.color} aria-label="Colour picker" />
            <input type="text" maxLength={7} value={settings.accentColor} onChange={(e) => set({ accentColor: e.target.value })} style={{ ...ui.input, width: 96 }} aria-label="Colour hex" />
          </span>
        </div>
        <label style={ui.field}>Strip title
          <input type="text" maxLength={50} value={settings.title} onChange={(e) => set({ title: e.target.value })} style={ui.input} aria-label="Strip title" />
          <span style={ui.hint}>End it with “off” and we add your top prize, e.g. “Play & win extra {top}% off”.</span>
        </label>
        <label style={ui.field}>Button
          <input type="text" maxLength={20} value={settings.buttonText} onChange={(e) => set({ buttonText: e.target.value })} style={{ ...ui.input, maxWidth: 200 }} aria-label="Button text" />
        </label>
      </div>
    ),
    prizes: (
      <div role="group" aria-label="Prizes">
        {cards ? (<>
          <p className="pw-help" style={{ margin: '0 0 10px' }}>Shoppers pick a level, then follow the product card while the three cards shuffle. Finding it wins that level’s discount; the small card wins a little; the empty card wins nothing. Harder levels shuffle more and faster, so set a bigger discount for them.</p>
          <div className="pw-cardgrid" data-testid="pw-card-discounts">
            {[['easy', 'Easy', '5 swaps, slow'], ['normal', 'Normal', '7 swaps'], ['hard', 'Hard', '10 swaps, fast']].map(([k, label, hint]) => (
              <label key={k}>{label}<small>{hint}</small>
                <span><input type="number" min={1} max={limits.maxPercent} value={cl[k]} onChange={(e) => set({ cardLevels: { ...cl, [k]: Number(e.target.value) } })} style={{ ...ui.input, width: 70 }} aria-label={`${label} discount`} />%</span>
              </label>
            ))}
            <label>Small card<small>a little treat</small>
              <span><input type="number" min={1} max={limits.maxPercent} value={cs} onChange={(e) => set({ cardSmall: Number(e.target.value) })} style={{ ...ui.input, width: 70 }} aria-label="Small card discount" />%</span>
            </label>
          </div>
        </>) : popG ? (<>
          <p className="pw-help" style={{ margin: '0 0 10px' }}>Shoppers get 30 shots to pop 3 or more balls of a colour. Six balls hold your product; popping or dropping one picks it. The more products they pick, the bigger the discount.</p>
          <div className="pw-cardgrid" data-testid="pw-pop-levels">
            {[['two', '2 products', 'a good start'], ['four', '4 products', 'most of them'], ['six', 'All 6 products', 'every one']].map(([k, label, sub]) => (
              <label key={k}>{label}<small>{sub}</small>
                <span><input type="number" min={1} max={limits.maxPercent} value={pp[k]} onChange={(e) => set({ popPrizes: { ...pp, [k]: Number(e.target.value) } })} style={{ ...ui.input, width: 70 }} aria-label={`${label} discount`} />%</span>
              </label>
            ))}
          </div>
        </>) : truck ? (<>
          <p className="pw-help" style={{ margin: '0 0 10px' }}>Shoppers drive a truck with your product up the road, dodging cars and bikes. A crash keeps the discount of the last stop they passed.</p>
          <div className="pw-cardgrid" data-testid="pw-truck-stops">
            {[['first', 'First stop', 'a quarter of the road'], ['half', 'Half way', 'half the road'], ['warehouse', 'Warehouse', 'the end of the road']].map(([k, label, sub]) => (
              <label key={k}>{label}<small>{sub}</small>
                <span><input type="number" min={1} max={limits.maxPercent} value={tp[k]} onChange={(e) => set({ truckPrizes: { ...tp, [k]: Number(e.target.value) } })} style={{ ...ui.input, width: 70 }} aria-label={`${label} discount`} />%</span>
              </label>
            ))}
          </div>
        </>) : fly ? (<>
          <p className="pw-help" style={{ margin: '0 0 10px' }}>Shoppers tap to fly the bag through the gaps. It starts easy and gets a little harder. The more gaps they pass, the bigger the discount.</p>
          <div className="pw-levels" data-testid="pw-fly-levels">
            {fl.map((l, i) => (
              <div key={i} className="pw-level">
                <label>Gaps
                  <input type="number" min={1} max={FLY_MAX_GAPS} value={l.gaps} onChange={(e) => setFly(i, { gaps: Number(e.target.value) })} style={{ ...ui.input, width: 80 }} aria-label={`Level ${i + 1} gaps`} />
                </label>
                <span className="pw-arrow" aria-hidden="true">→</span>
                <label>Extra off
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <input type="number" min={1} max={limits.maxPercent} value={l.percent} onChange={(e) => setFly(i, { percent: Number(e.target.value) })} style={{ ...ui.input, width: 70 }} aria-label={`Level ${i + 1} discount`} />%
                  </span>
                </label>
                {fl.length > 1 && <button type="button" className="pw-remove" onClick={() => removeFly(i)} aria-label={`Remove level ${i + 1}`}>Remove</button>}
              </div>
            ))}
          </div>
          {fl.length < FLY_MAX_LEVELS && <button type="button" className="pw-link" onClick={addFly}>+ Add a level</button>}
        </>) : (<>
        <p className="pw-help" style={{ margin: '0 0 10px' }}>{luck
          ? `Every ${luckWord(settings.game).noun} wins one of these. The smallest discount comes up most often, the biggest rarely (with 3 levels: about 6 in 10, 3 in 10 and 1 in 10).`
          : `Shoppers score 10 per ${settings.game === 'tap' ? 'product tapped' : 'item'}, 30 per star, and lose 20 per bomb in ${skillSeconds(settings.game)} seconds (up to ${limits.maxScore}). The highest level they reach wins.`}</p>
        <div className="pw-levels">
          {settings.prizes.map((p, i) => (
            <div key={i} className="pw-level">
              {!luck && (<>
              <label>Score
                <input type="number" min={1} max={limits.maxScore} value={p.minScore} onChange={(e) => setPrize(i, { minScore: Number(e.target.value) })} style={{ ...ui.input, width: 90 }} aria-label={`Level ${i + 1} score`} />
              </label>
              <span className="pw-arrow" aria-hidden="true">→</span>
              </>)}
              <label>Extra off
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input type="number" min={1} max={limits.maxPercent} value={p.percent} onChange={(e) => setPrize(i, { percent: Number(e.target.value) })} style={{ ...ui.input, width: 70 }} aria-label={`Level ${i + 1} discount`} />%
                </span>
              </label>
              {settings.prizes.length > 1 && (
                <button type="button" className="pw-remove" onClick={() => removeLevel(i)} aria-label={`Remove level ${i + 1}`}>Remove</button>
              )}
            </div>
          ))}
        </div>
        {settings.prizes.length < MAX_LEVELS && <button type="button" className="pw-link" onClick={addLevel}>+ Add a level</button>}
        </>)}
        {problem && <p style={{ ...ui.error, margin: '8px 0 0' }} role="alert">{problem}</p>}
        <div className="pw-row">
          <label style={ui.field}>Code works for
            <select value={settings.codeDays} onChange={(e) => set({ codeDays: Number(e.target.value) })} style={{ ...ui.input, maxWidth: 160 }} aria-label="Code works for">
              {CODE_DAYS.map((d) => <option key={d} value={d}>{d} day{d === 1 ? '' : 's'}</option>)}
            </select>
          </label>
          <label style={ui.field}>Plays per shopper per day
            <select value={settings.playsPerDay} onChange={(e) => set({ playsPerDay: Number(e.target.value) })} style={{ ...ui.input, maxWidth: 160 }} aria-label="Plays per day">
              {PLAYS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
        </div>
        <p style={ui.tip}>Each code works once, and one email gets one code a month. The code is meant for paying online, but Shopify also accepts it if a shopper picks Cash on Delivery at checkout. Results show both separately.</p>
      </div>
    ),
    live: (
      <ThemeBlockSetup shop={shop} handle="play-win" blockName="Play & win" place="under the price" whenLive="Shoppers see the strip once Play & win is turned on and saved." />
    ),
  };

  const results = (
    <ResultsCard report={report} days={days} onDays={setDays} currency={currency} />
  );

  return (
    <div style={ui.page}>
      <InlineStyle css={CSS} />
      <div className={`pw-layout${enabled && allowed ? '' : ' is-off'}`}>
        <div className="pw-main">
          {dirty && (
            <div className="pw-unsaved" role="region" aria-label="Unsaved changes">
              <span className="pw-unsavedtext">Unsaved changes</span>
              {error && <span className="pw-unsavederr" role="alert">{error}</span>}
              <span style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="pw-discard" onClick={discard} disabled={saving}>Discard</button>
                <button type="button" onClick={save} disabled={saving} style={ui.saveLight}>{saving ? 'Saving…' : 'Save'}</button>
              </span>
            </div>
          )}
          <header className="pw-head">
            <div style={{ minWidth: 0 }}>
              <div className="pw-titlerow">
                <h1 className="pw-h1">Play & win</h1>
                <span className={`pw-badge${enabled ? ' is-on' : ''}`}>{enabled ? 'On' : 'Off'}</span>
                {!dirty && message && <span style={ui.ok} role="status">✓ {message}</span>}
              </div>
              <p className="pw-sub">{popG ? 'A bubble game on your product page. The more of your products shoppers pick by popping balls, the bigger the extra discount for paying online; the code goes into their cart by itself.' : truck ? 'A driving game on your product page. The further the truck gets with your product, the bigger the extra discount for paying online; the code goes into their cart by itself.' : fly ? 'A tap-to-fly game on your product page. The more gaps shoppers pass, the bigger the extra discount for paying online; the code goes into their cart by itself.' : luck ? `A quick ${luckWord(settings.game).long} on your product page. Every ${luckWord(settings.game).noun} wins an extra discount for paying online, after the shopper leaves their email.` : `A ${skillSeconds(settings.game)}-second game on your product page. Shoppers win an extra discount for paying online and leave their email.`}</p>
            </div>
            {allowed && (
              <label className="pw-switchwrap">
                <span>Show on store</span>
                <button type="button" role="switch" aria-checked={enabled} aria-label="Turn on Play & win" onClick={() => set({ enabled: !enabled })} style={{ ...ui.toggle, background: enabled ? '#29845A' : '#B5B5B5' }}>
                  <span style={{ ...ui.knob, transform: enabled ? 'translateX(14px)' : 'translateX(0)' }} />
                </button>
              </label>
            )}
          </header>

          {!allowed ? (
            <section style={ui.offCard} aria-label="Play & win is not in your plan">
              <span style={ui.offIcon} aria-hidden="true">🎮</span>
              <p style={ui.offTitle}>Play & win is included in the {data.upgradePlanName || 'All-in-one'} plan</p>
              <p style={ui.offText}>You are on the {data.planName || 'Free'} plan. Switch to add the game to your product page.</p>
              <a href={`/admin/plans?shop=${encodeURIComponent(shop)}`} style={{ ...ui.save, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>See plan</a>
            </section>
          ) : !enabled ? (
            <section style={ui.offCard} aria-label="Play & win is off">
              <span style={ui.offIcon} aria-hidden="true">🎮</span>
              <p style={ui.offTitle}>Play & win is off</p>
              <p style={ui.offText}>Turn it on to show a “Play & win” strip on your product pages, choose the prizes and see a live preview.</p>
              <button type="button" style={ui.save} onClick={() => set({ enabled: true })}>Turn on Play & win</button>
            </section>
          ) : (<>
            <section style={ui.card} aria-label="Setup checklist">
              <h2 className="pw-cardtitle">Set up in 3 steps</h2>
              <ol className="pw-checks">
                <li className="is-done"><span className="pw-mark" aria-hidden="true">✓</span><span className="pw-checklabel">Turn on Play & win<span className="pw-sr"> (done)</span></span></li>
                <li className="is-done"><span className="pw-mark" aria-hidden="true">✓</span><span className="pw-checklabel">Choose the prizes<span className="pw-sr"> (done)</span><span className="pw-help">{cards ? cardsSummary(cl, cs) : fly ? flySummary(fl) : truck ? truckSummary(tp) : popG ? popSummary(pp) : prizeSummary(settings.prizes, luck)}. Change them in “Prizes”.</span></span></li>
                <li className={data.seenAt ? 'is-done' : ''}>
                  <span className="pw-mark" aria-hidden="true">{data.seenAt ? '✓' : 3}</span>
                  <span className="pw-checklabel">Add Play & win to your product page{data.seenAt ? <span className="pw-sr"> (done)</span> : null}<span className="pw-help">{data.seenAt ? `On your store · seen ${seenLabel(data.seenAt)}.` : 'Do this once in your theme editor, then click Save there. The tick comes when the page is next opened.'}</span></span>
                  {themeHref && !data.seenAt && <a href={themeHref} target="_blank" rel="noreferrer" className="pw-checkbtn">Add to product page ↗</a>}
                </li>
              </ol>
            </section>
            <section style={{ ...ui.card, padding: 0 }} aria-label="Settings">
              {sections.map((s) => {
                const open = section === s.id;
                return (
                  <div key={s.id} className={`pw-section${open ? ' is-open' : ''}`}>
                    <button type="button" className="pw-sectionhead" aria-expanded={open} aria-label={s.title} onClick={() => openSection(s.id)}>
                      <span className="pw-sectionicon" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{ICONS[s.icon]}</svg>
                      </span>
                      <span className="pw-sectioncopy">
                        <span className="pw-sectiontitle">{s.title}</span>
                        <span className="pw-sectionsummary">{s.summary}</span>
                      </span>
                      <span className="pw-sectionaction">{open ? 'Close' : 'Edit'}</span>
                    </button>
                    {open && <div className="pw-sectionbody">{body[s.id]}</div>}
                  </div>
                );
              })}
            </section>
          </>)}

          {allowed && results}
        </div>
        {enabled && allowed && (
          <aside className="pw-side">
            <PlayWinPreview
              settings={settings}
              mode={mode}
              shopName={String(shop).split('.')[0]}
              toolbar={(
                <div className="pw-modes" role="group" aria-label="What shoppers see">
                  {[['strip', 'Strip'], ['game', 'Game'], ['prize', 'Prize']].map(([m, l]) => (
                    <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>{l}</button>
                  ))}
                </div>
              )}
            />
          </aside>
        )}
      </div>
    </div>
  );
}

/** "3 Dec" from "2026-12-03" (the store's day), without time-zone shifts. */
export function dayLabel(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  if (!y || !m || !d) return String(ymd);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Results: period chips, totals, per prize level and day by day (days with activity, newest first). */
export function ResultsCard({ report, days, onDays, currency }) {
  const ready = report && !report.failed;
  const t = ready ? report.totals : {};
  const byPrize = ready ? report.byPrize : [];
  const online = byPrize.reduce((s, l) => s + l.paidOnline, 0);
  const cod = byPrize.reduce((s, l) => s + l.usedWithCod, 0);
  const active = ready ? report.byDay.filter((d) => d.plays || d.codesGiven || d.orders) : [];
  const dash = (v) => (ready ? v : '—');
  return (
    <section style={ui.card} aria-label="Results">
      <div className="pw-resultshead">
        <h2 className="pw-cardtitle">Results</h2>
        <div className="pw-modes" role="group" aria-label="Period">
          {[7, 14, 30].map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => onDays(d)}>{d} days</button>
          ))}
        </div>
      </div>
      {report && report.failed && <p style={{ ...ui.error, margin: '10px 0 0' }} role="alert">Could not load the results.</p>}
      <div className="pw-stats">
        <Stat label="Plays" value={dash(t.plays)} sub={ready ? `${t.players} player${t.players === 1 ? '' : 's'}` : ''} />
        <Stat label="Codes given" value={dash(t.codesGiven)} sub={ready ? `${t.wins} winning round${t.wins === 1 ? '' : 's'}` : ''} />
        <Stat label="Orders with a code" value={dash(t.orders)} sub={ready ? `${online} paid online · ${cod} COD` : ''} />
        <Stat label="Sales" value={ready ? shopMoney(t.revenue || 0, currency) : '—'} />
      </div>
      {ready && (
        <>
          <p className="pw-sublabel">By prize</p>
          {byPrize.length === 0 ? (
            <p style={ui.tip}>No codes given in the last {days} days yet.</p>
          ) : (
            <div className="pw-tablewrap">
              <table className="pw-table" aria-label="Results by prize">
                <thead><tr><th>Prize</th><th>Codes given</th><th>Used</th><th>Paid online</th><th>COD</th><th>Sales</th></tr></thead>
                <tbody>
                  {byPrize.map((l) => (
                    <tr key={l.percent}>
                      <td>{l.percent}% off</td>
                      <td>{l.codesGiven}</td>
                      <td>{l.used}{l.codesGiven ? <span className="pw-opt">{Math.round((l.used / l.codesGiven) * 100)}%</span> : null}</td>
                      <td>{l.paidOnline}</td>
                      <td>{l.usedWithCod}</td>
                      <td>{shopMoney(l.revenue, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="pw-sublabel">Day by day</p>
          {active.length === 0 ? (
            <p style={ui.tip}>No plays in the last {days} days yet. Once shoppers play, each day shows here.</p>
          ) : (
            <div className="pw-tablewrap">
              <table className="pw-table" aria-label="Results day by day">
                <thead><tr><th>Day</th><th>Plays</th><th>Players</th><th>Wins</th><th>Codes</th><th>Orders</th><th>Sales</th></tr></thead>
                <tbody>
                  {active.map((d) => (
                    <tr key={d.date}>
                      <td>{dayLabel(d.date)}</td>
                      <td>{d.plays}</td>
                      <td>{d.players}</td>
                      <td>{d.wins}</td>
                      <td>{d.codesGiven}</td>
                      <td>{d.orders}</td>
                      <td>{shopMoney(d.revenue, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="pw-help" style={{ marginTop: 8 }}>Days are in your store’s time zone. Orders count on the day they were placed.</p>
        </>
      )}
    </section>
  );
}

function Stat({ label, value, sub }) {
  return (
    <div style={ui.stat}>
      <span style={ui.statLabel}>{label}</span>
      <span style={ui.statValue}>{value}</span>
      {sub ? <span style={ui.hint}>{sub}</span> : null}
    </div>
  );
}

const ICONS = {
  game: <><rect x="2" y="7" width="20" height="11" rx="4" /><path d="M7 11v3M5.5 12.5h3M15 12h.01M18 13h.01" /></>,
  gift: <><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13M19 12v9H5v-9M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" /></>,
  pin: <><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>,
};

const CSS = `
.pw-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.85fr);gap:20px;align-items:start}
.pw-layout.is-off{grid-template-columns:minmax(0,1fr)}
.pw-main{display:flex;flex-direction:column;gap:16px;min-width:0;padding-bottom:40px}
.pw-side{position:sticky;top:16px;min-width:0}
.pw-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:4px 2px 0}
.pw-titlerow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.pw-h1{font-size:20px;line-height:28px;font-weight:650;margin:0;color:#303030}
.pw-sub,.pw-help{font-size:13px;line-height:20px;color:#616161;margin:2px 0 0;display:block;font-weight:450}
.pw-badge{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:8px;background:#E3E3E3;color:#303030;font-size:12px;font-weight:550}
.pw-badge.is-on{background:#CDFEE1;color:#0C5132}
.pw-switchwrap{display:inline-flex;align-items:center;gap:10px;font-size:13px;color:#303030;flex-shrink:0;margin-top:4px;cursor:pointer}
.pw-cardtitle{font-size:14px;line-height:20px;font-weight:650;margin:0;color:#303030}
.pw-opt{font-weight:400;color:#8A8A8A;margin-left:4px;font-size:12px}
.pw-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.pw-unsaved{position:sticky;top:8px;z-index:5;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 12px 10px 16px;border-radius:12px;background:#1A1A1A;color:#fff;box-shadow:0 4px 12px rgba(0,0,0,.18)}
.pw-unsavedtext{font-size:13px;font-weight:600;flex:1}
.pw-unsavederr{font-size:13px;color:#FEC1B5;flex-basis:100%;order:3}
.pw-discard{height:32px;padding:0 12px;border-radius:8px;border:1px solid #4A4A4A;background:transparent;color:#fff;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit}
.pw-checks{list-style:none;margin:12px 0 0;padding:0}
.pw-checks li{display:flex;align-items:center;gap:12px;padding:8px 0;border-top:1px solid #F1F1F1}
.pw-checks li:first-child{border-top:0}
.pw-mark{width:24px;height:24px;border-radius:50%;border:1.5px solid #B5B5B5;color:#616161;font-size:12px;font-weight:650;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.pw-checks li.is-done .pw-mark{border-color:#0C5132;background:#CDFEE1;color:#0C5132}
.pw-checks li.is-done .pw-checklabel{color:#616161}
.pw-checklabel{flex:1;min-width:0;font-size:13px;line-height:20px;font-weight:550;color:#303030}
.pw-checkbtn{height:30px;display:inline-flex;align-items:center;padding:0 12px;border-radius:8px;background:#303030;color:#fff;font-size:13px;font-weight:550;text-decoration:none;white-space:nowrap}
.pw-section{border-top:1px solid #EBEBEB}
.pw-section:first-child{border-top:0}
.pw-sectionhead{display:flex;align-items:center;gap:12px;width:100%;padding:14px 16px;border:0;background:transparent;text-align:left;cursor:pointer;font-family:inherit;border-radius:12px}
.pw-sectionhead:hover{background:#FAFAFA}
.pw-sectionhead:focus-visible,.pw-items button:focus-visible,.pw-modes button:focus-visible{outline:2px solid #005BD3;outline-offset:1px}
.pw-sectionicon{width:32px;height:32px;border-radius:8px;background:#F1F1F1;color:#4A4A4A;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.pw-section.is-open .pw-sectionicon{background:#303030;color:#fff}
.pw-sectioncopy{display:flex;flex-direction:column;flex:1;min-width:0}
.pw-sectiontitle{font-size:14px;line-height:20px;font-weight:650;color:#303030}
.pw-sectionsummary{font-size:13px;line-height:20px;color:#616161;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pw-sectionaction{font-size:13px;font-weight:550;color:#303030;flex-shrink:0;height:30px;display:inline-flex;align-items:center;padding:0 12px;border-radius:8px;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3;background:#fff}
.pw-section.is-open .pw-sectionaction{box-shadow:none;background:transparent;color:#616161}
.pw-sectionbody{padding:0 16px 16px 60px}
.pw-items{display:flex;flex-wrap:wrap;gap:8px}
.pw-cardgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;margin:0 0 4px}
.pw-cardgrid label{display:flex;flex-direction:column;gap:3px;font-size:13px;font-weight:550;color:#303030;padding:10px 12px;border:1px solid #EBEBEB;border-radius:10px}
.pw-cardgrid small{font-size:12px;font-weight:400;color:#616161}
.pw-cardgrid span{display:inline-flex;align-items:center;gap:6px;margin-top:4px}
.pw-swatches{display:flex;gap:8px;flex-wrap:wrap;margin:2px 0 4px}
.pw-swatches button{width:32px;height:32px;border-radius:8px;border:1px solid rgba(0,0,0,.15);cursor:pointer;padding:0;box-shadow:0 1px 0 rgba(0,0,0,.08)}
.pw-swatches button[aria-checked="true"]{box-shadow:0 0 0 2px #fff,0 0 0 4px #303030}
.pw-swatches button:focus-visible{outline:2px solid #005BD3;outline-offset:3px}
.pw-games{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
.pw-games button{display:flex;gap:10px;align-items:flex-start;text-align:left;padding:12px;border-radius:10px;border:1px solid #D4D4D4;background:#fff;color:#303030;cursor:pointer;font-family:inherit}
.pw-games button[aria-checked="true"]{border-color:#303030;box-shadow:0 0 0 1px #303030;background:#F7F7F7}
.pw-games button:focus-visible{outline:2px solid #005BD3;outline-offset:1px}
.pw-gameemoji{font-size:24px;line-height:1}
.pw-gametext{display:flex;flex-direction:column;gap:3px;min-width:0}
.pw-gametext b{font-size:13.5px;font-weight:650}
.pw-gametext small{font-size:12.5px;color:#616161;line-height:1.4}
.pw-gametext em{align-self:flex-start;font-style:normal;font-size:11px;font-weight:550;color:#303030;background:#E3E3E3;border-radius:6px;padding:1px 6px}
.pw-items button{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border-radius:8px;border:1px solid #D4D4D4;background:#fff;color:#303030;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit}
.pw-items button[aria-checked=true]{border-color:#303030;box-shadow:inset 0 0 0 1px #303030;background:#F7F7F7}
.pw-levels{display:flex;flex-direction:column;gap:8px}
.pw-level{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;padding:10px 12px;border:1px solid #EBEBEB;border-radius:10px}
.pw-level label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#616161}
.pw-arrow{padding-bottom:8px;color:#8A8A8A}
.pw-remove,.pw-link{background:none;border:0;padding:0;color:#2C6ECB;font-size:13px;font-weight:500;cursor:pointer;font-family:inherit}
.pw-remove{margin-left:auto;padding-bottom:9px;color:#8E1F0B}
.pw-link{margin-top:10px}
.pw-row{display:flex;gap:16px 24px;flex-wrap:wrap;margin-top:16px}
.pw-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:12px}
.pw-resultshead{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.pw-sublabel{font-size:12px;font-weight:650;color:#616161;margin:18px 0 8px}
.pw-tablewrap{overflow-x:auto}
.pw-table{width:100%;border-collapse:collapse;font-size:13px}
.pw-table th{text-align:left;padding:8px 6px;font-size:11px;color:#616161;font-weight:600;letter-spacing:.06em;text-transform:uppercase;border-bottom:1px solid #E3E3E3;white-space:nowrap}
.pw-table td{padding:8px 6px;border-bottom:1px solid #F1F1F1;white-space:nowrap}
.pw-table tbody tr:hover td{background:#FAFAFA}
.pw-modes{display:inline-flex;background:#F1F1F1;border-radius:8px;padding:2px}
.pw-modes button{background:transparent;color:#616161;border:0;border-radius:6px;padding:0 12px;height:28px;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit}
.pw-modes button[aria-pressed=true]{background:#fff;color:#303030;box-shadow:0 1px 0 rgba(26,26,26,.07),0 0 0 1px #E3E3E3}
@media (max-width:1100px){.pw-layout{grid-template-columns:minmax(0,1fr)}.pw-side{position:static}}
@media (max-width:640px){.pw-sectionbody{padding:0 12px 14px}.pw-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.pw-checks li{flex-wrap:wrap}.pw-checklabel{flex-basis:calc(100% - 40px)}.pw-checks .pw-checkbtn{margin-left:36px}.pw-head{flex-direction:column}}
`;

const ui = {
  page: { fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'San Francisco', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif", WebkitFontSmoothing: 'antialiased', color: '#303030', maxWidth: 1280, margin: '0 auto', padding: '16px 16px 0' },
  card: { background: '#fff', borderRadius: 12, padding: 16, boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)' },
  muted: { fontSize: 13, color: '#616161', margin: '16px' },
  hint: { fontSize: 12, color: '#616161', fontWeight: 400 },
  field: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: '#303030', fontWeight: 500, marginBottom: 16 },
  input: { height: 36, padding: '0 10px', border: '1px solid #D4D4D4', borderRadius: 8, fontSize: 14, width: '100%', maxWidth: 420, background: '#fff', color: '#303030', fontFamily: 'inherit' },
  color: { width: 36, height: 36, border: '1px solid #D1D5DB', borderRadius: 6, padding: 2 },
  tip: { fontSize: 12.5, color: '#616161', background: '#F7F7F7', borderRadius: 8, padding: '8px 12px', margin: '4px 0 0' },
  stat: { display: 'flex', flexDirection: 'column', gap: 2, background: '#F7F7F7', borderRadius: 10, padding: '10px 12px' },
  statLabel: { fontSize: 12, color: '#616161' },
  statValue: { fontSize: 20, fontWeight: 600, color: '#303030' },
  offCard: { background: '#fff', borderRadius: 12, boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 0 0 1px rgba(0,0,0,.06)', padding: '32px 24px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 },
  offIcon: { width: 44, height: 44, borderRadius: 12, background: '#F1F1F1', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22 },
  offTitle: { fontSize: 16, fontWeight: 600, margin: 0, color: '#303030' },
  offText: { fontSize: 13.5, color: '#616161', margin: '0 0 6px', maxWidth: 440, lineHeight: 1.5 },
  save: { background: '#303030', color: '#fff', border: 'none', borderRadius: 8, height: 32, padding: '0 16px', fontWeight: 550, fontSize: 13, fontFamily: 'inherit', cursor: 'pointer' },
  saveLight: { background: '#fff', color: '#1A1A1A', border: 'none', borderRadius: 8, height: 32, padding: '0 16px', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' },
  ok: { fontSize: 13, color: '#0C5132' },
  error: { fontSize: 13, color: '#DC2626' },
  toggle: { position: 'relative', display: 'inline-flex', alignItems: 'center', width: 32, height: 18, borderRadius: 9, border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0 },
  knob: { position: 'absolute', left: 2, width: 14, height: 14, background: '#fff', borderRadius: '50%', transition: 'transform 0.15s', boxShadow: '0 1px 2px rgba(0,0,0,.2)' },
};
