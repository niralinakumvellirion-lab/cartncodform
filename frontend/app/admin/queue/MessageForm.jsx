'use client';

// Writing a message for a day of the calendar, and changing a planned notification. Both stand in the sheet, with the
// message as the customer sees it on the dark side.
import QuietHoursWarning, { formatLocalDateTimeInput } from '../components/QuietHoursWarning';
import { ImageUploadPair } from '../components/ImageUploadPair';
import { ProductPicker } from '../components/ProductPicker';
import MultiDateScheduler from '../components/MultiDateScheduler';
import { Button, Field, Foot, MessagePhone, Note, Option, Places, Section, Side } from '../look';
import { dayOf, shortDay, timeOf, zoneNote } from './dates';
import { DesktopNotification, EmailSeen, SEGMENT_OPTS, WAYS } from './parts';

const MAX_PHOTO_BYTES = 1024 * 1024; // 1 MB
const TOO_BIG = MAX_PHOTO_BYTES * 1.37; // a data: address is that much longer than its file
const PLACES = [['mobile', 'Phone'], ['desktop', 'Computer']];

const Count = ({ now, max }) => <span className="qu-n">{now}/{max}</span>;
/** A number still being counted, or one that could not be. */
const people = (n) => (n == null ? '…' : n === -1 ? '–' : n.toLocaleString('en-IN'));

/** Can the message be saved as it stands? */
export function canSave(d, counts) {
  if (d.channel === 'push') return !!d.title && d.title.length <= 50;
  if (d.channel === 'email') return !!d.templateId && !!d.subject && !(counts && counts[d.segment] === 0);
  return !!d.body && d.body.length <= 300;
}

/** d: the message being written. x: { set, save, cancel, saving, error, templates, counts, pushCount, manageHref, retryTemplates } */
export function WriteForm({ d, day, x }) {
  const { set } = x;
  const photo = (key, name) => (dataUri) => {
    if (dataUri && dataUri.length > TOO_BIG) set({ photoError: `The ${name} photo is over 1 MB. Please pick a smaller one.` });
    else set({ photoError: '', [key]: dataUri });
  };
  const time = <Field label={d.channel === 'whatsapp' ? 'Remind me at' : 'Time'}><input type="time" className="lo-i qu-ti" value={d.time} onChange={(e) => set({ time: e.target.value })} /></Field>;
  return (
    <div className="qu-fm">
      <Section title={`${d.channel === 'whatsapp' ? 'WhatsApp message' : WAYS[d.channel].name} for ${shortDay(day)}`}>
        <div className="qu-fs">
          {d.channel === 'push' ? (
            <>
              <Field label={<span>Title<Count now={d.title.length} max={50} /></span>}><input className="lo-i" maxLength={50} value={d.title} placeholder="Diwali sale: 30% off everything" onChange={(e) => set({ title: e.target.value })} /></Field>
              <Field label={<span>Message<Count now={d.body.length} max={120} /></span>}><textarea className="lo-i" rows={3} maxLength={120} value={d.body} placeholder="Get 30% off all products. The offer ends tonight." onChange={(e) => set({ body: e.target.value })} /></Field>
              {time}
              <ImageUploadPair mobileImageUrl={d.mobileImageUrl} desktopImageUrl={d.desktopImageUrl} onMobileChange={photo('mobileImageUrl', 'phone')} onDesktopChange={photo('desktopImageUrl', 'computer')} error={d.photoError} />
              <p className="lo-q">Goes to everyone who allowed notifications on your store, about {people(x.pushCount)} {x.pushCount === 1 ? 'person' : 'people'}.</p>
            </>
          ) : null}
          {d.channel === 'email' ? (
            <>
              <div className="qu-tp" role="radiogroup" aria-label="Template">
                <span>Template<a className="lo-a" href={x.manageHref} aria-label="Manage email templates">Manage templates</a></span>
                {x.templates.loading ? <div className="qu-tw" role="status" aria-label="Loading your templates"><div className="lo-wr" /><div className="lo-wr" /></div>
                  : x.templates.failed ? <Note bad action={<Button small onClick={x.retryTemplates}>Try again</Button>}>Your templates could not be loaded.</Note>
                    : !x.templates.list.length ? <p className="lo-q">You have no email templates yet. <a className="lo-a" href={x.manageHref}>Make one</a> first.</p>
                      : <div className="qu-tl">{x.templates.list.map((t) => <Option key={t._id} box name="qu-template" checked={d.templateId === t._id} hint={t.subject || null} onChange={() => set({ templateId: t._id, subject: t.subject || '' })}>{t.name}</Option>)}</div>}
              </div>
              <Field label="Subject line"><input className="lo-i" value={d.subject} placeholder="Happy Diwali: a special offer inside" onChange={(e) => set({ subject: e.target.value })} /></Field>
              {time}
              <div className="qu-sg" role="radiogroup" aria-label="Who gets it">
                <span>Who gets it</span>
                {SEGMENT_OPTS.map((o) => <Option key={o.value} name="qu-segment" checked={d.segment === o.value} onChange={() => set({ segment: o.value })}>{o.label}<em>{people(x.counts ? x.counts[o.value] : null)}</em></Option>)}
                {x.counts && x.counts[d.segment] === 0 ? <p className="lo-er" role="alert">Nobody is in this group yet.</p> : <p className="lo-q">People who unsubscribed never get it.</p>}
              </div>
            </>
          ) : null}
          {d.channel === 'whatsapp' ? (
            <>
              <Field label={<span>Message<Count now={d.body.length} max={300} /></span>}><textarea className="lo-i" rows={5} maxLength={300} value={d.body} placeholder="Hi! We have a special offer for you." onChange={(e) => set({ body: e.target.value })} /></Field>
              <div className="qu-qs" role="group" aria-label="Quick start">{['Cart reminder', 'Festival wish', 'New arrivals'].map((w) => <Button key={w} kind="l" small onClick={() => set({ body: d.body ? `${d.body} ${w}` : w })}>{w}</Button>)}</div>
              {time}
              <p className="lo-q">You send this one yourself. It waits on your Dashboard that day, and you pick who gets it.</p>
            </>
          ) : null}
        </div>
      </Section>
      <Foot stick>
        <Button kind="l" onClick={x.cancel}>Cancel</Button>
        {x.error ? <p className="lo-er" role="alert">{x.error}</p> : null}
        <Button onClick={x.save} disabled={!canSave(d, x.counts) || x.saving}>{x.saving ? 'Saving' : 'Save as draft'}</Button>
      </Foot>
    </div>
  );
}

/** The message being written, where the customer sees it. */
export function WriteSide({ d, place, onPlace, store }) {
  const empty = d.channel === 'push' ? { title: d.title || 'Your title', body: d.body || 'Your message' } : { title: '', body: d.body || 'Your message' };
  return (
    <Side>
      {d.channel === 'whatsapp' ? null : <Places label="Where they see it" value={place} list={PLACES} onChange={onPlace} />}
      {d.channel === 'email' ? (d.templateId ? <EmailSeen templateId={d.templateId} subject={d.subject} device={place} store={store} /> : <div className="qu-no"><b>Pick a template</b><p>Your email shows up here.</p></div>)
        : d.channel === 'push' && place === 'desktop' ? <DesktopNotification {...empty} photo={d.desktopImageUrl} store={store} />
          : <MessagePhone way={d.channel} {...empty} photo={d.channel === 'push' ? d.mobileImageUrl : ''} store={store} />}
    </Side>
  );
}

/** e: the notification as changed so far, e.item: as it was saved. x: { shop, set, save, cancel, saving, settings, siblings, remove, removing, asking } */
export function EditForm({ e, x }) {
  const { set, settings } = x;
  const { item } = e;
  const tz = settings.timezone;
  const noDates = e.moreDates !== null && e.moreDates.length === 0;
  return (
    <div className="qu-fm">
      <Section title={`${item.festival || 'Notification'}, ${shortDay(dayOf(item.scheduledAt, tz))}`}>
        <div className="qu-fs">
          <Field label="Title"><input type="text" className="lo-i" value={e.title} onChange={(ev) => set({ title: ev.target.value })} /></Field>
          <Field label="Message"><textarea className="lo-i" rows={4} value={e.body} onChange={(ev) => set({ body: ev.target.value })} /></Field>
          <ProductPicker shop={x.shop} value={{ targetType: e.targetType, productId: e.productId, productHandle: e.productHandle, productTitle: e.productTitle }} onChange={set} />
          <ImageUploadPair mobileImageUrl={e.mobileImageUrl} desktopImageUrl={e.desktopImageUrl} onMobileChange={(v) => set({ mobileImageUrl: v })} onDesktopChange={(v) => set({ desktopImageUrl: v })} />
          <Field label="Date and time" hint={zoneNote(tz) || null}><input type="datetime-local" className="lo-i qu-dt" value={formatLocalDateTimeInput(e.scheduledAt, tz)} onChange={(ev) => set({ scheduledAt: ev.target.value })} /></Field>
          <QuietHoursWarning value={e.scheduledAt} settings={settings} />
          {x.siblings.length > 1 ? (
            <div className="qu-sb">
              <span>Goes out on {x.siblings.length} dates</span>
              <ul>
                {x.siblings.map((s) => {
                  const sent = s.status === 'sent';
                  const self = s._id === item._id;
                  return (
                    <li key={s._id}>
                      <span>{shortDay(dayOf(s.scheduledAt, tz))}, {timeOf(s.scheduledAt, tz)}</span>
                      {sent ? <span className="lo-ch">Sent</span> : self ? <span className="lo-ch">This one</span> : (
                        <button type="button" className="lo-a" disabled={x.removing === s._id} onClick={() => x.remove(s._id)}>{x.removing === s._id ? 'Removing' : x.asking === s._id ? 'Tap again to remove' : 'Remove'}</button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          <MultiDateScheduler key={item._id} firstDate="" onDatesChange={x.setMoreDates} />
          {item.groupId ? <Option type="checkbox" checked={e.applyToGroup} hint="Dates that already went out stay as they were." onChange={(ev) => set({ applyToGroup: ev.target.checked })}>Change the title, message and photo on all its dates</Option> : null}
        </div>
      </Section>
      <Foot stick>
        <Button kind="l" onClick={x.cancel} disabled={x.saving}>Cancel</Button>
        <Button onClick={x.save} disabled={x.saving || noDates}>{x.saving ? 'Saving' : 'Save'}</Button>
      </Foot>
    </div>
  );
}
