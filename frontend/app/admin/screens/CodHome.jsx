'use client';

import InlineStyle from '../../components/InlineStyle';
import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import CodButtonSetup, { seenLabel } from '../components/CodButtonSetup';
import CodOrders from './CodOrders';
import PrepaidOffer from './PrepaidOffer';
import PartialCod from './PartialCod';
import FakeOrderCheck, { actionLabel } from './FakeOrderCheck';
import CodOtp from './CodOtp';
import CodFormDesign from './CodFormDesign';
import { useMoney } from '../components/money';

/**
 * Phase 52 — the Cash on delivery page, in the same simple style as Find my size: a setup checklist, settings as
 * rows with a plain summary and Edit, then results and orders. The pay-online offer opens as its own page.
 */
/** Phase F1: a link can open one part directly (?view=prepaid|partial|otp|fake), e.g. from Features. */
export function initialView() {
  if (typeof window === 'undefined') return 'home';
  const v = new URLSearchParams(window.location.search).get('view');
  return ['prepaid', 'partial', 'otp', 'fake', 'design'].includes(v) ? v : 'home';
}

export default function CodHome({ shop }) {
  const fmt = useMoney(); // the store's currency
  const [view, setView] = useState(initialView); // home · prepaid · partial · otp · fake
  const [open, setOpen] = useState(''); // the settings row open ('' = none): button
  const [orderCount, setOrderCount] = useState(null);
  // Phase 140: the seller's On/Off switch for the COD form (null until loaded).
  const [codOn, setCodOn] = useState(null);
  const [codSwitchMsg, setCodSwitchMsg] = useState('');
  useEffect(() => {
    if (!shop) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => apiGet(`/api/cod/${encodeURIComponent(shop)}/switch`))
      .then((d) => { if (live && d && typeof d.on === 'boolean') setCodOn(d.on); })
      .catch(() => {});
    return () => { live = false; };
  }, [shop]);
  function toggleCod() {
    const next = !codOn;
    setCodOn(next);
    setCodSwitchMsg('');
    Promise.resolve()
      .then(() => apiSend(`/api/cod/${encodeURIComponent(shop)}/switch`, 'PUT', { on: next }))
      .then((d) => {
        setCodOn(d && typeof d.on === 'boolean' ? d.on : next);
        setCodSwitchMsg(next ? 'COD form is on. Customers see the COD button again.' : 'COD form is off. Customers no longer see the COD button.');
      })
      .catch(() => { setCodOn(!next); setCodSwitchMsg('Could not save. Please try again.'); });
  }
  // Phase 142: every feature row has its switch next to Edit. A switch saves the feature's own settings with
  // only On/Off changed (same route as its page), then reloads the row.
  const [rowMsg, setRowMsg] = useState(null); // { row, ok, text }
  const [busyRow, setBusyRow] = useState('');
  function toggleFeature(row, name, url, body, reload) {
    setBusyRow(row);
    setRowMsg(null);
    Promise.resolve()
      .then(() => apiSend(url, 'PUT', body))
      .then(() => {
        setBusyRow('');
        setRowMsg({ row, ok: true, text: `${name} is ${body.enabled ? 'on' : 'off'}.` });
        reload();
      })
      .catch((err) => {
        setBusyRow('');
        setRowMsg({ row, ok: false, text: (err && err.message) || 'Could not save. Please try again.' });
      });
  }
  // Loaded once: tells the row whether the offer is locked (old Free plan), and is handed to the offer page itself.
  const [offer, setOffer] = useState(null);

  function loadOffer() {
    if (!shop) return () => {};
    let cancelled = false;
    apiGet(`/api/prepaid-offer/${encodeURIComponent(shop)}`)
      .then((d) => { if (!cancelled && d && d.settings) setOffer(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }
  useEffect(loadOffer, [shop]); // eslint-disable-line react-hooks/exhaustive-deps

  // Phase 111 — Partial COD: its row shows on/off and the advance.
  const [partial, setPartial] = useState(null);
  function loadPartial() {
    if (!shop) return () => {};
    let cancelled = false;
    apiGet(`/api/partial-cod/${encodeURIComponent(shop)}`)
      .then((d) => { if (!cancelled && d && d.settings) setPartial(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }
  useEffect(loadPartial, [shop]); // eslint-disable-line react-hooks/exhaustive-deps
  // Phase 113 — phone OTP: its row shows on/off and when it asks.
  const [otpInfo, setOtpInfo] = useState(null);
  function loadOtp() {
    if (!shop) return () => {};
    let cancelled = false;
    apiGet(`/api/cod-otp/${encodeURIComponent(shop)}`)
      .then((d) => { if (!cancelled && d && d.settings) setOtpInfo(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }
  useEffect(loadOtp, [shop]); // eslint-disable-line react-hooks/exhaustive-deps
  // Phase 117 — Fake order check: its row shows on/off, the action and how many phones are flagged.
  const [fakeInfo, setFakeInfo] = useState(null);
  function loadFake() {
    if (!shop) return () => {};
    let cancelled = false;
    apiGet(`/api/fake-order-check/${encodeURIComponent(shop)}`)
      .then((d) => { if (!cancelled && d && d.settings) setFakeInfo(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }
  useEffect(loadFake, [shop]); // eslint-disable-line react-hooks/exhaustive-deps
  // Phase 112c: back from the theme editor tab -> check "Live on your store" again (only while not live).
  const notLive = !(partial && partial.codFormSeenAt);
  useEffect(() => {
    if (!shop || !notLive || typeof window === 'undefined') return undefined;
    const again = () => { if (document.visibilityState !== 'hidden') loadPartial(); };
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('focus', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [shop, notLive]); // eslint-disable-line react-hooks/exhaustive-deps

  if (view === 'partial') {
    return (
      <PartialCod
        shop={shop}
        onBack={() => { setView('home'); loadPartial(); }}
        onSetupButton={() => { setView('home'); setOpen('button'); loadPartial(); }}
      />
    );
  }

  // Phase 129: a store that can't send a code (available: false) doesn't get the OTP page or its row.
  if (view === 'otp' && !(otpInfo && otpInfo.available === false)) {
    return <CodOtp shop={shop} onBack={() => { setView('home'); loadOtp(); }} />;
  }

  if (view === 'design') {
    return <CodFormDesign shop={shop} onBack={() => setView('home')} />;
  }

  if (view === 'fake') {
    return <FakeOrderCheck shop={shop} onBack={() => { setView('home'); loadFake(); }} />;
  }

  if (view === 'prepaid') {
    return (
      <PrepaidOffer
        shop={shop}
        initialData={offer}
        onBack={() => { setView('home'); loadOffer(); }}
      />
    );
  }

  const locked = offer && offer.allowed === false;
  const s = offer && offer.settings;
  const offerOn = !!(s && s.enabled && !locked);
  const offerSummary = locked
    ? `Included in the ${offer.upgradePlan ? offer.upgradePlan.name : 'All-in-one'} plan`
    : !s ? 'Loading…'
      : !s.enabled ? 'Off · give shoppers a discount for paying online'
        : `On · ${s.discountType === 'fixed' ? `${fmt(Number(s.value) || 0)} off` : `${s.value}% off`} when they pay online`;
  // Phase 112: the COD form was opened on the store (from /api/partial-cod, which every plan can read).
  const liveSeen = (partial && partial.codFormSeenAt) || null;
  const ps = partial && partial.settings;
  const fs = fakeInfo && fakeInfo.settings;
  const flaggedCount = (fakeInfo && Array.isArray(fakeInfo.flagged)) ? fakeInfo.flagged.length : 0;
  const fakeSummary = !fs ? 'Loading…'
    : !fs.enabled ? 'Off · warns you about phones that refused a parcel before'
      : `On · ${actionLabel(fs.action)} · ${flaggedCount} flagged ${flaggedCount === 1 ? 'phone' : 'phones'}`;
  const partialLocked = !!(partial && partial.allowed === false);
  const partialSummary = partialLocked
    ? `Included in the ${partial.upgradePlanName || 'All-in-one'} plan`
    : !ps ? 'Loading…'
      : !ps.enabled ? 'Off · shoppers pay a small advance online, the rest in cash'
        : `On · ${ps.advanceType === 'percent' ? `${ps.value}% of the order` : fmt(Number(ps.value) || 0)} paid at checkout${ps.mustAbove > 0 ? ` · a must above ${fmt(ps.mustAbove)}` : ''}`;
  const os = otpInfo && otpInfo.settings;
  // Phase W6c: the code goes on WhatsApp (no SMS count); an older backend has no `channel` (SMS).
  // Phase W6f: or the shopper sends it (free). "On" only when the form really asks: switched on but nothing to
  // send it with reads "Not live yet".
  const otpVia = (d) => (d.channel === 'whatsapp' ? 'on WhatsApp'
    : d.channel === 'whatsapp_in' ? 'shopper sends a WhatsApp code · free'
      : d.extra && d.used >= d.quota ? (d.extra.left > 0 ? `${d.extra.left} extra SMS left` : `${d.extra.used || 0} extra SMS this month`) // phase 179
        : `${d.used} of ${d.quota} SMS used this month`);
  const otpLocked = !!(otpInfo && otpInfo.allowed === false);
  const otpLive = !!(os && os.enabled && otpInfo.channel !== null);
  const otpWhen = os ? (os.mode === 'all' ? 'all COD orders' : `orders of ${fmt(Number(os.above) || 0)} and above`) : '';
  const otpSummary = otpLocked
    ? `Included in the ${otpInfo.upgradePlanName || 'All-in-one'} plan`
    : !os ? 'Loading…'
      : !os.enabled ? 'Off · shoppers verify their phone, and their address fills in next time'
        : !otpLive ? (otpInfo.smsReady && otpInfo.used >= otpInfo.quota // phase 178: this month's SMS are used up and there is no WhatsApp
          ? `Paused · ${otpInfo.used} of ${otpInfo.quota} SMS used this month` : `Not live yet · ${otpWhen}`)
          : `On · ${otpWhen} · ${otpVia(otpInfo)}`;

  return (
    <div className="cod-page">
      <InlineStyle css={CSS} />
      <header className="cod-head">
        <h1 className="cod-h1">Cash on delivery</h1>
        <p className="cod-subtitle">Shoppers tap the COD button on a product, fill in a short form and pay when it arrives.</p>
      </header>

      <section className="cod-card" aria-label="Setup checklist">
        <h2 className="cod-title">Set up in 3 steps</h2>
        <ol className="cod-checks">
          <li className={liveSeen ? 'is-done' : ''}>
            <span className="cod-mark" aria-hidden="true">{liveSeen ? '✓' : '1'}</span>
            <span className="cod-checklabel">
              Add the COD button to your product page{liveSeen ? <span className="cod-sr"> (done)</span> : null}
              <span className="cod-help">{liveSeen ? `Live on your store · seen ${seenLabel(liveSeen)}.` : 'With your theme editor or Canvas (Sidekick).'}</span>
            </span>
            {!liveSeen && <button type="button" className="cod-checkbtn" aria-label="Set up the COD button" onClick={() => setOpen('button')}>Set up</button>}
          </li>
          <li className={orderCount ? 'is-done' : ''}>
            <span className="cod-mark" aria-hidden="true">{orderCount ? '✓' : '2'}</span>
            <span className="cod-checklabel">
              Get your first COD order{orderCount ? <span className="cod-sr"> (done)</span> : null}
              <span className="cod-help">{orderCount ? `${orderCount} order${orderCount === 1 ? '' : 's'} so far.` : 'Try it yourself on your store, then cancel it here.'}</span>
            </span>
          </li>
          <li className={offerOn ? 'is-done' : ''}>
            <span className="cod-mark" aria-hidden="true">{offerOn ? '✓' : '3'}</span>
            <span className="cod-checklabel">
              Offer a discount for paying online <span className="cod-opt">optional</span>{offerOn ? <span className="cod-sr"> (done)</span> : null}
              <span className="cod-help">Prepaid orders are rarely refused at the door, and you are paid sooner.</span>
            </span>
            {!offerOn && <button type="button" className="cod-checkbtn is-light" onClick={() => setView('prepaid')}>Set up</button>}
          </li>
        </ol>
      </section>

      <section className="cod-card cod-flush" aria-label="Settings">
        <div className={`cod-row${open === 'button' ? ' is-open' : ''}`}>
          <div className="cod-rowline">
          <button type="button" className="cod-rowhead" aria-expanded={open === 'button'} aria-label="COD button on your store" onClick={() => setOpen(open === 'button' ? '' : 'button')}>
            <span className="cod-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="8" width="18" height="8" rx="4" /><path d="M8 12h8" /></svg>
            </span>
            <span className="cod-rowcopy">
              <span className="cod-rowtitle">
                COD button on your store
                {codOn === false ? <span className="cod-badge is-off">Off</span> : liveSeen ? <span className="cod-badge">Live</span> : null}
              </span>
              <span className="cod-rowsummary">{codOn === false ? 'Off · customers don\u2019t see the COD button' : liveSeen ? `Live · seen ${seenLabel(liveSeen)} · theme editor or Canvas` : 'Not live yet · add it with your theme editor or Canvas (Sidekick)'}</span>
            </span>
          </button>
          {codOn === null ? null : (
            <button
              type="button"
              role="switch"
              aria-checked={codOn}
              aria-label="COD form on your store"
              title={codOn ? 'On: click to turn the COD form off' : 'Off: click to turn the COD form on'}
              className={`cod-switch${codOn ? ' is-on' : ''}`}
              onClick={toggleCod}
            ><span /></button>
          )}
          <button type="button" className="cod-rowaction" aria-label="Edit COD button on your store" onClick={() => setOpen(open === 'button' ? '' : 'button')}>{open === 'button' ? 'Close' : 'Edit'}</button>
          </div>
          {codSwitchMsg ? <p className="cod-switchmsg" role="status">{codSwitchMsg}</p> : null}
          {open === 'button' && (
            <div className="cod-rowbody">
              <CodButtonSetup shop={shop} seenAt={liveSeen} />
            </div>
          )}
        </div>
        <div className="cod-row">
          <div className="cod-rowline">
          <button type="button" className="cod-rowhead" aria-label="COD form design" onClick={() => setView('design')}>
            <span className="cod-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>
            </span>
            <span className="cod-rowcopy">
              <span className="cod-rowtitle">COD form design</span>
              <span className="cod-rowsummary">Words, colours and fields of the form, and the COD button&apos;s text and colour</span>
            </span>
          </button>
          <span className="cod-switch-gap" aria-hidden="true" />
          <button type="button" className="cod-rowaction" aria-label="Edit COD form design" onClick={() => setView('design')}>Edit</button>
          </div>
          {rowMsg && rowMsg.row === 'design' ? <p className={`cod-switchmsg${rowMsg.ok ? '' : ' is-bad'}`} role={rowMsg.ok ? 'status' : 'alert'}>{rowMsg.text}</p> : null}
        </div>
        <div className="cod-row">
          <div className="cod-rowline">
          <button type="button" className="cod-rowhead" aria-label="Prepaid offer" onClick={() => setView('prepaid')}>
            <span className="cod-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /><path d="M6 15h4" /></svg>
            </span>
            <span className="cod-rowcopy">
              <span className="cod-rowtitle">
                Prepaid offer
                {locked ? <span className="cod-lock">{offer.upgradePlan ? offer.upgradePlan.name : 'All-in-one'} plan</span>
                  : offerOn ? <span className="cod-badge">On</span> : null}
              </span>
              <span className="cod-rowsummary">{offerSummary}</span>
            </span>
          </button>
          <button type="button" role="switch" aria-checked={!!(s && s.enabled && !locked)} aria-label="Prepaid offer on or off"
            className={`cod-switch${(!!(s && s.enabled && !locked)) ? ' is-on' : ''}`} disabled={!s || !!locked || busyRow === 'prepaid'} onClick={() => toggleFeature('prepaid', 'Prepaid offer', `/api/prepaid-offer/${encodeURIComponent(shop)}`, { ...s, enabled: !s.enabled, value: Number(s.value), maxDiscount: Number(s.maxDiscount), minOrder: Number(s.minOrder) }, loadOffer)}><span /></button>
          <button type="button" className="cod-rowaction" aria-label="Edit Prepaid offer" onClick={() => setView('prepaid')}>{locked ? 'View' : 'Edit'}</button>
          </div>
          {rowMsg && rowMsg.row === 'prepaid' ? <p className={`cod-switchmsg${rowMsg.ok ? '' : ' is-bad'}`} role={rowMsg.ok ? 'status' : 'alert'}>{rowMsg.text}</p> : null}
        </div>
        <div className="cod-row">
          <div className="cod-rowline">
          <button type="button" className="cod-rowhead" aria-label="Partial COD" onClick={() => setView('partial')}>
            <span className="cod-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 3v9l6.4 6.4" /></svg>
            </span>
            <span className="cod-rowcopy">
              <span className="cod-rowtitle">
                Partial COD
                {partialLocked ? <span className="cod-lock">{partial.upgradePlanName || 'All-in-one'} plan</span>
                  : ps && ps.enabled ? <span className="cod-badge">On</span> : null}
              </span>
              <span className="cod-rowsummary">{partialSummary}</span>
            </span>
          </button>
          <button type="button" role="switch" aria-checked={!!(ps && ps.enabled && !partialLocked)} aria-label="Partial COD on or off"
            className={`cod-switch${(!!(ps && ps.enabled && !partialLocked)) ? ' is-on' : ''}`} disabled={!ps || partialLocked || busyRow === 'partial'} onClick={() => toggleFeature('partial', 'Partial COD', `/api/partial-cod/${encodeURIComponent(shop)}`, { enabled: !ps.enabled, advanceType: ps.advanceType, value: Number(ps.value), maxAdvance: Number(ps.maxAdvance) || 0, mustAbove: Number(ps.mustAbove) || 0 }, loadPartial)}><span /></button>
          <button type="button" className="cod-rowaction" aria-label="Edit Partial COD" onClick={() => setView('partial')}>{partialLocked ? 'View' : 'Edit'}</button>
          </div>
          {rowMsg && rowMsg.row === 'partial' ? <p className={`cod-switchmsg${rowMsg.ok ? '' : ' is-bad'}`} role={rowMsg.ok ? 'status' : 'alert'}>{rowMsg.text}</p> : null}
        </div>
        {otpInfo && otpInfo.available !== false && <div className="cod-row">
          <div className="cod-rowline">
          <button type="button" className="cod-rowhead" aria-label="Phone OTP and saved address" onClick={() => setView('otp')}>
            <span className="cod-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M10.5 18h3" /><path d="M9.5 10.5l1.8 1.8 3.4-3.6" /></svg>
            </span>
            <span className="cod-rowcopy">
              <span className="cod-rowtitle">
                Phone OTP &amp; saved address
                {otpLocked ? <span className="cod-lock">{otpInfo.upgradePlanName || 'All-in-one'} plan</span>
                  : otpLive ? <span className="cod-badge">On</span> : null}
              </span>
              <span className="cod-rowsummary">{otpSummary}</span>
            </span>
          </button>
          <button type="button" role="switch" aria-checked={!!(os && os.enabled && !otpLocked)} aria-label="Phone OTP on or off"
            className={`cod-switch${(!!(os && os.enabled && !otpLocked)) ? ' is-on' : ''}`} disabled={!os || otpLocked || busyRow === 'otp'} onClick={() => toggleFeature('otp', 'Phone OTP', `/api/cod-otp/${encodeURIComponent(shop)}`, { enabled: !os.enabled, mode: os.mode, above: Number(os.above) }, loadOtp)}><span /></button>
          <button type="button" className="cod-rowaction" aria-label="Edit Phone OTP and saved address" onClick={() => setView('otp')}>{otpLocked ? 'View' : 'Edit'}</button>
          </div>
          {rowMsg && rowMsg.row === 'otp' ? <p className={`cod-switchmsg${rowMsg.ok ? '' : ' is-bad'}`} role={rowMsg.ok ? 'status' : 'alert'}>{rowMsg.text}</p> : null}
        </div>}
        <div className="cod-row">
          <div className="cod-rowline">
          <button type="button" className="cod-rowhead" aria-label="Fake order check" onClick={() => setView('fake')}>
            <span className="cod-icon" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6l8-3z" /><path d="M12 8v5" /><path d="M12 16.5v.01" /></svg>
            </span>
            <span className="cod-rowcopy">
              <span className="cod-rowtitle">
                Fake order check
                {fs && fs.enabled ? <span className="cod-badge">On</span> : null}
              </span>
              <span className="cod-rowsummary">{fakeSummary}</span>
            </span>
          </button>
          <button type="button" role="switch" aria-checked={!!(fs && fs.enabled)} aria-label="Fake order check on or off"
            className={`cod-switch${(!!(fs && fs.enabled)) ? ' is-on' : ''}`} disabled={!fs || busyRow === 'fake'} onClick={() => toggleFeature('fake', 'Fake order check', `/api/fake-order-check/${encodeURIComponent(shop)}`, { enabled: !fs.enabled, action: fs.action }, loadFake)}><span /></button>
          <button type="button" className="cod-rowaction" aria-label="Edit Fake order check" onClick={() => setView('fake')}>Edit</button>
          </div>
          {rowMsg && rowMsg.row === 'fake' ? <p className={`cod-switchmsg${rowMsg.ok ? '' : ' is-bad'}`} role={rowMsg.ok ? 'status' : 'alert'}>{rowMsg.text}</p> : null}
        </div>
      </section>

      <CodOrders shop={shop} onOrders={(list) => setOrderCount(list.length)} />
    </div>
  );
}

const CSS = `
.cod-page{max-width:1000px;margin:0 auto;padding:16px 16px 48px;display:flex;flex-direction:column;gap:16px;font-family:Inter,-apple-system,BlinkMacSystemFont,'San Francisco','Segoe UI',Roboto,'Helvetica Neue',sans-serif;-webkit-font-smoothing:antialiased;color:#303030}
.cod-head{padding:4px 2px 0}
.cod-h1{font-size:20px;line-height:28px;font-weight:650;margin:0;letter-spacing:-.01em}
.cod-subtitle{font-size:13px;line-height:20px;color:#616161;margin:2px 0 0}
.cod-card{background:#fff;border-radius:12px;padding:16px;box-shadow:0 1px 0 0 rgba(26,26,26,.07),inset 0 -1px 0 0 rgba(0,0,0,.08),inset 1px 0 0 0 rgba(0,0,0,.04),inset -1px 0 0 0 rgba(0,0,0,.04)}
.cod-flush{padding:0}
.cod-title{font-size:14px;line-height:20px;font-weight:650;margin:0}
.cod-help{display:block;font-size:13px;line-height:20px;color:#616161;font-weight:450}
.cod-opt{font-weight:400;color:#8A8A8A;font-size:12px;margin-left:2px}
.cod-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.cod-checks{list-style:none;margin:12px 0 0;padding:0}
.cod-checks li{display:flex;align-items:center;gap:12px;padding:8px 0;border-top:1px solid #F1F1F1}
.cod-checks li:first-child{border-top:0}
.cod-mark{width:24px;height:24px;border-radius:50%;border:1.5px solid #B5B5B5;color:#616161;font-size:12px;font-weight:650;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.cod-checks li.is-done .cod-mark{border-color:#0C5132;background:#CDFEE1;color:#0C5132}
.cod-checks li.is-done .cod-checklabel{color:#616161}
.cod-checklabel{flex:1;min-width:0;font-size:13px;line-height:20px;font-weight:550}
.cod-checkbtn{height:30px;display:inline-flex;align-items:center;padding:0 12px;border-radius:8px;border:0;background:#303030;color:#fff;font-size:13px;font-weight:550;text-decoration:none;white-space:nowrap;cursor:pointer;font-family:inherit}
.cod-checkbtn:hover{background:#1A1A1A}
.cod-checkbtn.is-light{background:#fff;color:#303030;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3}
.cod-checkbtn.is-light:hover{background:#F7F7F7}
.cod-checkbtn:focus-visible,.cod-rowhead:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.cod-row{border-top:1px solid #EBEBEB}
.cod-row:first-child{border-top:0}
.cod-rowhead{display:flex;align-items:center;gap:12px;width:100%;padding:14px 16px;border:0;background:transparent;text-align:left;cursor:pointer;font-family:inherit;border-radius:12px}
.cod-rowhead:hover{background:#FAFAFA}
.cod-icon{width:32px;height:32px;border-radius:8px;background:#F1F1F1;color:#4A4A4A;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.cod-row.is-open .cod-icon{background:#303030;color:#fff}
.cod-rowcopy{display:flex;flex-direction:column;flex:1;min-width:0}
.cod-rowtitle{display:flex;align-items:center;gap:8px;font-size:14px;line-height:20px;font-weight:650;color:#303030}
.cod-rowsummary{font-size:13px;line-height:20px;color:#616161}
.cod-rowaction{font-size:13px;font-weight:550;color:#303030;flex-shrink:0;height:30px;display:inline-flex;align-items:center;padding:0 12px;border-radius:8px;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3;background:#fff}
.cod-row.is-open .cod-rowaction{box-shadow:none;background:transparent;color:#616161}
.cod-rowbody{padding:0 16px 4px 60px}
.cod-rowbody section{margin-top:0!important}
.cod-rowline{display:flex;align-items:center;gap:4px;padding-right:16px}
.cod-rowline .cod-rowhead{flex:1;min-width:0}
.cod-switch{flex-shrink:0;width:36px;height:22px;border-radius:11px;border:0;padding:0;background:#B5B5B5;position:relative;cursor:pointer;transition:background .15s}
.cod-switch span{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .15s}
.cod-switch.is-on{background:#29845A}
.cod-switch.is-on span{transform:translateX(14px)}
.cod-switch:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.cod-switchmsg{margin:-6px 16px 10px 64px;font-size:12px;color:#616161}
.cod-badge.is-off{background:#E3E3E3;color:#4A4A4A}
.cod-rowline .cod-rowaction{border:0;cursor:pointer;font-family:inherit;margin-left:8px}
.cod-rowline .cod-rowaction:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.cod-switch:disabled{opacity:.45;cursor:default}
.cod-switch-gap{width:36px;flex-shrink:0}
.cod-switchmsg.is-bad{color:#8E1F0B}
.cod-badge{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:8px;background:#CDFEE1;color:#0C5132;font-size:12px;font-weight:550}
.cod-lock{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:8px;background:#EBEBEB;color:#4A4A4A;font-size:12px;font-weight:550}
@media (max-width:640px){
  .cod-checks li{flex-wrap:wrap}.cod-checklabel{flex-basis:calc(100% - 40px)}.cod-checks .cod-checkbtn{margin-left:36px}
  .cod-rowbody{padding:0 12px 4px}.cod-rowhead{padding:12px}
}
`;
