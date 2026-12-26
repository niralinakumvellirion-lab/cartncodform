'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import InlineStyle from '../../components/InlineStyle';
import { displayFont, landingFont } from '../../components/landing/font';
import { apiGet } from '../../../lib/api';
import { adminHref } from '../components/EmptyState';
import PagesMenu from '../components/PagesMenu';
import { ShopifyBar, leaveFirst, useOpenTab, useShopifyBar } from '../look';
import { useMoney } from '../components/money';
import { NAV_GROUPS, visibleTabs } from '../components/navGroups';
import { LIST } from '../components/navStyles';
import useEmbedSetup from '../components/useEmbedSetup';
import { useWhatsAppConnect } from '../lib/useWhatsAppConnect';
import { WAYS, WHATSAPP_WAIT, chartOf, fill, firstRow, firstWay, iconOf, inTab, laterText, samplesFor, sells, sumOf, tabsOf, waysOf } from './model';
import { OfferDesk, OfferList, OfferSheet, OfferSide, sheetName } from './Offers';
import { Chart, Choice, Fields, Icon, Limits, Phone, Switch, Timing } from './parts';
import { AUTO_CSS } from './styles';
import useAutomation from './useAutomation';
import useOffers from './useOffers';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const PAGE = '/admin/automation';
const MESSAGES = NAV_GROUPS.find((g) => g.id === 'messages');

export const sizeOf = (width) => (width < 760 ? 'ph' : width < LIST ? 'slim' : width < 1620 ? 'lap' : 'big');
function useSize() {
  const [size, setSize] = useState('lap');
  useIsoLayoutEffect(() => {
    const look = () => setSize(sizeOf(window.innerWidth));
    look();
    window.addEventListener('resize', look);
    return () => window.removeEventListener('resize', look);
  }, []);
  return size;
}

/** One of the store's products with a photo: the preview shows it. */
function useProduct(shop) {
  const [product, setProduct] = useState(null);
  useEffect(() => {
    let live = true;
    apiGet(`/api/stores/${encodeURIComponent(shop)}/products?limit=30`)
      .then((list) => { if (live && Array.isArray(list)) setProduct(list.find((p) => p.imageUrl && String(p.status || 'active').toLowerCase() === 'active') || null); })
      .catch(() => {});
    return () => { live = false; };
  }, [shop]);
  return product;
}

/**
 * Automation (phase 184): every automatic message, by event or by platform, with the message itself on a phone.
 * Drawing approved by the user 2026-12-26; words and sums in model.js, data in useAutomation.js. The Offers tab
 * (phase 186) is in Offers.jsx; while it is open the last message stays picked behind it.
 */
export default function AutomationScreen({ shop }) {
  const size = useSize();
  const phone = size === 'ph';
  const router = useRouter();
  const money = useMoney();
  const product = useProduct(shop);
  const embed = useEmbedSetup(shop);
  const { page, numbers, failed, error, setError, load, saveMessage, savePage, write } = useAutomation(shop);

  const [month, setMonth] = useState('now');
  const [view, setView] = useState({ by: 'event', tab: 'cart', row: 'cart_abandon', way: 'push' });
  const [sheet, setSheet] = useState(false);
  const [draft, setDraft] = useState(null); // { title, body } while the words are being changed
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState('');
  const [leaving, setLeaving] = useState(null); // what to do after "Leave without saving?"
  const restore = useRef({}); // the ways that were on before a message was switched off

  const { by, tab, row } = view;
  const messages = useMemo(() => (page ? page.messages : []), [page]);
  const linked = !!page && page.whatsapp.connected;
  const rows = useMemo(() => inTab(messages, by, tab), [messages, by, tab]);
  const m = messages.find((x) => x.id === row) || rows[0];
  const offering = by === 'event' && tab === 'offer';
  const of = useOffers(shop, { active: offering, month, linked, onError: setError });
  const way = m && m.ways[view.way] ? view.way : m && firstWay(m);

  // ?event=cart_abandon opens that message.
  const opened = useRef(false);
  useEffect(() => {
    if (!page || opened.current) return;
    opened.current = true;
    const found = messages.find((x) => x.id === new URLSearchParams(window.location.search).get('event'));
    if (found) { setView({ by: 'event', tab: found.group, row: found.id, way: firstWay(found) }); setSheet(true); }
  }, [page, messages]);

  useEffect(() => { if (m && waysOf(m).some((w) => m.ways[w].ready === false)) write(m.id); }, [m, write]);
  useEffect(() => { if (month === 'last' && page && !numbers.last) load('last'); }, [month, page, numbers.last, load]);

  // WhatsApp: connected right here; whatever Meta still needs (a code) is on the WhatsApp page.
  const [signup, setSignup] = useState(null);
  const canLink = !!page && page.whatsapp.available && !linked;
  useEffect(() => {
    if (!canLink) return;
    apiGet(`/api/whatsapp-cloud/${encodeURIComponent(shop)}`).then((d) => setSignup((d && d.embeddedSignup) || null)).catch(() => {});
  }, [canLink, shop]);
  const connect = useWhatsAppConnect({
    shop, config: signup,
    onDone: async () => {
      const d = await load();
      if (d && d.whatsapp.connected) return;
      const now = await apiGet(`/api/whatsapp-cloud/${encodeURIComponent(shop)}`).catch(() => null);
      if (now && now.account && now.account.status !== 'connected') router.push(adminHref('/admin/whatsapp'));
    },
  });
  const link = () => (connect.ready ? connect.start() : leaveFirst(() => router.push(adminHref('/admin/whatsapp'))));

  // Changed words that are not saved: ask before leaving them, also when a link on the page is pressed.
  const now = m && m.ways[way];
  const kept = now ? { title: now.title, body: way === 'whatsapp' && now.latest ? now.latest : now.body } : null;
  const changed = offering ? of.changed : !!draft && !!kept && (draft.title !== kept.title || draft.body !== kept.body);
  // Phase 193: saving happens in Shopify's own bar, which also keeps the seller here. A new offer has "Start offer" instead.
  const shopifyBar = useShopifyBar();
  const barred = shopifyBar && (!offering || !!(of.make && of.make.id));
  const guard = (go) => () => (!changed ? go() : barred ? leaveFirst(go) : setLeaving(() => go));
  const stopEditing = () => { setDraft(null); setRefused(''); setLeaving(null); of.reset(); };
  useEffect(() => {
    if (!changed || barred) return undefined;
    const onLink = (e) => {
      const a = e.target.closest && e.target.closest('a[href^="/"]');
      if (!a || a.target || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaving(() => () => router.push(a.getAttribute('href')));
    };
    const onUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    document.addEventListener('click', onLink, true);
    window.addEventListener('beforeunload', onUnload);
    return () => { document.removeEventListener('click', onLink, true); window.removeEventListener('beforeunload', onUnload); };
  }, [changed, barred, router]);

  const closeSheet = guard(() => { stopEditing(); setSheet(false); });
  const closeRef = useRef(closeSheet);
  closeRef.current = closeSheet;
  const shown = phone && (offering ? !!of.make : sheet);
  const box = useRef(null);
  const tabsRow = useOpenTab(page && phone ? `${by} ${tab}` : '');
  useEffect(() => {
    if (!shown) return undefined;
    const back = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    if (box.current) box.current.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; if (back && back.focus) back.focus(); };
  }, [shown]);

  const head = (inside) => (
    <div className={`au is-${size} ${landingFont.className} ${displayFont.variable}${page && page.isNew ? ' is-new' : ''}${page && !page.enabled ? ' is-stop' : ''}`} style={{ '--body': landingFont.style && landingFont.style.fontFamily }}>
      <InlineStyle css={AUTO_CSS} />
      <div className="au-in">{inside}</div>
    </div>
  );
  const search = typeof window === 'undefined' ? '' : window.location.search;
  const title = phone || size === 'slim'
    ? <h1><PagesMenu label="Automation" group={MESSAGES.label} tabs={visibleTabs(MESSAGES, { whatsappAvailable: !!page && page.whatsapp.available })} current={PAGE} search={search} /></h1>
    : <h1>Automation</h1>;

  if (!page) {
    return head(
      <>
        <div className="au-top">{title}</div>
        {failed
          ? <div className="nx is-bad" role="alert"><Icon name="price" /><p>{failed}</p><button type="button" className="bt" onClick={() => load()}>Try again</button></div>
          : <div className="wt" role="status" aria-label="Loading your messages"><div className="wr" /><div className="wr" /><div className="wr" /></div>}
      </>
    );
  }

  const byEvent = by === 'event';
  const tabs = tabsOf(by, page.whatsapp.available);
  const at = Math.max(0, tabs.findIndex((t) => t.id === tab));
  const nums = numbers[month] || { of: {}, days: [], dayCount: 0, monthStart: numbers.now.monthStart };
  const mineOf = (x) => (byEvent ? waysOf(x) : [tab]);
  const usable = (x, w) => w !== 'whatsapp' || linked;
  const isOn = (x, w) => usable(x, w) && x.ways[w].on;
  const isNew = page.isNew;

  const openRow = (x, more = {}) => guard(() => { stopEditing(); setView((v) => ({ ...v, row: x.id, way: byEvent ? firstWay(x) : tab, ...more })); });
  const openTab = (next, id) => guard(() => {
    stopEditing();
    if (id === 'offer') { setView((v) => ({ ...v, by: next, tab: id })); return; }
    const first = firstRow(inTab(messages, next, id), next, id);
    if (first) setView({ by: next, tab: id, row: first.id, way: next === 'event' ? firstWay(first) : id });
  });

  // Switching a message on again brings back the ways it had; WhatsApp costs money, so it never comes on by itself.
  const turn = (x, mine, on) => {
    const possible = mine.filter((w) => usable(x, w));
    if (!on) restore.current[x.id] = possible.filter((w) => x.ways[w].on);
    const before = (restore.current[x.id] || []).filter((w) => possible.includes(w));
    const free = possible.filter((w) => w !== 'whatsapp');
    const to = on ? (before.length ? before : free.length ? free : possible) : possible.filter((w) => x.ways[w].on);
    if (!to.length) return;
    const ways = Object.fromEntries(to.map((w) => [w, on]));
    saveMessage(x, { ways }, (y) => ({ ...y, ways: Object.fromEntries(Object.entries(y.ways).map(([w, v]) => [w, w in ways ? { ...v, on } : v])) }));
  };
  const setTiming = (timing) => saveMessage(m, { timing }, (y) => ({ ...y, timing }));
  const edit = () => { setRefused(''); setDraft({ ...kept }); };
  const save = async () => {
    setSaving(true);
    const problem = await saveMessage(m, { words: { way, ...draft } });
    setSaving(false);
    setRefused(problem);
    if (!problem) stopEditing();
  };

  const editing = !!draft;
  const written = editing || now.ready !== false;
  const samples = samplesFor(m, way, { store: page.store, product, money, shop });
  const words = written ? { title: fill((draft || now).title, samples), body: fill((draft || now).body, samples) } : null;
  const n = sumOf(nums.of[m.id], [way]);
  const read = ((nums.of[m.id] || {}).whatsapp || {}).tapped || 0;
  const mine = mineOf(m);
  const choose = byEvent && waysOf(m).length > 1 && !editing;
  const joinFirst = way === 'whatsapp' && !linked;
  const many = rows.length > 5;
  const chart = rows.length < (size === 'big' ? 9 : 6) && !phone ? chartOf(nums, rows, by, tab) : null;

  const places = choose ? (
    <div className="pc" role="group" aria-label="Where they see it">
      {waysOf(m).map((w) => <button type="button" key={w} className={w === way ? 'on' : ''} aria-pressed={w === way} onClick={() => setView((v) => ({ ...v, way: w }))}><i className="rd" />{WAYS[w].name}</button>)}
    </div>
  ) : null;
  const stats = isNew ? <p className="go-w"><small>Goes out when</small>{m.says}</p> : (
    <dl className={`nu${way === 'whatsapp' || !sells(m, [way]) ? ' is-2' : ''}`}>
      <div><dt>Sent</dt><dd>{n.sent}</dd></div>
      <div><dt>{way === 'whatsapp' ? 'Read' : 'Tapped'}</dt><dd>{way === 'whatsapp' ? read : n.tapped}</dd></div>
      {sells(m, [way]) ? <><div><dt>Orders</dt><dd>{n.orders}</dd></div><div className="gr"><dt>Earned</dt><dd>{money(n.earned)}</dd></div></> : null}
    </dl>
  );
  const askLink = isNew && canLink && page.enabled; // the line on top has the Connect button
  const main = m.setup ? <Link className="bt is-w" href={adminHref(m.setup)}>Set up</Link>
    : joinFirst ? askLink ? null : <button type="button" className="bt is-w" disabled={connect.busy} onClick={link}>Connect WhatsApp</button>
      : editing || !written ? null : <button type="button" className="bt is-w" onClick={edit}>Edit message</button>;
  const preview = <Phone m={m} way={way} words={words} store={page.store} product={product} money={money} off={!joinFirst && !isOn(m, way)} />;

  const wa = m.ways.whatsapp;
  const news = !wa || !linked || !mine.includes('whatsapp') ? null
    : wa.checking ? 'Meta is checking your new words. Until then the old message goes out.'
      : wa.refused ? `Meta said no to your new words, so the old message goes out. ${wa.refused}`
        : wa.waiting ? 'Meta is checking this message. It goes out once they say yes, up to 24 hours.' : null;
  const wayLines = !byEvent || waysOf(m).length < 2 || m.setup ? [] : phone ? [way] : waysOf(m);
  const lines = (label) => (
    <ul className="sx">
      {(!isNew || m.timing) && !m.setup ? <li className="wh"><span>{label}</span>{m.timing ? <Timing m={m} way={phone || !byEvent ? way : null} onChange={setTiming} /> : null}</li> : null}
      {wayLines.map((w) => {
        const s = sumOf(nums.of[m.id], [w]);
        const paid = sells(m, [w]);
        return (
          <li key={w}>
            <span className="op"><Icon name={WAYS[w].icon} />{phone ? WAYS[w].send : WAYS[w].name}{w === 'whatsapp' && linked && !phone && m.timing && m.timing.when === 'best' ? <small>{laterText(WHATSAPP_WAIT)}</small> : null}</span>
            <span className="co">{s.sent}</span><span className="co">{w === 'whatsapp' ? '' : s.tapped}</span><span className="co">{paid ? s.orders : ''}</span><span className="co is-e">{paid ? money(s.earned) : ''}</span>
            {usable(m, w) ? <Switch on={m.ways[w].on} label={`${m.name}: ${WAYS[w].name}`} onChange={(on) => turn(m, [w], on)} />
              : <span className="wt-w">Not connected</span>}
          </li>
        );
      })}
      {news ? <li className="as">{news}</li> : null}
    </ul>
  );

  const list = (
    <ul className={many ? 'is-many' : ''}>
      {rows.map((x) => {
        const ways = mineOf(x);
        const on = ways.some((w) => isOn(x, w));
        const s = sumOf(nums.of[x.id], ways);
        const paid = sells(x, ways);
        const alone = ways.every((w) => !usable(x, w));
        const isNow = !phone && x.id === m.id;
        const open = isNow && (!isNew || (byEvent && ways.length > 1) || !!x.timing || !!news);
        return (
          <li key={x.id} className={`ro c-${x.group}${isNow ? ' is-now' : ''}${on || alone || x.setup ? '' : ' is-off'}`}>
            <div className="rw">
              <span className="ic"><Icon name={iconOf(x)} /></span>
              <button type="button" className="nm" aria-pressed={isNow} onClick={() => { openRow(x)(); if (phone) setSheet(true); }}>{x.name}</button>
              <span className="sy">{x.says}</span>
              {x.setup ? null : <><span className="co">{s.sent}</span><span className="co">{ways.length === 1 && ways[0] === 'whatsapp' ? '' : s.tapped}</span><span className="co">{paid ? s.orders : ''}</span>
              <span className={`vl${paid ? '' : ' is-q'}`}>{paid ? money(s.earned) : `${s.sent} sent`}</span></>}
              {x.setup ? <Link className="cn" href={adminHref(x.setup)}>Set up</Link>
                : alone ? <span className="wt-w">{byEvent ? 'Needs WhatsApp' : ''}</span>
                  : <Switch on={on} label={x.name} onChange={(to) => turn(x, ways, to)} />}
            </div>
            {open ? lines(m.timing && (isNew || size === 'slim') ? 'Timing' : `When ${m.says}`) : null}
          </li>
        );
      })}
    </ul>
  );

  const same = !editing || !changed || !draft.body.trim() || (way !== 'whatsapp' && !draft.title.trim());
  const fields = editing ? (
    <>
      <Fields m={m} way={way} draft={draft} fields={now.fields} onChange={(d) => { setDraft(d); setRefused(''); }} />
      {refused ? <p className="er" role="alert">{refused}</p> : null}
    </>
  ) : null;
  const ask = leaving ? (
    <>
      <p>Leave without saving?</p>
      <button type="button" className="bt is-l" onClick={() => { const go = leaving; stopEditing(); go(); }}>Leave</button>
      <button type="button" className="bt" onClick={() => setLeaving(null)}>Stay</button>
    </>
  ) : null;
  const foot = (cls) => (ask ? <div className={`${cls} is-q`}>{ask}</div> : barred && changed ? null : (
    <div className={cls}>
      <button type="button" className="bt is-l" disabled={saving} onClick={stopEditing}>Cancel</button>
      {barred ? null : <button type="button" className="bt" disabled={same || saving} onClick={save}>Save</button>}
    </div>
  ));
  const x = { of, page, messages, nums, product, money, size, phone, isNew, linked, connect, link, guard, ask, barred };
  const bar = offering
    ? <ShopifyBar open={barred && changed} saving={of.busy} disabled={of.wordsChanged && !of.wordsReady} onSave={of.save} onDiscard={of.undo} />
    : <ShopifyBar open={changed} saving={saving} disabled={same} onSave={save} onDiscard={stopEditing} />;

  // The one thing to do next, most important first.
  const problem = error || connect.err;
  const waiting = linked && messages.some((x) => x.ways.whatsapp && x.ways.whatsapp.waiting);
  const next = problem ? (
    <div className="nx is-bad" role="alert"><Icon name="price" /><p>{problem}</p>{error ? <button type="button" className="xx" aria-label="Close" onClick={() => setError('')}><Icon name="close" /></button> : null}</div>
  ) : embed.done === false ? (
    <div className="nx is-bad"><Icon name="price" /><p><b>Switch the app on in your theme first.</b> <span>Until then nothing can go out.</span></p>
      <button type="button" className="bt" onClick={embed.opened ? embed.markDone : embed.openEditor}>{embed.opened ? 'It’s on' : 'Open theme'}</button></div>
  ) : askLink ? (
    <div className="nx"><Icon name="wa" /><p><b>Notifications and emails are on.</b> <span>Connect WhatsApp to send there too.</span></p>
      <button type="button" className="bt" disabled={connect.busy} onClick={link}>Connect</button></div>
  ) : waiting ? (
    <div className="nx"><Icon name="wa" /><p><b>WhatsApp is connected.</b> <span>Meta checks the messages first, up to 24 hours.</span></p></div>
  ) : null;

  const seg = (
    <div className="au-by" role="group" aria-label="Group by">
      <button type="button" className={byEvent ? 'on' : ''} aria-pressed={byEvent} onClick={() => { if (!byEvent) openTab('event', 'cart')(); }}>By event</button>
      <button type="button" className={byEvent ? '' : 'on'} aria-pressed={!byEvent} onClick={() => { if (byEvent) openTab('platform', 'push')(); }}>By platform</button>
    </div>
  );
  const limits = <Limits limits={page.limits} phone={phone} onSave={(b) => savePage(b, (p) => ({ ...p, limits: { ...p.limits, ...b } }))} />;
  const all = <Switch on={page.enabled} label="Send automatically" onChange={(enabled) => savePage({ enabled }, (p) => ({ ...p, enabled }))} />;
  const tabRow = (
    <div className="wk-t" ref={tabsRow}>
      {tabs.map((t, i) => (
        <button type="button" key={t.id} className={`tb ${t.tone}${i === at ? ' on' : ''}`} aria-pressed={i === at} onClick={openTab(by, t.id)}><Icon name={t.icon} />{t.name}</button>
      ))}
    </div>
  );

  const checking = offering && of.data && of.data.whatsapp.checking && !of.make
    ? <div className="nx is-in"><Icon name="wa" /><p><b>Meta is checking your offer messages.</b> <span>Until then they go out as notifications or emails.</span></p></div> : null;
  const wait = of.failed
    ? <div className="nx is-bad" role="alert"><Icon name="price" /><p>{of.failed}</p><button type="button" className="bt" onClick={of.load}>Try again</button></div>
    : <div className="of-w" role="status" aria-label="Loading your offers"><div className="wr" /><div className="wr" /><div className="wr" /></div>;

  if (phone) {
    return (
      <>
        {head(
          <>
            <div className="au-top">{title}{all}</div>
            {bar}{next}{seg}
            <div className="wk">{tabRow}<div className="pl" data-tour="auto">{checking}{!offering ? list : of.data ? <OfferList x={x} /> : wait}</div></div>
            {limits}
          </>
        )}
        {shown ? (
          <div className={`au is-ph ${landingFont.className} ${displayFont.variable}${isNew ? ' is-new' : ''}`} style={{ '--body': landingFont.style && landingFont.style.fontFamily, minHeight: 0 }}>
            <div className="sh-b" onClick={closeSheet} />
            <section className="sh-s" role="dialog" aria-modal="true" aria-label={offering ? sheetName(x) : m.name} tabIndex={-1} ref={box} style={{ outline: 0 }}>
              <div className="sh-h"><h2>{offering ? sheetName(x) : m.name}{editing ? <small>{WAYS[way].name}</small> : null}</h2><button type="button" aria-label="Close" onClick={closeSheet}><Icon name="close" /></button></div>
              {offering ? <OfferSheet x={x} /> : (
              <div className="sh-c">
                <div className={`dk is-${way}`}>{preview}</div>
                {editing ? <div className="fd">{fields}</div> : <>{places}{stats}{lines(isNew && m.timing ? 'Timing' : `When ${m.says}`)}</>}
              </div>
              )}
              {offering ? null : editing ? foot('sh-f') : m.setup || joinFirst || written ? <div className="sh-f is-r">{m.setup ? <Link className="bt" href={adminHref(m.setup)}>Set up</Link>
                : joinFirst ? <button type="button" className="bt" disabled={connect.busy} onClick={link}>Connect WhatsApp</button>
                  : <button type="button" className="bt" onClick={edit}>Edit message</button>}</div> : null}
            </section>
          </div>
        ) : null}
      </>
    );
  }

  return head(
    <>
      <div className="au-top">
        {title}{seg}{limits}
        {isNew ? null : <Choice className="au-mo" label="Month" value={month} list={[['now', 'This month'], ['last', 'Last month']]} onChange={setMonth} />}
        <div className="au-all"><span>Send automatically</span>{all}</div>
      </div>
      {bar}{next}
      <div className={`wk${at === 0 ? ' is-first' : ''}`}>
        <div className="wk-bg" aria-hidden="true"><b /></div>
        {tabRow}
        <div className="wk-b">
          <div className="wk-l">
            {checking}{offering ? (of.data ? <OfferDesk x={x} /> : wait) : editing ? <div className="fd"><h2>{m.name}<small>{WAYS[way].name}</small></h2>{fields}{foot('ft')}</div> : (
              <>
                {isNew ? <div className="hd"><span>Message</span><span>Goes out when</span></div>
                  : <div className="hd"><span>Message</span><span>Sent</span><span>Tapped</span><span>Orders</span><span>Earned</span></div>}
                {list}
                {chart ? <Chart chart={chart} money={money} /> : null}
              </>
            )}
          </div>
          {offering ? (of.data ? <OfferSide x={x} /> : <div className="dk" />)
            : <div className="dk" data-tour="auto"><div className="dl">{places}{stats}</div>{preview}{main}</div>}
        </div>
      </div>
    </>
  );
}
