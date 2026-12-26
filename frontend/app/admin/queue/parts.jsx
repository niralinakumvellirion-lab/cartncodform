'use client';

// The Queue's own parts: a planned message as a row, and the message as the customer sees it.
import { useEffect, useRef, useState } from 'react';
import { apiGet } from '../../../lib/api';
import { EmailPreviewFrame } from '../components/EmailPreviewFrame';
import { Button, Icon, MessagePhone } from '../look';
import { dayOf, timeOf } from './dates';

export const WAYS = {
  push: { name: 'Notification', icon: 'push', tone: 't-look' },
  email: { name: 'Email', icon: 'mail', tone: 't-cart' },
  whatsapp: { name: 'WhatsApp', icon: 'wa', tone: 't-done' },
};
export const wayOf = (item) => (WAYS[item.channel] ? item.channel : 'push');

export const SEGMENT_OPTS = [
  { value: 'everyone', label: 'Everyone with an email' },
  { value: 'email_captured', label: 'Signed up by email' },
  { value: 'has_cart', label: 'Left items in the cart' },
  { value: 'bought_once', label: 'Bought once' },
  { value: 'going_quiet', label: 'Not seen for 21 days' },
];
const SEGMENT_NAMES = Object.fromEntries(SEGMENT_OPTS.map((o) => [o.value, o.label]));

/** Who gets it. */
export function audienceOf(item) {
  const way = wayOf(item);
  if (way === 'email') return SEGMENT_NAMES[item.segment] || 'Everyone with an email';
  return way === 'whatsapp' ? 'You send it yourself' : 'Everyone who allowed notifications';
}

export const nameOf = (item) => item.title || item.subject || item.body || 'No title yet';
export const photoOf = (item) => item.mobileImageUrl || item.imageUrl || item.desktopImageUrl || '';

/** { label, tone }: a chip's class in look/styles.js. */
export function statusOf(item, today, tz) {
  if (item.status === 'approved') return { label: 'Scheduled', tone: 'is-ok' };
  if (item.status === 'sent') return { label: 'Sent', tone: '' };
  if (item.status === 'cancelled') return { label: 'Cancelled', tone: '' };
  return dayOf(item.scheduledAt, tz) < today ? { label: 'Date passed', tone: 'is-wait' } : { label: 'Draft', tone: '' };
}

/** A sent one makes a new draft where it lands; one that is going out right now can't be moved. */
export const canDrag = (item) => item.status === 'sent' || ((item.status === 'draft' || item.status === 'approved') && !item.sendClaimedAt);

/** What makes something draggable. The start waits a frame, or the browser drops the drag when the page draws again. */
export function useDragProps({ onStart, onEnd }) {
  const ended = useRef(false);
  return (item) => (canDrag(item) ? {
    draggable: true,
    onDragStart: (e) => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', item._id);
      ended.current = false;
      requestAnimationFrame(() => { if (!ended.current) onStart(item); });
    },
    onDragEnd: () => { ended.current = true; onEnd(); },
  } : {});
}

/**
 * One planned message. on: picked, its actions are open under it. x: { today, tz, approve, remove, edit, details } and,
 * where its preview does not stand beside the list, see.
 */
export function MessageRow({ item, on, x, drag, moving }) {
  const way = WAYS[wayOf(item)];
  const status = statusOf(item, x.today, x.tz);
  const time = timeOf(item.scheduledAt, x.tz);
  const waits = item.status === 'draft' || item.status === 'approved';
  const canApprove = status.label === 'Draft';
  return (
    <li className={`lo-ro qu-ro ${way.tone}${on ? ' is-now' : ''}${moving ? ' is-off' : ''}`} {...drag}>
      <div className="lo-rw">
        <span className="lo-sq"><Icon name={way.icon} /></span>
        <button type="button" className="lo-nm" title={nameOf(item)} aria-pressed={!!on} onClick={() => x.pick(item)}>
          {nameOf(item)}{item.isResend ? <i className="qu-ag">sent before</i> : null}<small>{item.isResend ? 'Sent before, ' : ''}{time}, {wayOf(item) === 'push' ? 'Everyone' : audienceOf(item)}</small>
        </button>
        <span className="qu-w">{audienceOf(item)}</span>
        <span className="lo-co qu-t">{time}</span>
        <span className="qu-en">
          <span className={`lo-ch ${status.tone}${canApprove ? ' qu-x' : ''}`}>{status.label}</span>
          {canApprove ? <Button kind={on ? '' : 'l'} small onClick={() => x.approve(item)}>Schedule</Button> : null}
        </span>
      </div>
      {on ? (
        <div className="qu-ac">
          {x.see ? <Button kind="l" small onClick={() => x.see(item)}>See message</Button> : null}
          {waits && wayOf(item) === 'push' ? <Button kind="l" small onClick={() => x.edit(item)}>Edit</Button> : null}
          <Button kind="l" small onClick={() => x.details(item._id)}>{item.status === 'sent' ? 'Who got it' : 'Details'}</Button>
          {waits ? <Button kind="bad" small onClick={() => x.remove(item)}>Delete</Button> : null}
        </div>
      ) : null}
    </li>
  );
}

/** A saved email template as it is sent. { html, loading, failed } */
export function useTemplatePreview(id) {
  const [state, setState] = useState({ html: '', loading: false, failed: false });
  useEffect(() => {
    if (!id) { setState({ html: '', loading: false, failed: false }); return undefined; }
    let gone = false;
    setState({ html: '', loading: true, failed: false });
    apiGet(`/api/email-templates/${encodeURIComponent(id)}/preview`)
      .then((r) => { if (!gone) setState({ html: r?.html || '', loading: false, failed: !r?.html }); })
      .catch(() => { if (!gone) setState({ html: '', loading: false, failed: true }); });
    return () => { gone = true; };
  }, [id]);
  return state;
}

/** The email of a template on the dark side. device: mobile | desktop */
export function EmailSeen({ templateId, subject, device = 'mobile', store }) {
  const { html, loading, failed } = useTemplatePreview(templateId);
  if (failed) return <MessagePhone way="email" title={subject} body="" store={store} />;
  return (
    <div className={`lo-win qu-em is-${device}`}>
      <header>{subject || 'No subject yet'}</header>
      <EmailPreviewFrame html={html} device={device} loading={loading} templateMode />
    </div>
  );
}

/** A notification on a computer: a small card in the corner of the screen. */
export const DesktopNotification = ({ title, body, photo, store }) => (
  <div className="lo-win qu-dn">
    {photo ? <img src={photo} alt="" /> : null}
    <div><b>{title}</b><p>{body}</p><small>{store.name}</small></div>
  </div>
);

/** A planned message as the customer sees it. */
export function Seen({ item, store }) {
  const way = wayOf(item);
  if (way === 'email' && item.templateId) return <EmailSeen templateId={item.templateId} subject={item.subject} store={store} />;
  return <MessagePhone way={way} title={way === 'email' ? item.subject : item.title} body={item.body} photo={photoOf(item)} store={store} />;
}
