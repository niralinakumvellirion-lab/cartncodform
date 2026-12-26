'use client';

import React, { useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import CodButtonSetup from '../components/CodButtonSetup';
import { Button, Note, Page, Switch, Window, leaveFirst } from '../look';
import CodOrders from './CodOrders';
import PrepaidOffer from './PrepaidOffer';
import PartialCod from './PartialCod';
import FakeOrderCheck from './FakeOrderCheck';
import CodOtp from './CodOtp';
import CodFormDesign from './CodFormDesign';
import { CodStyle, TITLE, TabName } from './CodParts';

/**
 * The Cash on delivery page. Phase 191: one page with a tab for the orders and for each part of the COD form. A tab
 * shows whether its part is on (a dot after its name). Phase 193: the title line and the note under it are the same on
 * every tab; a part's own switch is the first line of its tab.
 */
/** Phase F1: a link can open one part directly (?view=prepaid|partial|otp|fake|design), e.g. from Features. */
export function initialView() {
  if (typeof window === 'undefined') return 'home';
  const v = new URLSearchParams(window.location.search).get('view');
  return ['prepaid', 'partial', 'otp', 'fake', 'design'].includes(v) ? v : 'home';
}

const ON = { tone: 'ok', text: 'On' };
const lock = (plan) => ({ tone: 'lock', text: `${plan || 'All-in-one'} plan` });

/** Phone OTP on its tab. Phase W6f: "On" only when the form really asks: switched on but nothing to send it with is not live. */
function otpState(d) {
  if (!d) return null;
  if (d.allowed === false) return lock(d.upgradePlanName);
  if (!d.settings.enabled) return null;
  if (d.channel !== null) return ON;
  // Phase 178: this month's SMS are used up and there is no WhatsApp.
  return { tone: 'wait', text: d.smsReady && d.used >= d.quota ? 'Paused' : 'Not live yet' };
}

export default function CodHome({ shop }) {
  const [tab, setTab] = useState(initialView); // home · design · otp · fake · partial · prepaid
  const [setup, setSetup] = useState(false); // the window with the steps for the COD button
  const [orderCount, setOrderCount] = useState(null);
  const [offerHint, setOfferHint] = useState(true);
  // Phase 140: the seller's On/Off switch for the COD form (null until loaded).
  const [codOn, setCodOn] = useState(null);
  const [codSwitchMsg, setCodSwitchMsg] = useState(null); // { ok, text }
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
    setCodSwitchMsg(null);
    Promise.resolve()
      .then(() => apiSend(`/api/cod/${encodeURIComponent(shop)}/switch`, 'PUT', { on: next }))
      .then((d) => {
        setCodOn(d && typeof d.on === 'boolean' ? d.on : next);
        setCodSwitchMsg({ ok: true, text: next ? 'COD form is on. Customers see the COD button again.' : 'COD form is off. Customers no longer see the COD button.' });
      })
      .catch(() => { setCodOn(!next); setCodSwitchMsg({ ok: false, text: 'Could not save. Please try again.' }); });
  }

  // What each part answers: is it on, is it in the plan. Asked again when the seller leaves its tab.
  const [offer, setOffer] = useState(null); // also handed to the offer's tab
  const [partial, setPartial] = useState(null); // Phase 111; also when the COD form was last seen on the store (phase 112)
  const [otpInfo, setOtpInfo] = useState(null); // Phase 113
  const [fakeInfo, setFakeInfo] = useState(null); // Phase 117
  function load(path, set) {
    if (!shop) return () => {};
    let cancelled = false;
    apiGet(`/api/${path}/${encodeURIComponent(shop)}`)
      .then((d) => { if (!cancelled && d && d.settings) set(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }
  const PARTS = { prepaid: ['prepaid-offer', setOffer], partial: ['partial-cod', setPartial], otp: ['cod-otp', setOtpInfo], fake: ['fake-order-check', setFakeInfo] };
  useEffect(() => load(...PARTS.prepaid), [shop]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => load(...PARTS.partial), [shop]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => load(...PARTS.otp), [shop]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => load(...PARTS.fake), [shop]); // eslint-disable-line react-hooks/exhaustive-deps
  // Phase 112c: back from the theme editor tab -> check "Live on your store" again (only while not live).
  const liveSeen = (partial && partial.codFormSeenAt) || null;
  const notLive = !liveSeen;
  useEffect(() => {
    if (!shop || !notLive || typeof window === 'undefined') return undefined;
    const again = () => { if (document.visibilityState !== 'hidden') load(...PARTS.partial); };
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('focus', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [shop, notLive]); // eslint-disable-line react-hooks/exhaustive-deps

  function go(next) {
    if (next === tab) return;
    leaveFirst(() => {
      if (PARTS[tab]) load(...PARTS[tab]);
      setTab(next);
    });
  }

  // Phase 129: a store that can't send a code (available: false) doesn't get the Phone OTP tab.
  const noOtp = !!(otpInfo && otpInfo.available === false);
  const view = tab === 'otp' && noOtp ? 'home' : tab;
  const offerOn = !!(offer && offer.settings.enabled && offer.allowed !== false);
  const state = {
    otp: otpState(otpInfo),
    fake: fakeInfo && fakeInfo.settings.enabled ? ON : null,
    partial: !partial ? null : partial.allowed === false ? lock(partial.upgradePlanName) : partial.settings.enabled ? ON : null,
    prepaid: !offer ? null : offer.allowed === false ? lock(offer.upgradePlan && offer.upgradePlan.name) : offerOn ? ON : null,
  };
  const tabs = [
    ['home', 'Orders', 'look'], ['design', 'Form design', 'cart'], ['otp', 'Phone OTP', 'back'],
    ['fake', 'Fake order check', 'cart'], ['partial', 'Partial COD', 'look'], ['prepaid', 'Prepaid offer', 'done'],
  ].filter(([id]) => id !== 'otp' || !noOtp).map(([id, name, tone]) => ({
    id, tone, count: id === 'home' ? orderCount : null, name: <TabName id={id} open={id === view} state={state[id]}>{name}</TabName>,
  }));
  const openSetup = () => setSetup(true);

  const formSwitch = codOn === null ? null : (
    <span className="lo-on">COD form on your store<Switch on={codOn} label="COD form on your store" onChange={toggleCod} /></span>
  );
  // One line at a time: what the switch just did, else (with the orders) the next step of setting the page up.
  const switchNote = codSwitchMsg ? (
    <div role="status"><Note icon={codSwitchMsg.ok ? 'done' : 'price'} onClose={() => setCodSwitchMsg(null)}>{codSwitchMsg.text}</Note></div>
  ) : codOn === false ? (
    <Note icon="price"><b>The COD form is off.</b> Customers don’t see the COD button.</Note>
  ) : null;
  const nextNote = switchNote ? null : partial && !liveSeen ? (
    <Note icon="home" action={<Button small aria-label="Set up the COD button" onClick={openSetup}>Set up</Button>}>
      <b>Add the COD button to your product page.</b> Customers can order with cash on delivery as soon as it is there.
    </Note>
  ) : offerHint && liveSeen && orderCount > 0 && offer && !offerOn ? (
    <Note icon="price" onClose={() => setOfferHint(false)} action={<Button kind="l" small aria-label="Set up the prepaid offer" onClick={() => go('prepaid')}>Set up</Button>}>
      <b>Offer a discount for paying online.</b> Prepaid orders are rarely refused at the door, and you are paid sooner.
    </Note>
  ) : null;
  const frame = { tabs, tab: view, onTab: go, right: formSwitch, note: switchNote };

  return (
    <>
      {view === 'partial' ? <PartialCod shop={shop} frame={frame} onSaved={setPartial} onSetupButton={openSetup} />
        : view === 'otp' ? <CodOtp shop={shop} frame={frame} onSaved={setOtpInfo} />
          : view === 'design' ? <CodFormDesign shop={shop} frame={frame} seenAt={liveSeen} onSetupButton={openSetup} />
            : view === 'fake' ? <FakeOrderCheck shop={shop} frame={frame} onSaved={setFakeInfo} />
              : view === 'prepaid' ? <PrepaidOffer shop={shop} initialData={offer} frame={frame} onSaved={setOffer} />
                : (
                  <Page title={TITLE} {...frame}>
                    <CodStyle />
                    {nextNote}
                    <CodOrders shop={shop} live={!!liveSeen} onOrders={(list) => setOrderCount(list.length)} />
                  </Page>
                )}
      {setup ? (
        <Window title="Put the COD button on your store" onClose={() => setSetup(false)}>
          <CodButtonSetup shop={shop} seenAt={liveSeen} />
        </Window>
      ) : null}
    </>
  );
}
