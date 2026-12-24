'use client';

import { useEffect, useRef, useState } from 'react';
import { showError } from '../../../lib/notify';
import { apiSend } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import QuietHoursWarning, { useQuietHoursSettings, formatLocalDateTimeInput } from '../components/QuietHoursWarning';
import { ImageUploadPair } from '../components/ImageUploadPair';
import { ProductPicker } from '../components/ProductPicker';
import LineIcon from '../components/LineIcon';
import FestivalEmailPicker from '../components/FestivalEmailPicker';
import FestivalMessagePicker, { textFor } from '../components/FestivalMessagePicker';
import MultiDateScheduler from '../components/MultiDateScheduler';

const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const CSS = '@keyframes spin{to{transform:rotate(360deg)}}@keyframes fadeIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:translateY(0)}}';

// Parsed as LOCAL midnight (see getUpcomingFestivals) so the displayed
// date always matches the day the merchant picked, regardless of timezone.
function formatFestivalDate(dateStr) {
  const parts = dateStr.split('-');
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return d.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** Phone layout: the preview goes under the form. */
function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const check = () => setPhone(window.innerWidth <= 768);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);
  return phone;
}

/**
 * The festival message popup: write it, see it, then send, approve or queue it. Opens over the page it is on
 * (Dashboard and More details). Give it key={festival.name}: every festival starts fresh, as a plain greeting,
 * so a seller who sends without changing anything promises no offer.
 * onQueued(name, status): it is in the queue. navigate(path): opens an admin page. onClose(): remove it.
 */
export default function FestivalEditor({ shop, festival, initialChannel = 'push', onClose, onQueued, navigate }) {
  const isMobileView = usePhone();
  const quietSettings = useQuietHoursSettings(shop);
  const [editorTitle, setEditorTitle] = useState(() => textFor(festival, 'wishes').title);
  const [editorBody, setEditorBody] = useState(() => textFor(festival, 'wishes').body);
  // The kind of message (wishes, offer, gifts...), the offer typed for it, and the text of the kinds left
  // behind, so looking at another kind never loses what the seller wrote.
  const [editorKind, setEditorKind] = useState('wishes');
  const [editorChannel, setEditorChannel] = useState(initialChannel); // 'push' | 'email' (phase 163)
  const [editorOffer, setEditorOffer] = useState({ offer: '', code: '' });
  const editorDrafts = useRef({});
  const editorEmpty = !editorTitle.trim() || !editorBody.trim(); // the server needs both
  const [editorMobileImageUrl, setEditorMobileImageUrl] = useState(festival.imageUrl || '');
  const [editorDesktopImageUrl, setEditorDesktopImageUrl] = useState(festival.imageUrl || '');
  const [editorDate, setEditorDate] = useState(festival.date);
  const [editorTargetType, setEditorTargetType] = useState('home');
  const [editorProductId, setEditorProductId] = useState('');
  const [editorProductHandle, setEditorProductHandle] = useState('');
  const [editorProductTitle, setEditorProductTitle] = useState('');
  const [sendingNow, setSendingNow] = useState(false);
  // null = one date (editorDate); a list, even empty, = several dates.
  const [multiDates, setMultiDates] = useState(null);
  const multiDateMode = multiDates !== null;
  const multiDateEmpty = multiDateMode && multiDates.length === 0;
  const [doneMsg, setDoneMsg] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Saved or sent: the popup goes, a short note stays, then it is all removed. */
  function finish(message, ms, then) {
    setDoneMsg(message);
    timer.current = setTimeout(() => { onClose(); if (then) then(); }, ms);
  }

  function pickEditorKind(kind) {
    editorDrafts.current[editorKind] = { title: editorTitle, body: editorBody };
    const words = editorDrafts.current[kind] || textFor(festival, kind, editorOffer);
    setEditorKind(kind);
    setEditorTitle(words.title);
    setEditorBody(words.body);
  }

  // Phase 163: the email is finished in Email templates, with the same choices there.
  function openFestivalEmail(templateId) {
    const p = new URLSearchParams({ template: templateId, festival: festival.name, kind: editorKind });
    if (editorKind === 'offer') { p.set('offer', editorOffer.offer); p.set('code', editorOffer.code); }
    navigate(`/admin/email-templates?${p.toString()}`);
  }

  function changeEditorOffer(next) {
    const words = textFor(festival, 'offer', next);
    setEditorOffer(next);
    setEditorTitle(words.title);
    setEditorBody(words.body);
  }

  if (doneMsg) {
    return (
      <div role="status" style={{
        position: 'fixed', top: 20, right: 20, zIndex: 9999, fontFamily: FONT,
        background: '#16a34a', color: '#fff',
        padding: '12px 20px', borderRadius: 10,
        fontSize: 13, fontWeight: 600,
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
        animation: 'fadeIn 0.3s ease',
      }}>
        <InlineStyle css={CSS} />{doneMsg}
      </div>
    );
  }

  return (
      <div style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', fontFamily: FONT, color: '#303030',
        zIndex: 1000, display: 'flex', alignItems: 'center',
        justifyContent: 'center', padding: 20,
      }}
        onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      >
        <InlineStyle css={CSS} />
        <div style={{
          background: '#fff', borderRadius: 16,
          width: '100%', maxWidth: 760,
          boxShadow: '0 8px 40px rgba(0,0,0,0.15)',
          display: 'flex', flexDirection: 'column',
          maxHeight: '90vh', overflow: 'hidden',
        }}>
          {/* Modal header */}
          <div style={{
            padding: '16px 20px', borderBottom: '1px solid #f3f4f6',
            display: 'flex', justifyContent: 'space-between',
            alignItems: 'center',
          }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600,
                            color: '#303030' }}>
                {festival.name} {editorChannel === 'email' ? 'Email' : 'Notification'}
              </div>
              <div style={{ fontSize: 12, color: '#8A8A8A', marginTop: 2 }}>
                {editorChannel === 'email' ? 'Pick a template, then finish it in the email editor' : 'Edit and preview before sending'}
              </div>
            </div>
            <button type="button" aria-label="Close" onClick={onClose}
              style={{ background: 'none', border: 'none',
                       fontSize: 20, cursor: 'pointer', color: '#8A8A8A' }}>
              ✕
            </button>
          </div>

          {/* Modal body — editor + preview side by side */}
          <div style={{
            display: 'flex', flex: 1, minHeight: 0,
            flexDirection: isMobileView ? 'column' : 'row',
            overflowX: 'hidden', overflowY: isMobileView ? 'auto' : 'hidden',
          }}>
            {/* Left: Editor (on a phone: above the preview, one scroll for both) */}
            <div style={{
              flex: isMobileView ? 'none' : 1, minWidth: 0, padding: 20,
              overflowY: isMobileView ? 'visible' : 'auto',
              borderRight: isMobileView ? 'none' : '1px solid #f3f4f6',
            }}>
              {/* Festival visual header — image (or emoji fallback),
                  name, and date, so the merchant can confirm which
                  festival they're editing before scrolling further. */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: 12,
                marginBottom: 20, paddingBottom: 16,
                borderBottom: '1px solid #f3f4f6',
              }}>
                <div style={{
                  width: 48, height: 48, borderRadius: '50%',
                  background: '#f3f4f6', display: 'flex',
                  alignItems: 'center', justifyContent: 'center',
                  fontSize: 22, flexShrink: 0, overflow: 'hidden',
                }}>
                  {festival.imageUrl ? (
                    <>
                      <img
                        src={festival.imageUrl}
                        alt=""
                        style={{
                          width: '100%', height: '100%',
                          borderRadius: '50%', objectFit: 'cover',
                        }}
                        onError={e => {
                          e.target.style.display = 'none';
                          if (e.target.nextSibling) {
                            e.target.nextSibling.style.display = 'flex';
                          }
                        }}
                      />
                      <span style={{
                        display: 'none', alignItems: 'center',
                        justifyContent: 'center', width: '100%', height: '100%',
                      }}>
                        <LineIcon name="gifts" size={22} />
                      </span>
                    </>
                  ) : (
                    <LineIcon name="gifts" size={22} />
                  )}
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: '#303030' }}>
                    {festival.name}
                  </div>
                  <div style={{ fontSize: 12, color: '#8A8A8A', marginTop: 2 }}>
                    {formatFestivalDate(festival.date)}
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <div id="fest-channel" style={{ fontSize: 13, fontWeight: 650, color: '#303030', marginBottom: 8 }}>How do you want to send it?</div>
                <div role="group" aria-labelledby="fest-channel" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 10, background: '#F1F1F1' }}>
                  {[['push', 'bell', 'Push notification'], ['email', 'mail', 'Email']].map(([key, icon, label]) => {
                    const on = editorChannel === key;
                    return (
                      <button key={key} type="button" aria-pressed={on} onClick={() => setEditorChannel(key)}
                        style={{
                          flex: 1, minHeight: 36, borderRadius: 8, border: 0, cursor: 'pointer', fontFamily: 'inherit',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 13, fontWeight: 600,
                          background: on ? '#303030' : 'transparent', color: on ? '#fff' : '#4A4A4A',
                        }}>
                        <LineIcon name={icon} size={16} /> {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <FestivalMessagePicker
                festival={festival}
                kind={editorKind}
                onKind={pickEditorKind}
                offer={editorOffer.offer}
                code={editorOffer.code}
                onOffer={changeEditorOffer}
              />

              {editorChannel === 'email' ? (
                <FestivalEmailPicker
                  festival={festival}
                  kind={editorKind}
                  offer={editorOffer.offer}
                  code={editorOffer.code}
                  shop={shop}
                  onOpen={openFestivalEmail}
                />
              ) : (<>
              {/* Title */}
              <div style={{ marginBottom: 16 }}>
                <label htmlFor="fest-title" style={{ fontSize: 12, fontWeight: 600,
                                color: '#4A4A4A', display: 'block',
                                marginBottom: 6 }}>
                  Notification Title
                </label>
                <input
                  id="fest-title"
                  type="text"
                  placeholder="e.g. Best wishes from our store"
                  value={editorTitle}
                  onChange={e => setEditorTitle(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px',
                           borderRadius: 8, border: '1px solid #e5e7eb',
                           fontSize: 13, boxSizing: 'border-box' }}
                />
              </div>

              {/* Body */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, fontWeight: 600,
                                color: '#4A4A4A', display: 'block',
                                marginBottom: 6 }}>
                  Message
                </label>
                <textarea
                  id="fest-body"
                  aria-label="Message"
                  placeholder="Write your message"
                  value={editorBody}
                  onChange={e => setEditorBody(e.target.value)}
                  rows={4}
                  style={{ width: '100%', padding: '8px 12px',
                           borderRadius: 8, border: '1px solid #e5e7eb',
                           fontSize: 13, resize: 'vertical',
                           fontFamily: 'inherit', boxSizing: 'border-box' }}
                />
              </div>

              {/* Where the notification click-through goes — home page
                  or a specific product. Reordered ImageUploadPair to
                  sit after this (was directly after Title/Body before
                  this task) so both editors now share the same field
                  order: Title, Body, ProductPicker, ImageUploadPair,
                  Scheduled date — matching QueueScreen's edit modal. */}
              <ProductPicker
                shop={shop}
                value={{
                  targetType: editorTargetType,
                  productId: editorProductId,
                  productHandle: editorProductHandle,
                  productTitle: editorProductTitle,
                }}
                onChange={(next) => {
                  setEditorTargetType(next.targetType);
                  setEditorProductId(next.productId);
                  setEditorProductHandle(next.productHandle);
                  setEditorProductTitle(next.productTitle);
                }}
              />

              {/* Mobile Image + Desktop Image — shared widget, see
                  frontend/app/admin/components/ImageUploadPair.jsx.
                  See audits/horizontal-upload-audit.txt (was
                  audits/separate-images-audit.txt, stacked). */}
              <div style={{ marginBottom: 16 }}>
                <ImageUploadPair
                  mobileImageUrl={editorMobileImageUrl}
                  desktopImageUrl={editorDesktopImageUrl}
                  onMobileChange={setEditorMobileImageUrl}
                  onDesktopChange={setEditorDesktopImageUrl}
                />
              </div>

              {/* Scheduled date — entered and displayed in the STORE's
                  timezone (never UTC, never the browser's local zone).
                  See formatLocalDateTimeInput in QuietHoursWarning.jsx. */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ fontSize: 12, fontWeight: 600,
                                color: '#4A4A4A', display: 'block',
                                marginBottom: 6 }}>
                  Schedule Date & Time ({quietSettings.timezone || 'Asia/Kolkata'})
                </label>
                <input
                  type="datetime-local"
                  value={formatLocalDateTimeInput(editorDate, quietSettings.timezone)}
                  onChange={e => setEditorDate(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px',
                           borderRadius: 8, border: '1px solid #e5e7eb',
                           fontSize: 13, boxSizing: 'border-box' }}
                />
                <QuietHoursWarning value={editorDate} settings={quietSettings} />
              </div>

              {/* Multi-date scheduling — shared with QueueScreen.jsx's
                  edit modal, see frontend/app/admin/components/
                  MultiDateScheduler.jsx. Remounts (via key) whenever a
                  different suggestion is opened, resetting its internal
                  state cleanly. */}
              <MultiDateScheduler
                key={festival.name}
                firstDate={editorDate}
                timezone={quietSettings.timezone}
                onDatesChange={setMultiDates}
              />

              {/* Action buttons */}
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={async () => {
                    setSendingNow(true);
                    try {
                      const result = await apiSend('/api/push/send-store', 'POST', {
                        shop,
                        title: editorTitle,
                        body: editorBody,
                        mobileImageUrl: editorMobileImageUrl,
                        desktopImageUrl: editorDesktopImageUrl,
                        targetType: editorTargetType,
                        productHandle: editorProductHandle,
                      });
                      finish('Notification sent successfully!', 3000);
                    } catch(e) {
                      setSendingNow(false);
                      showError('Failed to send notification');
                    }
                  }}
                  disabled={sendingNow || multiDateMode || editorEmpty}
                  title={multiDateMode ? 'Send Now is a single immediate send — turn off multi-date scheduling to use it' : undefined}
                  style={{
                    flex: 1, padding: '10px 0', borderRadius: 8,
                    border: 'none',
                    background: (sendingNow || multiDateMode || editorEmpty) ? '#8A8A8A' : '#303030',
                    color: '#fff', fontSize: 13, fontWeight: 600,
                    cursor: (sendingNow || multiDateMode || editorEmpty) ? 'not-allowed' : 'pointer',
                    opacity: (sendingNow || multiDateMode || editorEmpty) ? 0.5 : 1,
                    display: 'flex', alignItems: 'center',
                    justifyContent: 'center', gap: 6,
                  }}>
                  {sendingNow ? (
                    <>
                      <span style={{
                        width: 12, height: 12, border: '2px solid #fff',
                        borderTopColor: 'transparent', borderRadius: '50%',
                        display: 'inline-block',
                        animation: 'spin 0.8s linear infinite',
                      }} />
                      Sending...
                    </>
                  ) : 'Send Now'}
                </button>
                <button
                  onClick={async () => {
                    try {
                      await apiSend(
                        `/api/queue/${encodeURIComponent(shop)}/festival`,
                        'POST',
                        {
                          title: editorTitle,
                          body: editorBody,
                          mobileImageUrl: editorMobileImageUrl,
                          desktopImageUrl: editorDesktopImageUrl,
                          scheduledAt: multiDateMode ? multiDates : editorDate,
                          festival: festival.name,
                          targetType: editorTargetType,
                          productId: editorProductId,
                          productHandle: editorProductHandle,
                          productTitle: editorProductTitle,
                          status: 'approved',
                        }
                      );
                      onQueued(festival.name, 'approved');
                      finish(multiDateMode ? `Added ${multiDates.length} notifications to the queue as approved!` : 'Added to queue as approved!', 1200, () => navigate('/admin/queue'));
                    } catch(e) {
                      showError('Failed to approve');
                    }
                  }}
                  disabled={multiDateEmpty || editorEmpty}
                  style={{
                    flex: 1, padding: '10px 0', borderRadius: 8,
                    border: 'none',
                    background: (multiDateEmpty || editorEmpty) ? '#86efac' : '#16a34a',
                    color: '#fff', fontSize: 13, fontWeight: 600,
                    cursor: (multiDateEmpty || editorEmpty) ? 'not-allowed' : 'pointer',
                    opacity: (multiDateEmpty || editorEmpty) ? 0.6 : 1,
                  }}>
                  Approve
                </button>
                <button
                  onClick={async () => {
                    try {
                      await apiSend(
                        `/api/queue/${encodeURIComponent(shop)}/festival`,
                        'POST',
                        {
                          title: editorTitle,
                          body: editorBody,
                          mobileImageUrl: editorMobileImageUrl,
                          desktopImageUrl: editorDesktopImageUrl,
                          scheduledAt: multiDateMode ? multiDates : editorDate,
                          festival: festival.name,
                          targetType: editorTargetType,
                          productId: editorProductId,
                          productHandle: editorProductHandle,
                          productTitle: editorProductTitle,
                          status: 'draft',
                        }
                      );
                      onQueued(festival.name, 'draft');
                      finish(multiDateMode ? `Added ${multiDates.length} notifications to the queue` : 'Added to queue', 1200, () => navigate('/admin/queue'));
                    } catch(e) {
                      showError('Failed to save');
                    }
                  }}
                  disabled={multiDateEmpty || editorEmpty}
                  style={{
                    flex: 1, padding: '10px 0', borderRadius: 8,
                    border: '1px solid #e5e7eb', background: '#fff',
                    color: (multiDateEmpty || editorEmpty) ? '#d1d5db' : '#4A4A4A',
                    fontSize: 13, fontWeight: 600,
                    cursor: (multiDateEmpty || editorEmpty) ? 'not-allowed' : 'pointer',
                  }}>
                  Add to Queue
                </button>
              </div>
              </>)}
            </div>

            {/* Right: Live Preview — compact phone frame + Mac desktop
                toast, resized to fit the panel without cutting off.
                See audits/preview-redesign-audit.txt. */}
            {editorChannel === 'push' && (
            <div data-testid="festival-preview" style={{
              width: isMobileView ? '100%' : 260,
              boxSizing: 'border-box',
              flexShrink: 0,
              padding: '14px 12px',
              background: '#f8fafc',
              borderLeft: '1px solid #e5e7eb',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: '#94a3b8',
                            textTransform: 'uppercase', letterSpacing: '0.08em',
                            textAlign: 'center' }}>
                Live Preview
              </div>

              {/* MOBILE PREVIEW */}
              <div>
                <div style={{ fontSize: 10, fontWeight: 600, color: '#64748b',
                              textAlign: 'center', marginBottom: 6 }}>
                  <LineIcon name="mobile" size={13} /> Mobile
                </div>
                {/* Phone outer frame */}
                <div style={{
                  width: 180, margin: '0 auto',
                  background: '#111', borderRadius: 24,
                  padding: '8px 5px',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
                }}>
                  {/* Screen */}
                  <div style={{
                    background: '#f2f2f7',
                    borderRadius: 18,
                    overflow: 'hidden',
                  }}>
                    {/* Status bar */}
                    <div style={{
                      padding: '5px 10px 2px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      background: '#f2f2f7',
                    }}>
                      <span style={{ fontSize: 8, fontWeight: 600,
                                     color: '#111' }}>9:41</span>
                      <span style={{ fontSize: 8, color: '#111' }}>
                        <svg width="26" height="8" viewBox="0 0 26 8" fill="#111" aria-hidden="true"><rect x="0" y="5" width="1.6" height="3" rx=".5" /><rect x="2.6" y="3.4" width="1.6" height="4.6" rx=".5" /><rect x="5.2" y="1.7" width="1.6" height="6.3" rx=".5" /><rect x="7.8" y="0" width="1.6" height="8" rx=".5" /><rect x="13.4" y=".4" width="10.2" height="7.2" rx="2" fill="none" stroke="#111" strokeWidth=".8" /><rect x="14.8" y="1.8" width="7.4" height="4.4" rx="1" /><rect x="24.4" y="2.6" width="1.2" height="2.8" rx=".6" /></svg>
                      </span>
                    </div>
                    {/* Notification card */}
                    <div style={{
                      margin: '3px 5px 5px',
                      background: 'rgba(255,255,255,0.92)',
                      borderRadius: 10,
                      overflow: 'hidden',
                      boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
                    }}>
                      {/* App row */}
                      <div style={{
                        display: 'flex', alignItems: 'center',
                        gap: 5, padding: '6px 8px 3px',
                      }}>
                        <div style={{
                          width: 12, height: 12,
                          background: '#303030', borderRadius: 3,
                          flexShrink: 0,
                        }} />
                        <span style={{ fontSize: 8, fontWeight: 600,
                                       color: '#555', flex: 1 }}>
                          ShopiReachBoost AI
                        </span>
                        <span style={{ fontSize: 7, color: '#999' }}>now</span>
                      </div>
                      {/* Title + body + thumbnail */}
                      <div style={{
                        display: 'flex', gap: 6,
                        padding: '0 8px 6px',
                        alignItems: 'flex-start',
                      }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{
                            fontSize: 10, fontWeight: 600, color: '#111',
                            marginBottom: 2,
                            overflow: 'hidden', textOverflow: 'ellipsis',
                            overflowWrap: 'anywhere',
                          }}>
                            {editorTitle || 'Notification Title'}
                          </div>
                          <div style={{
                            fontSize: 8, color: '#555', lineHeight: 1.3,
                            display: '-webkit-box',
                            WebkitLineClamp: 4,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}>
                            {editorBody || 'Message preview...'}
                          </div>
                        </div>
                        {/* Thumbnail */}
                        <div style={{
                          width: 32, height: 32, borderRadius: 6,
                          overflow: 'hidden', flexShrink: 0,
                          background: '#F1F1F1',
                          display: 'flex', alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                          {editorMobileImageUrl ? (
                            <img src={editorMobileImageUrl} alt=""
                              style={{ width: '100%', height: '100%',
                                       objectFit: 'cover' }}
                              onError={e => e.target.style.display = 'none'} />
                          ) : (
                            <LineIcon name="bell" size={16} />
                          )}
                        </div>
                      </div>
                      {/* Banner image when uploaded */}
                      {editorMobileImageUrl && (
                        <img src={editorMobileImageUrl} alt=""
                          style={{ width: '100%', height: 55,
                                   objectFit: 'cover', display: 'block' }}
                          onError={e => e.target.style.display = 'none'}
                        />
                      )}
                    </div>
                    {/* Home bar */}
                    <div style={{
                      height: 14, display: 'flex',
                      alignItems: 'center', justifyContent: 'center',
                      background: '#f2f2f7',
                    }}>
                      <div style={{ width: 40, height: 3,
                                    background: '#c7c7cc', borderRadius: 2 }} />
                    </div>
                  </div>
                </div>
              </div>

              {/* DESKTOP PREVIEW */}
              <div>
                <div style={{ fontSize: 10, fontWeight: 600, color: '#64748b',
                              textAlign: 'center', marginBottom: 6 }}>
                  <LineIcon name="desktop" size={13} /> Desktop
                </div>
                {/* Mac desktop background */}
                <div style={{
                  background: 'linear-gradient(135deg, #1e3a5f 0%, #0f2027 100%)',
                  borderRadius: 10, padding: 8, maxWidth: 220, margin: '0 auto',
                }}>
                  {/* Notification toast */}
                  <div style={{
                    background: 'rgba(50,50,50,0.92)',
                    borderRadius: 10, overflow: 'hidden',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
                  }}>
                    {/* App header */}
                    <div style={{
                      display: 'flex', alignItems: 'center',
                      gap: 5, padding: '7px 8px 3px',
                    }}>
                      <div style={{ width: 12, height: 12,
                                    background: '#303030', borderRadius: 3,
                                    flexShrink: 0 }} />
                      <span style={{ fontSize: 8, fontWeight: 600,
                                     color: 'rgba(255,255,255,0.7)', flex: 1 }}>
                        ShopiReachBoost AI
                      </span>
                      <span style={{ fontSize: 7,
                                     color: 'rgba(255,255,255,0.4)' }}>now</span>
                    </div>
                    {/* Content */}
                    <div style={{
                      display: 'flex', gap: 6,
                      padding: '0 8px 8px', alignItems: 'flex-start',
                    }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{
                          fontSize: 10, fontWeight: 600, color: '#fff',
                          marginBottom: 2,
                          overflow: 'hidden', textOverflow: 'ellipsis',
                          overflowWrap: 'anywhere',
                        }}>
                          {editorTitle || 'Notification Title'}
                        </div>
                        <div style={{
                          fontSize: 8, color: 'rgba(255,255,255,0.65)',
                          lineHeight: 1.3,
                          display: '-webkit-box',
                          WebkitLineClamp: 4,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}>
                          {editorBody || 'Message preview here...'}
                        </div>
                      </div>
                      {/* Desktop thumbnail */}
                      <div style={{
                        width: 36, height: 36, borderRadius: 6,
                        overflow: 'hidden', flexShrink: 0,
                        background: 'rgba(255,255,255,0.15)',
                        display: 'flex', alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                        {editorDesktopImageUrl ? (
                          <img src={editorDesktopImageUrl} alt=""
                            style={{ width: '100%', height: '100%',
                                     objectFit: 'cover' }}
                            onError={e => e.target.style.display = 'none'} />
                        ) : (
                          <span style={{ color: '#fff', display: 'flex' }}><LineIcon name="bell" size={18} /></span>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* Mac taskbar hint */}
                  <div style={{
                    display: 'flex', justifyContent: 'flex-end',
                    marginTop: 4, paddingRight: 2,
                  }}>
                    <div style={{ display: 'flex', gap: 3 }}>
                      {['#ff5f57','#febc2e','#28c840'].map(c => (
                        <div key={c} style={{ width: 6, height: 6,
                                              borderRadius: '50%',
                                              background: c }} />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ fontSize: 9, color: '#94a3b8',
                            textAlign: 'center' }}>
                Updates as you type
              </div>
            </div>
            )}
          </div>
        </div>
      </div>
  );
}
