'use client';

// Queue: the messages that are on their way. Three tabs: the calendar to plan on (festivals are on it), the list of what
// the seller planned, and the messages the app sends by itself.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { showError } from '../../../lib/notify';
import { apiGet, apiSend } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import { PHONE_CSS } from '../automation/styles';
import { useQuietHoursSettings, formatLocalDateTimeInput } from '../components/QuietHoursWarning';
import { textFor } from '../components/FestivalMessagePicker';
import { Button, Icon, Loading, MessagePhone, Note, Page, Pick, Side, Window } from '../look';
import { DayList, MonthGrid } from './Calendar';
import { AutomaticList, JobSeen, useAutomatic } from './Automatic';
import { EditForm, WriteForm, WriteSide } from './MessageForm';
import { MessageRow, Seen, WAYS, nameOf, wayOf } from './parts';
import { addDaysStr, byDay, dateOf, dayOf, farOff, longDay, nextFestival, shortDay, timeOf } from './dates';
import { FESTIVAL_CALENDAR_FALLBACK } from './festivalCalendar';
import { QUEUE_CSS } from './styles';

export { nextFestival, addDaysStr };

const MANAGE_TEMPLATES = '/admin/email-templates?back=queue';
const SEGMENTS = ['everyone', 'email_captured', 'has_cart', 'bought_once', 'going_quiet'];
const BLANK = { channel: null, title: '', body: '', subject: '', templateId: null, mobileImageUrl: '', desktopImageUrl: '', photoError: '' };
const TIMES = { push: '10:00', email: '18:00', whatsapp: '11:00' };
const monthOf = (day) => { const d = dateOf(day); return new Date(d.getFullYear(), d.getMonth(), 1); };

/** Nothing planned, or nothing sent: a small picture, a title, one line and (for planned) one thing to do. */
export function PlanEmpty({ kind, action }) {
  const sent = kind === 'sent';
  return (
    <div className="lo-no" data-testid="plan-empty" role="status">
      <span className={`lo-sq qu-ep ${sent ? 't-done' : 't-offer'}`}><Icon name={sent ? 'done' : 'days'} /></span>
      <b>{sent ? 'Nothing sent yet' : 'Nothing planned yet'}</b>
      <p>{sent ? 'Messages you planned show up here once they went out.' : 'Pick a date on the calendar to plan a notification, an email or a WhatsApp message.'}</p>
      {action ? <Button onClick={action.onClick}>{action.label}</Button> : null}
    </div>
  );
}

/** A sent message was dropped on another day: it goes out again as a new draft. */
function ResendWindow({ item, day, tz, busy, onCancel, onConfirm }) {
  const first = useRef(null);
  useEffect(() => { if (first.current) first.current.focus(); }, []);
  const people = item.channel === 'whatsapp' ? '' : item.recipientCount > 0 ? ` to ${item.recipientCount} people` : '';
  return (
    <Window title="Send it again?" onClose={onCancel} footer={(
      <>
        <button type="button" className="lo-btn is-l" ref={first} onClick={onCancel}>Cancel</button>
        <Button onClick={onConfirm} disabled={busy}>{busy ? 'Making it' : 'Make a new draft'}</Button>
      </>
    )}>
      <p><b className="qu-b">{nameOf(item)}</b> already went out{item.sentAt ? ` on ${shortDay(dayOf(item.sentAt, tz))}` : ''}{people}. This makes a new {WAYS[wayOf(item)].name === 'WhatsApp' ? 'WhatsApp message' : WAYS[wayOf(item)].name.toLowerCase()} for {shortDay(day)}, {timeOf(item.scheduledAt, tz)}. Nothing goes out until you approve it.</p>
    </Window>
  );
}

export default function QueueScreen({ shop }) {
  const router = useRouter();
  const base = `/api/queue/${encodeURIComponent(shop)}`;
  const settings = useQuietHoursSettings(shop); // quiet hours, the time zone, the store's name and logo
  const { store } = settings;
  const tz = settings.timezone || 'Asia/Kolkata';
  const today = dayOf(new Date(), tz);

  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const check = () => setPhone(window.innerWidth < 760);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const [tab, setTab] = useState('calendar');
  const [items, setItems] = useState([]); // what the seller planned (FestivalQueue)
  const [loading, setLoading] = useState(true);
  const [festivals, setFestivals] = useState([]);
  const [month, setMonth] = useState(() => monthOf(today));
  const [chosenDay, setDay] = useState(null); // null: today
  const [picked, setPicked] = useState(null); // a message's _id, or a festival's name
  const day = chosenDay || today;

  // One line on top of the page: { bad, text }. ms: it goes away by itself.
  const [note, setNote] = useState(null);
  const noteTimer = useRef(null);
  function say(next, ms) {
    clearTimeout(noteTimer.current);
    setNote(next);
    if (ms) noteTimer.current = setTimeout(() => setNote(null), ms);
  }
  useEffect(() => () => clearTimeout(noteTimer.current), []);

  async function readItems() {
    const data = await apiGet(`${base}/festival`);
    setItems(data.items || []);
  }
  useEffect(() => {
    if (!shop) return;
    readItems().catch(() => setItems([])).finally(() => setLoading(false));
  }, [shop]); // eslint-disable-line react-hooks/exhaustive-deps

  // The shared festival calendar (backend/data/festivals.json); our own copy when it can't be reached.
  useEffect(() => {
    let gone = false;
    apiGet('/api/push/festivals')
      .then((data) => { if (!gone) setFestivals(Array.isArray(data) ? data : FESTIVAL_CALENDAR_FALLBACK); })
      .catch(() => { if (!gone) setFestivals(FESTIVAL_CALENDAR_FALLBACK); });
    return () => { gone = true; };
  }, []);

  // Once: open on the first planned message still to come (or the first one at all when the month shown has none), so
  // the seller does not land on an empty calendar. Never again after that.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || loading) return;
    opened.current = true;
    if (!items.length) return;
    const sorted = [...items].sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
    const next = sorted.find((i) => new Date(i.scheduledAt) >= new Date());
    const has = sorted.some((i) => { const m = monthOf(dayOf(i.scheduledAt, tz)); return m.getTime() === month.getTime(); });
    const target = next || (has ? null : sorted[0]);
    if (!target) return;
    setDay(dayOf(target.scheduledAt, tz));
    setMonth(monthOf(dayOf(target.scheduledAt, tz)));
  }, [items, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const days = useMemo(() => new Map(byDay(items, tz).map((d) => [d.day, d.items])), [items, tz]);
  const dayItems = days.get(day) || [];

  function goTo(d, what = null) {
    setDay(d);
    setPicked(what);
  }

  /* ---- approving and deleting ---- */

  async function change(next, send) {
    const before = items;
    setItems(next);
    try {
      await send();
      return true;
    } catch (e) {
      setItems(before);
      showError(e.message || 'That did not work. Please try again.');
      return false;
    }
  }
  function approve(item) {
    say(null);
    change(items.map((i) => (i._id === item._id ? { ...i, status: 'approved' } : i)), async () => {
      await apiSend(`${base}/festival/${item._id}`, 'PATCH', { status: 'approved' });
      await readItems();
    });
  }
  function remove(item) {
    say(null);
    change(items.filter((i) => i._id !== item._id), () => apiSend(`${base}/festival/${item._id}`, 'DELETE', {}));
  }

  /* ---- writing a message ---- */

  const [draft, setDraft] = useState(BLANK); // kept when the form is closed, until another kind is opened or it is saved
  const [writing, setWriting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [place, setPlace] = useState('mobile');
  const [templates, setTemplates] = useState({ list: [], loading: false, failed: false });
  const [counts, setCounts] = useState(null); // people per segment: null still counting, -1 could not be counted
  const [pushCount, setPushCount] = useState(null);
  const sheet = useRef(null);

  function readTemplates() {
    setTemplates((t) => ({ ...t, loading: true, failed: false }));
    apiGet('/api/email-templates')
      .then((d) => {
        const list = d?.templates || [];
        setTemplates({ list, loading: false, failed: false });
        // The picked one may have been deleted in the meantime.
        setDraft((f) => (f.templateId && !list.some((t) => t._id === f.templateId) ? { ...f, templateId: null } : f));
      })
      .catch(() => setTemplates({ list: [], loading: false, failed: true }));
  }

  /** words: a festival's ready message to start from. */
  function write(channel, words) {
    say(null);
    setDraft((d) => ({ ...(d.channel === channel && !words ? d : BLANK), ...words, channel, time: TIMES[channel], segment: 'everyone' }));
    setSaveError('');
    setPlace('mobile');
    setWriting(true);
    if (channel === 'push' && pushCount === null) {
      apiGet(`${base}/push-subscriber-count`).then((d) => setPushCount(d.total)).catch(() => setPushCount(-1));
    }
    if (channel === 'email') {
      readTemplates(); // every time: a template may have been made since
      if (!counts) {
        setCounts(Object.fromEntries(SEGMENTS.map((s) => [s, null])));
        Promise.all(SEGMENTS.map((s) => apiGet(`/api/email-templates/count?segment=${encodeURIComponent(s)}`)
          .then((d) => [s, typeof d.count === 'number' ? d.count : -1]).catch(() => [s, -1])))
          .then((all) => setCounts(Object.fromEntries(all)));
      }
    }
  }

  // Coming back from the templates page in another tab: read them again.
  const onEmail = writing && draft.channel === 'email';
  useEffect(() => {
    if (!onEmail) return undefined;
    const onVisible = () => { if (document.visibilityState === 'visible') readTemplates(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [onEmail]);

  async function save() {
    setSaving(true);
    setSaveError('');
    try {
      const { channel } = draft;
      const body = { channel, scheduledAt: `${day}T${draft.time}` };
      if (channel === 'push') Object.assign(body, { title: draft.title, body: draft.body, mobileImageUrl: draft.mobileImageUrl || '', desktopImageUrl: draft.desktopImageUrl || '' });
      else if (channel === 'email') Object.assign(body, { templateId: draft.templateId, subject: draft.subject, segment: draft.segment });
      else body.body = draft.body;
      const result = await apiSend(`${base}/festival`, 'POST', body);
      await readItems();
      setPicked(result.id || null);
      setWriting(false);
      setDraft(BLANK);
      say({ text: channel === 'whatsapp' ? 'Saved as a draft. Schedule it and it waits on your Dashboard that day.' : 'Saved as a draft. It goes out once you schedule it.' });
    } catch (e) {
      setSaveError(e.message || 'It could not be saved');
    } finally {
      setSaving(false);
    }
  }

  /* ---- changing a planned notification ---- */

  const [edit, setEdit] = useState(null); // { item, in: the tab it was opened in, …the fields }
  const [editSaving, setEditSaving] = useState(false);
  const [asking, setAsking] = useState(null);
  const [removing, setRemoving] = useState(null);

  function openEdit(item) {
    say(null);
    setAsking(null);
    setEdit({
      item, in: tab, title: item.title || '', body: item.body || '', mobileImageUrl: item.mobileImageUrl || '', desktopImageUrl: item.desktopImageUrl || '',
      scheduledAt: item.scheduledAt || '', targetType: item.targetType || 'home', productId: item.productId || '', productHandle: item.productHandle || '', productTitle: item.productTitle || '',
      applyToGroup: false, // only this date, unless the seller asks for all of them
      moreDates: null, // new dates to add: null while that is off, else a list (an empty one can't be saved)
    });
  }

  // Every date of the same campaign.
  const siblings = edit && edit.item.groupId
    ? items.filter((i) => i.groupId === edit.item.groupId).sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt)) : [];

  async function removeSibling(id) {
    // Two taps instead of a browser question: the first asks, the second removes.
    if (asking !== id) { setAsking(id); return; }
    setAsking(null);
    setRemoving(id);
    try {
      await apiSend(`${base}/festival/${id}`, 'DELETE', {});
      setItems((all) => all.filter((i) => i._id !== id));
    } catch (e) {
      showError('The date could not be removed');
    } finally {
      setRemoving(null);
    }
  }

  async function saveEdit() {
    const { item, title, body, mobileImageUrl, desktopImageUrl, scheduledAt, targetType, productId, productHandle, productTitle, applyToGroup, moreDates } = edit;
    const words = { title, body, mobileImageUrl, desktopImageUrl, targetType, productId, productHandle, productTitle };
    setEditSaving(true);
    try {
      await apiSend(`${base}/festival/${item._id}`, 'PATCH', { ...words, scheduledAt, ...(item.groupId ? { applyToGroup } : {}) });
      // New dates join this message's campaign, or start one with it (joinGroupId / joinItemId in routes/queue.js).
      if (moreDates && moreDates.length) {
        await apiSend(`${base}/festival`, 'POST', {
          ...words, scheduledAt: moreDates, festival: item.festival, status: item.status === 'approved' ? 'approved' : 'draft',
          ...(item.groupId ? { joinGroupId: item.groupId } : { joinItemId: item._id }),
        });
      }
      const at = formatLocalDateTimeInput(scheduledAt, tz).slice(0, 10);
      if (edit.in === 'calendar' && at) { goTo(at, item._id); setMonth(monthOf(at)); }
      setEdit(null);
      readItems().catch(() => {});
    } catch (e) {
      showError('Your changes could not be saved');
    } finally {
      setEditSaving(false);
    }
  }

  /* ---- moving a message to another day ---- */

  const [dragged, setDragged] = useState(null);
  const [over, setOver] = useState(null);
  const [resend, setResend] = useState(null); // { item, day, at }
  const [resending, setResending] = useState(false);
  const stopDrag = () => { setDragged(null); setOver(null); };

  async function drop(target) {
    const item = dragged;
    stopDrag();
    if (!item) return;
    const [from, time] = formatLocalDateTimeInput(item.scheduledAt, tz).split('T');
    if (target === from) return;
    const at = `${target}T${time}`;
    if (item.status === 'sent') {
      if (target < today) say({ bad: true, text: 'A message can’t go out on a day that has passed.' }, 5000);
      else setResend({ item, day: target, at });
      return;
    }
    const before = items;
    // Shown at once with the same time of day; the server's answer replaces it.
    const was = new Date(item.scheduledAt);
    const [y, m, d] = target.split('-').map(Number);
    const guess = new Date(Date.UTC(y, m - 1, d, was.getUTCHours(), was.getUTCMinutes(), was.getUTCSeconds())).toISOString();
    const back = { day: chosenDay, picked };
    setItems(items.map((i) => (i._id === item._id ? { ...i, scheduledAt: guess } : i)));
    goTo(target, item._id);
    try {
      await apiSend(`${base}/festival/${item._id}`, 'PATCH', { scheduledAt: at });
      await readItems();
      say({ text: `Moved to ${shortDay(target)}.` }, 3000);
    } catch (e) {
      setItems(before);
      goTo(back.day, back.picked);
      say({ bad: true, text: e.message || 'It could not be moved. Please try again.' }, 5000);
    }
  }

  async function confirmResend() {
    setResending(true);
    try {
      const result = await apiSend(`${base}/festival/${resend.item._id}/reschedule-copy`, 'POST', { scheduledAt: resend.at });
      await readItems();
      goTo(resend.day, result?.id || null);
      say({ text: `New draft for ${shortDay(resend.day)}. It goes out once you schedule it.` });
    } catch (e) {
      say({ bad: true, text: (e && e.message) || 'The new draft could not be made.' }, 5000);
    } finally {
      setResend(null);
      setResending(false);
    }
  }
  const drag = { item: dragged, over, start: setDragged, end: stopDrag, enter: setOver, leave: () => setOver(null), drop };

  // Escape: out of the form, or back to today.
  const inForm = tab === 'calendar' && writing;
  const escapes = tab === 'calendar' && !edit && !resend && (writing || !!chosenDay);
  useEffect(() => {
    if (!escapes) return undefined;
    const onKey = (e) => { if (e.key !== 'Escape') return; if (writing) setWriting(false); else goTo(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [escapes, writing]);

  // A form opens where the calendar was: show it from its top.
  const formOpen = inForm || !!(edit && edit.in === tab);
  useEffect(() => {
    if (formOpen && sheet.current && sheet.current.getBoundingClientRect().top < 0) sheet.current.scrollIntoView({ block: 'start' });
  }, [formOpen]);

  /* ---- the tabs ---- */

  const [plan, setPlan] = useState('scheduled'); // Planned by you: scheduled | sent | all
  const waiting = items.filter((i) => i.status === 'draft' || i.status === 'approved');
  const plannedDays = byDay(plan === 'scheduled' ? waiting : plan === 'sent' ? items.filter((i) => i.status === 'sent') : items, tz);
  const planned = plannedDays.flatMap((d) => d.items);
  const [planPick, setPlanPick] = useState(null);
  const planNow = planned.find((i) => i._id === planPick) || (phone ? null : planned.find((i) => dayOf(i.scheduledAt, tz) >= today) || planned[0]);

  const auto = useAutomatic(shop, tab === 'automatic');
  const jobNow = auto.jobs.find((j) => j._id === auto.picked) || (phone ? null : auto.jobs[0]);
  const [seen, setSeen] = useState(null); // on a phone a message of a list opens in a window

  const details = (id) => router.push(`/admin/queue/${id}?shop=${encodeURIComponent(shop)}`);
  const row = { today, tz, approve, remove, edit: openEdit, details };

  // What stands on the dark side of the calendar: the picked message, else the first of the day, else its festival, else
  // the next festival after it.
  const dayFestivals = festivals.filter((f) => String(f.date).slice(0, 10) === day);
  const pickedFestival = dayFestivals.find((f) => f.name === picked);
  const item = pickedFestival ? null : dayItems.find((i) => i._id === picked) || dayItems[0] || null;
  const festival = item ? null : pickedFestival || dayFestivals[0] || nextFestival(festivals, day < today ? today : day);

  function planFor(f) {
    const at = f.date.slice(0, 10);
    setTab('calendar');
    goTo(at, f.name);
    setMonth(monthOf(at));
  }

  const counted = (name, n) => (n ? `${name} (${n.toLocaleString('en-IN')})` : name);
  const right = formOpen ? null : tab === 'planned' ? (
    <Pick label="Show" value={plan} onChange={setPlan} list={[['scheduled', 'Not sent yet'], ['sent', counted('Sent', items.filter((i) => i.status === 'sent').length)], ['all', counted('All', items.length)]]} />
  ) : tab === 'automatic' ? (
    <>
      <button type="button" className="lo-a" disabled={auto.loading} onClick={auto.refresh}>Refresh</button>
      <Pick label="Show" value={auto.status} onChange={auto.setStatus} list={[['all', 'All'], ['pending', counted('Waiting', auto.counts.pending)], ['sent', counted('Sent', auto.counts.sent)]]} />
    </>
  ) : null;

  function sideOf() {
    if (edit && edit.in === tab) return <Side><MessagePhone way="push" title={edit.title} body={edit.body} photo={edit.mobileImageUrl} store={store} /></Side>;
    if (inForm) return <WriteSide d={draft} place={place} onPlace={setPlace} store={store} />;
    if (tab === 'planned') return phone || loading || !planNow ? null : <Side><Seen item={planNow} store={store} /></Side>;
    if (tab === 'automatic') return phone || auto.loading || !jobNow ? null : <Side><JobSeen job={jobNow} store={store} /></Side>;
    if (loading) return null;
    if (item) return <Side><Seen item={item} store={store} /></Side>;
    if (!festival) return null;
    const words = textFor(festival, 'wishes');
    const at = festival.date.slice(0, 10);
    const photo = festival.imageUrl || '';
    return (
      <Side>
        <p className="qu-cap">{at === day ? `A message for ${festival.name}` : `Next: ${festival.name}, ${shortDay(at)}`}</p>
        <MessagePhone way="push" title={words.title} body={words.body} photo={photo} store={store} />
        {at >= today ? <Button kind="w" onClick={() => { planFor(festival); write('push', { ...words, mobileImageUrl: photo, desktopImageUrl: photo }); }}>Use this message</Button> : null}
      </Side>
    );
  }

  function calendar() {
    if (loading) return <Loading label="Loading the calendar" />;
    const move = (n) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
    return (
      <>
        <div className="qu-mo">
          <h2>{month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h2>
          <Button kind="l" small onClick={() => { goTo(null); setMonth(monthOf(today)); }}>Today</Button>
          <button type="button" className="lo-xx" aria-label="Previous month" onClick={() => move(-1)}><Icon d="m14.5 6-6 6 6 6" /></button>
          <button type="button" className="lo-xx" aria-label="Next month" onClick={() => move(1)}><Icon d="m9.5 6 6 6-6 6" /></button>
        </div>
        <MonthGrid month={month} today={today} day={day} days={days} festivals={festivals} drag={drag} onDay={(d) => goTo(d)} onMessage={(d, i) => goTo(d, i._id)} />
        <DayList day={day} items={dayItems} festivals={festivals} picked={item ? item._id : festival && dayFestivals.includes(festival) ? festival.name : null} drag={drag}
          x={{ ...row, pick: (i) => setPicked(i._id), pickFestival: (f) => setPicked(f.name), write }} />
      </>
    );
  }

  function planList() {
    if (loading) return <Loading label="Loading your plans" />;
    if (!planned.length) {
      const next = nextFestival(festivals, today);
      const action = plan === 'sent' ? null
        : next ? { label: `Plan for ${next.name}`, onClick: () => planFor(next) }
          : { label: 'Plan for tomorrow', onClick: () => { setTab('calendar'); goTo(addDaysStr(today, 1)); setMonth(monthOf(addDaysStr(today, 1))); } };
      return <PlanEmpty kind={plan === 'sent' ? 'sent' : 'planned'} action={action} />;
    }
    return plannedDays.map((d) => (
      <section key={d.day} className="qu-gr" aria-label={longDay(d.day)}>
        <h2>{shortDay(d.day)}<small>{farOff(d.day, today)}</small></h2>
        <ul>
          {d.items.map((i) => (
            <MessageRow key={i._id} item={i} on={!!planNow && planNow._id === i._id}
              x={{ ...row, pick: () => setPlanPick(phone && planPick === i._id ? null : i._id), see: phone ? () => setSeen(<Seen item={i} store={store} />) : null }} />
          ))}
        </ul>
      </section>
    ));
  }

  function work() {
    if (edit && edit.in === tab) {
      const set = (more) => setEdit((e) => (e ? { ...e, ...more } : e));
      return (
        <EditForm e={edit} x={{ shop, settings, siblings, asking, removing, set, setMoreDates: (moreDates) => set({ moreDates }), remove: removeSibling, save: saveEdit, saving: editSaving, cancel: () => setEdit(null) }} />
      );
    }
    if (inForm) {
      return (
        <WriteForm d={draft} day={day} x={{ set: (more) => setDraft((d) => ({ ...d, ...more })), save, saving, error: saveError, cancel: () => setWriting(false), templates, counts, pushCount, manageHref: MANAGE_TEMPLATES, retryTemplates: readTemplates }} />
      );
    }
    if (tab === 'planned') return planList();
    if (tab === 'automatic') return <AutomaticList a={{ ...auto, see: () => setSeen(<JobSeen job={jobNow} store={store} />) }} now={jobNow} phone={phone} />;
    return calendar();
  }

  return (
    <Page
      title="Queue" right={right}
      note={note ? <Note bad={note.bad} onClose={() => say(null)}>{note.text}</Note> : null}
      tabs={[
        { id: 'calendar', name: 'Calendar', icon: 'days', tone: 'offer' },
        { id: 'planned', name: 'Planned by you', icon: 'clock', tone: 'look', count: loading ? null : waiting.length },
        { id: 'automatic', name: 'Automatic', icon: 'again', tone: 'done', count: auto.counts.pending || null },
      ]}
      tab={tab} onTab={(t) => { setTab(t); say(null); }} side={sideOf()}
    >
      <InlineStyle css={(seen ? PHONE_CSS : '') + QUEUE_CSS} />
      <div className="qu" ref={sheet}>{work()}</div>
      {seen ? <Window title="The message" onClose={() => setSeen(null)}><div className="qu-se"><Side>{seen}</Side></div></Window> : null}
      {resend ? <ResendWindow item={resend.item} day={resend.day} tz={tz} busy={resending} onConfirm={confirmResend} onCancel={() => { setResend(null); setResending(false); stopDrag(); }} /> : null}
    </Page>
  );
}
