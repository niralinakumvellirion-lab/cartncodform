'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { withoutWhatsApp } from './model';

const NUMBERS = ({ messages, days, dayCount, monthStart }) => ({
  of: Object.fromEntries(messages.map((m) => [m.id, m.numbers])), days, dayCount, monthStart,
});
// Only the settings of a message; its numbers belong to a month.
const bare = ({ numbers, ...m }) => m;

/**
 * The page's data and every change to it. A change shows at once and is put back, with the reason in `error`,
 * when the server refuses it. Changes to the same message are sent one after another.
 */
export default function useAutomation(shop) {
  const base = `/api/automation/${encodeURIComponent(shop)}`;
  const [page, setPage] = useState(null); // { enabled, isNew, store, whatsapp, limits, messages }
  const [numbers, setNumbers] = useState({}); // month -> { of: { id: { way: numbers } }, days, dayCount, monthStart }
  const [failed, setFailed] = useState('');
  const [error, setError] = useState('');
  const queue = useRef({});
  const latest = useRef({});

  const load = useCallback(async (month = 'now') => {
    try {
      const d = await apiGet(`${base}/page?month=${month}`);
      const messages = d.whatsapp.available ? d.messages : withoutWhatsApp(d.messages);
      setNumbers((n) => ({ ...n, [month]: NUMBERS({ ...d, messages }) }));
      setPage({ ...d, messages: messages.map(bare) });
      setFailed('');
      return d;
    } catch (e) {
      setFailed(e.message || 'Could not load your messages.');
      return null;
    }
  }, [base]);

  useEffect(() => { if (shop) load(); }, [shop, load]);

  const put = useCallback((m) => setPage((p) => {
    const [clean] = p.whatsapp.available ? [m] : withoutWhatsApp([m]);
    return { ...p, messages: p.messages.map((x) => (x.id === m.id ? bare(clean) : x)) };
  }), []);

  /** body: { ways?, timing?, words? }. show(message) is how it looks until the server answers. -> saved? */
  const saveMessage = useCallback((before, body, show) => {
    const { id } = before;
    const turn = (latest.current[id] || 0) + 1;
    latest.current[id] = turn;
    if (show) setPage((p) => ({ ...p, messages: p.messages.map((x) => (x.id === id ? show(x) : x)) }));
    const send = async () => {
      try {
        const { message } = await apiSend(`${base}/messages/${id}`, 'PATCH', body);
        if (latest.current[id] === turn) put(message);
        setError('');
        return '';
      } catch (e) {
        const text = e.message || 'Could not save. Please try again.';
        if (show && latest.current[id] === turn) {
          setPage((p) => ({ ...p, messages: p.messages.map((x) => (x.id === id ? before : x)) }));
          setError(text);
        }
        return text;
      }
    };
    queue.current[id] = (queue.current[id] || Promise.resolve()).then(send);
    return queue.current[id];
  }, [base, put]);

  const savePage = useCallback(async (body, show) => {
    let before;
    setPage((p) => { before = p; return show(p); });
    try {
      const { enabled, limits } = await apiSend(`${base}/page`, 'PATCH', body);
      setPage((p) => ({ ...p, enabled, limits }));
      setError('');
    } catch (e) {
      setPage((p) => ({ ...p, enabled: before.enabled, limits: before.limits }));
      setError(e.message || 'Could not save. Please try again.');
    }
  }, [base]);

  // Words the AI has not written yet are written when the seller opens the message (once, then they are kept).
  const asked = useRef({});
  const write = useCallback(async (id) => {
    if (asked.current[id]) return;
    asked.current[id] = true;
    try {
      put((await apiGet(`${base}/messages/${id}`)).message);
    } catch (e) {
      asked.current[id] = false;
      setError(e.message || 'Could not load this message.');
    }
  }, [base, put]);

  return { page, numbers, failed, error, setError, load, saveMessage, savePage, write };
}
