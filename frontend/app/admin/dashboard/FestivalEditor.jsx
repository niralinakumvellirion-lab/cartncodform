'use client';

import { useEffect, useRef, useState } from 'react';
import { showError } from '../../../lib/notify';
import { apiSend } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import { PHONE_CSS } from '../automation/styles';
import QuietHoursWarning, { useQuietHoursSettings, formatLocalDateTimeInput } from '../components/QuietHoursWarning';
import { ImageUploadPair } from '../components/ImageUploadPair';
import { ProductPicker } from '../components/ProductPicker';
import FestivalEmailPicker from '../components/FestivalEmailPicker';
import FestivalMessagePicker, { textFor } from '../components/FestivalMessagePicker';
import MultiDateScheduler from '../components/MultiDateScheduler';
import { Button, Field, MessagePhone, Places, Seg, Side, Window } from '../look';
import { zoneNote } from '../queue/dates';
import { DesktopNotification } from '../queue/parts';
import { COMPUTER_CSS } from '../queue/styles';

/**
 * The festival message window: write it, see it, then send it now, plan it for its day or keep it as a draft. Opens
 * over the page it is on (Dashboard and More details). Give it key={festival.name}: every festival starts fresh, as a
 * plain greeting, so a seller who sends without changing anything promises no offer.
 * onQueued(name, status): it is in the queue. navigate(path): opens an admin page. onClose(): remove it.
 */
export default function FestivalEditor({ shop, festival, initialChannel = 'push', onClose, onQueued, navigate }) {
  const settings = useQuietHoursSettings(shop);
  const [title, setTitle] = useState(() => textFor(festival, 'wishes').title);
  const [body, setBody] = useState(() => textFor(festival, 'wishes').body);
  // The kind of message (wishes, offer, gifts...), the offer typed for it, and the text of the kinds left
  // behind, so looking at another kind never loses what the seller wrote.
  const [kind, setKind] = useState('wishes');
  const [offer, setOffer] = useState({ offer: '', code: '' });
  const drafts = useRef({});
  const [channel, setChannel] = useState(initialChannel); // 'push' | 'email' (phase 163)
  const [mobileImageUrl, setMobileImageUrl] = useState(festival.imageUrl || '');
  const [desktopImageUrl, setDesktopImageUrl] = useState(festival.imageUrl || '');
  const [date, setDate] = useState(festival.date);
  const [target, setTarget] = useState({ targetType: 'home', productId: '', productHandle: '', productTitle: '' });
  const [dates, setDates] = useState(null); // null: one date (date). A list, even an empty one: several dates
  const [sending, setSending] = useState(false);
  const [place, setPlace] = useState('mobile');
  const [done, setDone] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const empty = !title.trim() || !body.trim(); // the server needs both
  const cannotPlan = empty || (dates !== null && dates.length === 0);

  /** Saved or sent: the window goes, a short note stays, then it is all removed. */
  function finish(message, ms, then) {
    setDone(message);
    timer.current = setTimeout(() => { onClose(); if (then) then(); }, ms);
  }

  function pickKind(next) {
    drafts.current[kind] = { title, body };
    const words = drafts.current[next] || textFor(festival, next, offer);
    setKind(next);
    setTitle(words.title);
    setBody(words.body);
  }

  function changeOffer(next) {
    const words = textFor(festival, 'offer', next);
    setOffer(next);
    setTitle(words.title);
    setBody(words.body);
  }

  // Phase 163: the email is finished in Email templates, with the same choices there.
  function openEmail(templateId) {
    const p = new URLSearchParams({ template: templateId, festival: festival.name, kind });
    if (kind === 'offer') { p.set('offer', offer.offer); p.set('code', offer.code); }
    navigate(`/admin/email-templates?${p.toString()}`);
  }

  async function sendNow() {
    setSending(true);
    try {
      await apiSend('/api/push/send-store', 'POST', {
        shop, title, body, mobileImageUrl, desktopImageUrl, targetType: target.targetType, productHandle: target.productHandle,
      });
      finish('Your notification is on its way', 3000);
    } catch (e) {
      setSending(false);
      showError('The notification could not be sent');
    }
  }

  /** status: approved (it goes out on its day) | draft */
  async function plan(status) {
    try {
      await apiSend(`/api/queue/${encodeURIComponent(shop)}/festival`, 'POST', {
        title, body, mobileImageUrl, desktopImageUrl, scheduledAt: dates !== null ? dates : date, festival: festival.name, ...target, status,
      });
      onQueued(festival.name, status);
      const many = dates !== null ? `${dates.length} notifications` : 'Notification';
      finish(status === 'approved' ? `${many} scheduled` : `${many} saved as ${dates !== null ? 'drafts' : 'a draft'}`, 1200, () => navigate('/admin/queue'));
    } catch (e) {
      showError(status === 'approved' ? 'The notification could not be scheduled' : 'The draft could not be saved');
    }
  }

  if (done) return <div className="lo-md fe-ok" role="status"><InlineStyle css={CSS} />{done}</div>;

  const seen = { title: title || 'Your title', body: body || 'Your message', store: settings.store };
  return (
    <Window wide title={`${festival.name} ${channel === 'email' ? 'Email' : 'Notification'}`} onClose={onClose} footer={channel === 'email' ? null : (
      <>
        <Button kind="l" onClick={() => plan('draft')} disabled={cannotPlan}>Save as draft</Button>
        <span className="fe-r">
          <Button kind="l" onClick={sendNow} disabled={sending || dates !== null || empty} title={dates !== null ? 'Turn off more dates to send it now' : undefined}>{sending ? 'Sending' : 'Send now'}</Button>
          <Button onClick={() => plan('approved')} disabled={cannotPlan}>Schedule</Button>
        </span>
      </>
    )}>
      <InlineStyle css={PHONE_CSS + COMPUTER_CSS + CSS} />
      <div className={channel === 'email' ? 'fe-l' : 'fe'}>
        <div className="fe-l">
          <Seg label="How do you want to send it?" value={channel} list={[['push', 'Notification'], ['email', 'Email']]} onChange={setChannel} />
          <FestivalMessagePicker festival={festival} kind={kind} onKind={pickKind} offer={offer.offer} code={offer.code} onOffer={changeOffer} />
          {channel === 'email' ? (
            <FestivalEmailPicker festival={festival} kind={kind} offer={offer.offer} code={offer.code} shop={shop} onOpen={openEmail} />
          ) : (
            <>
              <Field label="Title"><input className="lo-i" type="text" placeholder="Best wishes from our store" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
              <Field label="Message"><textarea className="lo-i" rows={3} placeholder="Write your message" value={body} onChange={(e) => setBody(e.target.value)} /></Field>
              <ProductPicker shop={shop} value={target} onChange={(next) => setTarget({ targetType: next.targetType, productId: next.productId, productHandle: next.productHandle, productTitle: next.productTitle })} />
              <ImageUploadPair mobileImageUrl={mobileImageUrl} desktopImageUrl={desktopImageUrl} onMobileChange={setMobileImageUrl} onDesktopChange={setDesktopImageUrl} />
              {/* Written and shown in the store's own time zone, never the browser's (formatLocalDateTimeInput). */}
              <Field label="Date and time" hint={zoneNote(settings.timezone) || null}><input className="lo-i fe-d" type="datetime-local" value={formatLocalDateTimeInput(date, settings.timezone)} onChange={(e) => setDate(e.target.value)} /></Field>
              <QuietHoursWarning value={date} settings={settings} />
              <MultiDateScheduler key={festival.name} firstDate={date} onDatesChange={setDates} />
            </>
          )}
        </div>
        {channel === 'email' ? null : (
          <Side data-testid="festival-preview">
            <Places label="Where they see it" value={place} list={[['mobile', 'Phone'], ['desktop', 'Computer']]} onChange={setPlace} />
            {place === 'desktop' ? <DesktopNotification {...seen} photo={desktopImageUrl} /> : <MessagePhone way="push" {...seen} photo={mobileImageUrl} />}
          </Side>
        )}
      </div>
    </Window>
  );
}

const CSS = `
.fe{--disp:var(--font-display),"Inter Tight Fallback",sans-serif;display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:22px}.fe-l{display:grid;gap:20px;align-content:start;justify-items:stretch;min-width:0}.fe-l>.lo-seg{justify-self:start}
.fe .lo-dk{top:0;height:calc(100vh - 210px);min-height:400px;max-height:600px}.fe .lo-fo .fo{transform:none}.fe-d{width:240px}.fe-r{display:flex;gap:8px}
.lo-md.fe-ok{position:fixed;z-index:9999;top:20px;right:20px;width:auto;max-width:calc(100vw - 40px);padding:12px 18px;border-radius:14px;background:#0B0B12;color:#fff;font-weight:550}
@media (max-width:899px){.fe{grid-template-columns:minmax(0,1fr) 304px;gap:16px}}
@media (max-width:759px){.fe{display:block}.fe .lo-dk{height:470px;margin-top:18px}.fe-d{width:100%}.fe-ok{left:16px;right:16px;top:16px;text-align:center}}
@media (max-width:400px){.lo-md>footer .lo-btn{padding:0 13px}}
`;
