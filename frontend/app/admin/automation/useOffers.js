'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { STEPS, bare, change, isPick, pickProduct, same, wordsOf } from './offerModel';

const NONE = { got: 0, waiting: 0, used: 0, earned: 0 };

/**
 * The Offers tab (phase 186): the store's offers and the one being written. `active`: the tab is open.
 * Nothing is saved until "Start offer" or "Save"; a switch in the list saves at once.
 */
export default function useOffers(shop, { active, month, linked, onError }) {
  const base = `/api/automation/${encodeURIComponent(shop)}/offers`;
  const [data, setData] = useState({}); // month -> the server's answer
  const [failed, setFailed] = useState('');
  const [row, setRow] = useState(''); // the offer or idea shown beside the list
  const [make, setMake] = useState(null); // { id, was, now }: the offer being written, and how it was
  const [step, setStep] = useState(0);
  const [place, setPlace] = useState('track');
  const [draft, setDraft] = useState(null); // the words of one step while they change
  const [busy, setBusy] = useState(false);
  const [tested, setTested] = useState('');
  const [refused, setRefused] = useState('');

  const load = useCallback(async (m) => {
    setFailed('');
    try {
      const d = await apiGet(`${base}?month=${m}`);
      setData((x) => ({ ...x, [m]: d }));
    } catch (e) {
      setFailed(e.message || 'Could not load your offers.');
    }
  }, [base]);
  const asked = useRef({});
  useEffect(() => {
    if (!active || asked.current[month]) return;
    asked.current[month] = true;
    load(month);
  }, [active, month, load]);

  const shown = data[month] || null;
  const put = (offer) => setData((all) => Object.fromEntries(Object.entries(all).map(([m, d]) => {
    const had = d.offers.find((o) => o.id === offer.id);
    const next = m === 'now' ? offer : { ...offer, numbers: had ? had.numbers : NONE, sent: had ? had.sent : {} };
    return [m, { ...d, offers: had ? d.offers.map((o) => (o.id === offer.id ? next : o)) : [next, ...d.offers] }];
  })));

  const turn = async (o, enabled) => {
    put({ ...o, enabled });
    try {
      put((await apiSend(`${base}/${o.id}`, 'PATCH', { enabled })).offer);
      onError('');
    } catch (e) {
      put(o);
      onError(e.message || 'Could not save. Please try again.');
    }
  };

  const reset = useCallback(() => { setMake(null); setDraft(null); setRefused(''); setTested(''); }, []);
  const open = (o, id) => { const now = bare(o); setMake({ id: id || null, was: now, now }); setStep(0); setPlace('track'); setDraft(null); setRefused(''); setTested(''); };
  const undo = () => { setMake((m) => ({ ...m, now: m.was })); setDraft(null); setRefused(''); setTested(''); };
  const edit = (now) => { setMake((m) => ({ ...m, now })); setRefused(''); setTested(''); };
  const picking = useRef(false); // Shopify queues its product list: typing "cho" in the choice would open it three times
  const set = async (key, value) => {
    if (!isPick(value)) { edit(change(make.now, key, value)); return; }
    if (picking.current) return;
    picking.current = true;
    try {
      const p = await pickProduct();
      if (p) edit(change(make.now, key, value, p));
    } catch (e) {
      setRefused(e.message || 'Could not open your products. Please try again.');
    }
    picking.current = false;
  };
  const go = (i) => { setStep(i); setTested(''); if (i > 3 && place === 'track') setPlace(linked ? 'whatsapp' : 'push'); };
  const flip = (key) => { const off = make.now.off; edit({ ...make.now, off: off.includes(key) ? off.filter((k) => k !== key) : [...off, key] }); };

  const kept = make && shown && (place === 'push' || place === 'email') ? wordsOf(make.now, step, place, { texts: shown, messages: [] }) : null;
  const wordsChanged = !!draft && !!kept && (draft.title !== kept.title || draft.body !== kept.body);
  const wordsReady = wordsChanged && !!draft.title.trim() && !!draft.body.trim();
  /** The offer with the words being changed in it. */
  const withWords = () => {
    if (!wordsReady) return make.now;
    const { key } = STEPS[step];
    return { ...make.now, words: { ...make.now.words, [key]: { ...make.now.words[key], [place]: { title: draft.title.trim(), body: draft.body.trim() } } } };
  };
  const keepWords = () => { edit(withWords()); setDraft(null); };

  const save = async () => {
    setBusy(true);
    setRefused('');
    try {
      const now = withWords();
      const { offer } = make.id ? await apiSend(`${base}/${make.id}`, 'PATCH', now) : await apiSend(base, 'POST', now);
      put(offer);
      setRow(offer.id);
      reset();
    } catch (e) {
      setRefused(e.message || 'Could not save. Please try again.');
    }
    setBusy(false);
  };
  const test = async () => {
    setBusy(true);
    setRefused('');
    try {
      await apiSend(`${base}/test`, 'POST', { offer: make.now, step: STEPS[step].key });
      setTested('sent');
    } catch (e) {
      setRefused(e.message || 'The email could not go out. Please try again.');
    }
    setBusy(false);
  };

  const unchanged = !!make && same(make.now, make.was);
  return {
    data: shown, failed, load: () => load(month), row, setRow, turn,
    make, open, reset, undo, set, step, go, flip, place, setPlace: (p) => { setPlace(p); setTested(''); },
    kept, draft, setDraft: (d) => { setDraft(d); setRefused(''); }, wordsChanged, wordsReady, keepWords,
    save, test, busy, tested, refused, unchanged, changed: wordsChanged || (!!make && !unchanged),
  };
}
