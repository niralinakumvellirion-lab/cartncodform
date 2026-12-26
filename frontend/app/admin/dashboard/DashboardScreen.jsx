'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import InlineStyle from '../../components/InlineStyle';
import { apiGet, apiSend } from '../../../lib/api';
import { Button, Empty, Icon, Loading, Page, Pick, Section } from '../look';
import { DATE_FILTERS, getDateRange } from '../components/DateRangeFilter';
import { MESSAGE_NAMES } from '../components/messageNames';
import { useWhatsAppAvailable } from '../components/AdminNav';
import { ChannelCard, ChannelDrawer } from './ChannelCards';
import { CHANNEL_LOOK, DETAIL_CSS } from './detailParts';
import { WAYS } from '../automation/model';
import MoneyCard from './MoneyCard';
import AdVisitorsCard from './AdVisitorsCard';

const RANGES = [...DATE_FILTERS.filter((f) => f.key !== 'all').map((f) => [f.key, f.label]), ['custom', 'Custom dates']];
const NONE = { sent: 0, pending: 0, types: [] };
const count = (n) => (n ? n.toLocaleString('en-IN') : '–');
const day = (d) => d.toLocaleDateString('en-CA'); // yyyy-mm-dd in the seller's own time

/** Whole days of the seller's own time, from the two date boxes. */
function customRange({ from, to }) {
  if (!from || !to) return { from: null, to: null };
  const at = (s, ...time) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, ...time).toISOString(); };
  return { from: at(from, 0, 0, 0, 0), to: at(to, 23, 59, 59, 999) };
}

/** Every message by name, with how many went out on each channel. */
function byMessage(stats, channels) {
  const rows = {};
  for (const ch of channels) {
    for (const t of (stats[ch] || NONE).types || []) {
      const row = rows[t.label] || (rows[t.label] = { label: t.label, all: 0 });
      row[ch] = (row[ch] || 0) + (t.sent || 0);
      row.all += t.sent || 0;
    }
  }
  return Object.values(rows).filter((r) => r.all).sort((a, b) => b.all - a.all);
}

const OUTCOMES = { delivered: 'Delivered', clicked: 'Opened', converted: 'Bought', failed: 'Failed' };
function LastSent({ shop }) {
  const [sends, setSends] = useState(null);
  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    apiGet(`/api/queue/${encodeURIComponent(shop)}/recent-sends`).then((d) => { if (!cancelled) setSends(d.sends || []); }).catch(() => { if (!cancelled) setSends([]); });
    return () => { cancelled = true; };
  }, [shop]);
  if (!sends || !sends.length) return null;
  return (
    <div>
      <div className="lo-hd"><span style={{ flex: 1 }}>Last sent</span></div>
      <ul>
        {sends.map((s) => (
          <li className="lo-rw" key={s._id}>
            <span className="lo-nm">{s.kind === 'festival' ? s.title : MESSAGE_NAMES[s.signalType] || s.signalType}
              <small>{s.kind === 'festival' ? `${s.recipientCount} customers · ` : ''}{(WAYS[s.channel] || WAYS.push).name}{OUTCOMES[s.outcome] ? ` · ${OUTCOMES[s.outcome]}` : ''}</small></span>
            <span className="lo-co">{s.sentAt ? new Date(s.sentAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}</span>
          </li>
        ))}
      </ul>
      <div className="lo-foot"><Button kind="l" href="/admin/messages">See all messages</Button></div>
    </div>
  );
}

/** Subscribed to notifications in the last day and got nothing yet: a welcome goes out with one press. */
function NewSubscribers({ list, setList }) {
  const [state, setState] = useState({}); // profileId -> 'busy' | 'sent' | 'failed'
  if (!list) return <Loading />;
  if (!list.length) return <Empty title="No new subscribers waiting">Shoppers who allowed notifications in the last day and got no message yet show here.</Empty>;
  const send = async (id) => {
    const mark = (v) => setState((s) => ({ ...s, [id]: v }));
    mark('busy');
    try {
      await apiSend('/api/push/send-now', 'POST', { profileId: id });
      mark('sent');
      setTimeout(() => setList((l) => l.filter((x) => x.profileId !== id)), 3000);
    } catch { mark('failed'); }
  };
  return (
    <ul>
      {list.map((s) => (
        <li className="lo-rw t-look" key={s.profileId}>
          <span className="lo-sq"><Icon name="push" /></span>
          <span className="lo-nm">{s.email || 'Anonymous visitor'}<small>{s.subscribedAt ? `Subscribed at ${new Date(s.subscribedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : 'Subscribed today'}</small></span>
          {state[s.profileId] === 'sent' ? <span className="lo-ch is-ok">On its way</span> : (
            <>{state[s.profileId] === 'failed' ? <span className="lo-ch is-bad">Not sent</span> : null}<Button kind="l" small disabled={state[s.profileId] === 'busy'} onClick={() => send(s.profileId)}>Send a welcome</Button></>
          )}
        </li>
      ))}
    </ul>
  );
}

/** More details: what the Dashboard leaves out. Messages by channel for any dates, sales, ads, new subscribers. */
export default function DashboardScreen({ shop }) {
  const router = useRouter();
  const [tab, setTab] = useState('sent');
  const [range, setRange] = useState('7d');
  const [dates, setDates] = useState({ from: '', to: '' });
  const [stats, setStats] = useState(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(null);
  const [subscribers, setSubscribers] = useState(null);
  // Phase 129: WhatsApp shows when the store can send, or already has WhatsApp numbers or messages.
  const whatsappAvailable = useWhatsAppAvailable(shop);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (!RANGES.some(([k]) => k === p.get('df'))) return;
    setRange(p.get('df'));
    if (p.get('df') === 'custom') setDates({ from: p.get('from') || '', to: p.get('to') || '' });
  }, []);

  const pick = (next, d = dates) => {
    const both = next === 'custom' && !d.from ? { from: day(new Date(Date.now() - 6 * 864e5)), to: day(new Date()) } : d;
    setRange(next);
    setDates(both);
    const p = new URLSearchParams(window.location.search);
    p.set('df', next);
    for (const k of ['from', 'to']) { if (next === 'custom' && both[k]) p.set(k, both[k]); else p.delete(k); }
    router.replace(`?${p.toString()}`, { scroll: false });
  };
  const bounds = () => (range === 'custom' ? customRange(dates) : getDateRange(range));

  useEffect(() => {
    if (!shop || (range === 'custom' && (!dates.from || !dates.to))) return undefined;
    let cancelled = false;
    const { from, to } = bounds();
    setStats(null);
    setFailed(false);
    apiGet(`/api/dashboard/${encodeURIComponent(shop)}/channels?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
      .then((d) => { if (!cancelled) setStats(d); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [shop, range, dates]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    const load = () => apiGet(`/api/profiles/${encodeURIComponent(shop)}/new-subscribers`)
      .then((d) => { if (!cancelled) setSubscribers(d.subscribers || []); }).catch(() => { if (!cancelled) setSubscribers((s) => s || []); });
    load();
    const timer = setInterval(load, 30000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [shop]);

  const wa = (stats && stats.whatsapp) || NONE;
  const waStats = { ...wa, types: [...(wa.sentFollowup ? [{ label: 'Follow-up', sent: wa.sentFollowup }] : []), ...(wa.sentOrder ? [{ label: 'Order message', sent: wa.sentOrder }] : [])] };
  const showWhatsApp = whatsappAvailable || !!(wa.sent || wa.pending);
  const shown = { ...(stats || {}), whatsapp: waStats };
  const channels = ['push', 'email', ...(showWhatsApp ? ['whatsapp'] : [])];
  const rows = stats ? byMessage(shown, channels) : [];
  const card = (channel) => ({ channel, sent: (shown[channel] || NONE).sent || 0, pending: (shown[channel] || NONE).pending || 0, loading: !stats });
  const tabs = [
    { id: 'sent', name: 'Messages', icon: 'push', tone: 'look' }, { id: 'money', name: 'Sales', icon: 'price', tone: 'done' },
    { id: 'ads', name: 'Ads', icon: 'star', tone: 'cart' }, { id: 'new', name: 'New subscribers', icon: 'people', tone: 'back', count: subscribers && subscribers.length ? subscribers.length : null },
  ];

  return (
    <>
      <Page title="More details" back={{ label: 'Dashboard', href: '/admin/dashboard' }} tabs={tabs} tab={tab} onTab={setTab}>
        <InlineStyle css={DETAIL_CSS} />
        {tab === 'sent' ? (
          <Section title="Messages sent" right={(
            <span className="lo-r" data-testid="dash-controls">
              {range === 'custom' ? (
                <span className="dd-d">
                  <input type="date" className="lo-i" aria-label="From" max={dates.to || undefined} value={dates.from} onChange={(e) => pick('custom', { ...dates, from: e.target.value })} />
                  <input type="date" className="lo-i" aria-label="To" min={dates.from || undefined} value={dates.to} onChange={(e) => pick('custom', { ...dates, to: e.target.value })} />
                </span>
              ) : null}
              <Pick label="Dates" value={range} list={RANGES} onChange={(v) => pick(v)} />
            </span>
          )}>
            <div className="dd-k">
              <ChannelCard {...card('push')} label="Notifications" onDetails={() => setOpen(['push', 'sent'])} />
              <ChannelCard {...card('email')} label="Emails" onDetails={() => setOpen(['email', 'sent'])} />
              {showWhatsApp ? <ChannelCard {...card('whatsapp')} label="WhatsApp · you send" onDetails={() => setOpen(['whatsapp', 'pending'])} /> : null}
            </div>
            {failed ? <p className="lo-er" role="alert">Could not load the numbers. Please try again.</p> : null}
            <div className="dd-2">
              {rows.length ? (
                <table className="lo-t">
                  <thead><tr><th scope="col">Message</th>{channels.map((c) => <th scope="col" key={c} className={`is-r ${CHANNEL_LOOK[c][1]}`} aria-label={WAYS[c].many}><Icon name={CHANNEL_LOOK[c][0]} /><span>{WAYS[c].many}</span></th>)}</tr></thead>
                  <tbody>{rows.map((r) => <tr key={r.label}><td>{r.label}</td>{channels.map((c) => <td key={c} className="is-r">{count(r[c])}</td>)}</tr>)}</tbody>
                </table>
              ) : stats ? <Empty title="No messages in these days" /> : <Loading />}
              <LastSent shop={shop} />
            </div>
          </Section>
        ) : null}
        {tab === 'money' ? <MoneyCard shop={shop} /> : null}
        {tab === 'ads' ? <AdVisitorsCard shop={shop} /> : null}
        {tab === 'new' ? <NewSubscribers list={subscribers} setList={setSubscribers} /> : null}
      </Page>
      {open ? <ChannelDrawer shop={shop} channel={open[0]} initialStatus={open[1]} onClose={() => setOpen(null)} {...bounds()} /> : null}
    </>
  );
}
