'use client';

// The messages the app sends by itself (ScheduledJob): the ones still waiting, which can go out now or be cancelled,
// and the ones that went out.
import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { MESSAGE_NAMES } from '../components/messageNames';
import { Button, Empty, Icon, Loading, MessagePhone } from '../look';
import { WAYS, wayOf } from './parts';

const LIMIT = 20;
const STATUS = {
  pending: { label: 'Waiting', tone: 'is-wait' },
  sent: { label: 'Sent', tone: '' },
  failed: { label: 'Failed', tone: 'is-bad' },
  cancelled: { label: 'Cancelled', tone: '' },
  skipped: { label: 'Not sent', tone: '' },
};

const jobName = (job) => {
  const s = MESSAGE_NAMES[job.signalType] || String(job.signalType || 'message').replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** An email, else the end of the customer's number here (the same one every time), else Anonymous. */
const whoOf = (job) => job.email || (job.profileId ? `Customer #${String(job.profileId).slice(-6)}` : 'Anonymous');

function whenOf(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}`;
}

/** The list and what can be done with it. status: all | pending | sent */
export function useAutomatic(shop, open) {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(0);
  const [jobs, setJobs] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState({}); // how many wait and how many went out, whatever the list shows
  const [busy, setBusy] = useState(null);
  const [results, setResults] = useState({});
  const [round, setRound] = useState(0); // one up: read everything again
  const [picked, setPicked] = useState(null);

  useEffect(() => {
    if (!shop || !open) return undefined;
    let cancelled = false;
    setLoading(true);
    apiGet(`/api/queue/${encodeURIComponent(shop)}?status=${encodeURIComponent(status)}&page=${page}`)
      .then((data) => { if (!cancelled) { setJobs(data.jobs || []); setTotal(data.total || 0); } })
      .catch(() => { if (!cancelled) { setJobs([]); setTotal(0); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [shop, open, status, page, round]);

  // The endpoint counts one status at a time.
  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    Promise.all(['pending', 'sent'].map((s) => apiGet(`/api/queue/${encodeURIComponent(shop)}?status=${s}&page=0`).catch(() => null)))
      .then(([pending, sent]) => { if (!cancelled) setCounts({ pending: pending?.total ?? 0, sent: sent?.total ?? 0 }); });
    return () => { cancelled = true; };
  }, [shop, round]);

  async function act(jobId, what, done) {
    setBusy(jobId);
    try {
      await apiSend(`/api/queue/${encodeURIComponent(shop)}/${jobId}/${what}`, 'POST', {});
      setResults((all) => ({ ...all, [jobId]: { ok: true, text: done } }));
      setRound((n) => n + 1);
    } catch (e) {
      setResults((all) => ({ ...all, [jobId]: { ok: false, text: 'That did not work' } }));
    } finally {
      setBusy(null);
    }
  }

  return {
    status, page, jobs, total, loading, counts, busy, results, picked, setPage, setPicked,
    setStatus: useCallback((s) => { setStatus(s); setPage(0); }, []), // a short list has no page 5
    refresh: () => setRound((n) => n + 1),
    sendNow: (id) => act(id, 'send-now', 'On its way'),
    cancel: (id) => act(id, 'cancel', 'Cancelled'),
  };
}

/** The message as the customer got it, or will get it. */
export function JobSeen({ job, store }) {
  const p = job.payload || {};
  const way = wayOf(job);
  const title = way === 'email' ? p.subject || p.title : p.title;
  const body = way === 'whatsapp' ? job.messageText || p.body : p.body;
  if (!title && !body) {
    return <div className="qu-no"><b>{jobName(job)}</b><p>{job.status === 'pending' ? 'The words are filled in when it goes out.' : 'The words of this message were not kept.'}</p></div>;
  }
  return <MessagePhone way={way} title={title} body={body} photo={p.imageUrl} store={store} />;
}

export function AutomaticList({ a, now, phone }) {
  if (a.loading) return <Loading label="Loading the messages" />;
  if (!a.jobs.length) {
    return a.status === 'pending' ? <Empty title="Nothing is waiting" /> : (
      <Empty title={a.status === 'sent' ? 'Nothing sent yet' : 'No automatic messages yet'} action={<Button href="/admin/automation">Set up Automation</Button>}>Messages the app sends by itself show up here, first waiting and then sent.</Empty>
    );
  }
  const from = a.page * LIMIT + 1;
  const to = Math.min((a.page + 1) * LIMIT, a.total);
  return (
    <>
      <div className="lo-hd qu-jo"><span>Customer</span><span>Message</span><span>When</span><span>Result</span></div>
      <ul>
        {a.jobs.map((job) => {
          const way = WAYS[wayOf(job)];
          const status = STATUS[job.status] || STATUS.skipped;
          const on = now && now._id === job._id;
          const result = a.results[job._id];
          return (
            <li key={job._id} className={`lo-ro${on ? ' is-now' : ''}`}>
              <div className="lo-rw qu-jo">
                <span className={`lo-sq ${way.tone}`}><Icon name={way.icon} /></span>
                <button type="button" className="lo-nm" title={whoOf(job)} aria-pressed={!!on} onClick={() => a.setPicked(on && phone ? null : job._id)}>{whoOf(job)}<small>{jobName(job)}<em>, {whenOf(job.runAt)}</em></small></button>
                <span className="qu-w">{jobName(job)}</span>
                <span className="lo-co">{whenOf(job.runAt)}</span>
                <span className="qu-r"><span className={`lo-ch ${status.tone}`}>{status.label}</span></span>
              </div>
              {on && (job.status === 'pending' || phone) ? (
                <div className="qu-ac">
                  {phone ? <Button kind="l" small onClick={a.see}>See message</Button> : null}
                  {job.status === 'pending' ? (
                    <>
                      <Button small disabled={a.busy === job._id} onClick={() => a.sendNow(job._id)}>Send now</Button>
                      <Button kind="bad" small disabled={a.busy === job._id} onClick={() => a.cancel(job._id)}>Cancel</Button>
                    </>
                  ) : null}
                  {result ? <span className={result.ok ? 'lo-q' : 'lo-er'} role="status">{result.text}</span> : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {a.total > LIMIT ? (
        <div className="lo-foot">
          <Button kind="l" small disabled={a.page === 0} onClick={() => a.setPage(a.page - 1)}>Previous</Button>
          <span className="lo-q">{from} to {to} of {a.total.toLocaleString('en-IN')}</span>
          <Button kind="l" small disabled={to >= a.total} onClick={() => a.setPage(a.page + 1)}>Next</Button>
        </div>
      ) : null}
    </>
  );
}
