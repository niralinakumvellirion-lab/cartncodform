'use client';

// One planned message of the Queue (/admin/queue/<id>): when it goes out and to how many people, or who got it.
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { apiGet } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import { useQuietHoursSettings } from '../components/QuietHoursWarning';
import { Button, Empty, Icon, Loading, Note, Numbers, Page, Pick, Section, Side } from '../look';
import { dayOf, farOff, longDay, shortDay, timeOf, zoneNote } from '../queue/dates';
import { Seen, WAYS, audienceOf, statusOf, wayOf } from '../queue/parts';
import { QUEUE_CSS } from '../queue/styles';

const LIMIT = 20;
const OUTCOMES = { delivered: { label: 'Delivered', tone: 'is-ok' }, failed: { label: 'Not delivered', tone: 'is-bad' } };
const whoOf = (r) => r.email || `Customer #${(r.subscriptionTokenMasked || r.cartToken || '?????').slice(-5)}`;
const num = (n) => Number(n || 0).toLocaleString('en-IN');

export default function FestivalDetail({ shop, festivalId }) {
  const router = useRouter();
  const { timezone: tz, store } = useQuietHoursSettings(shop);
  const navigate = (path) => router.push(`${path}${path.includes('?') ? '&' : '?'}shop=${encodeURIComponent(shop)}`);
  const base = `/api/queue/${encodeURIComponent(shop)}/festival`;

  // There is no endpoint for one item: it comes out of the list the calendar reads, and with it the other dates of the
  // same campaign (one item per date, linked by groupId).
  const [item, setItem] = useState(null);
  const [itemLoading, setItemLoading] = useState(true);
  const [itemError, setItemError] = useState('');
  const [siblings, setSiblings] = useState([]);

  const loadItem = useCallback(async (ctl) => {
    if (!shop || !festivalId) { setItemLoading(false); return; }
    setItemLoading(true);
    setItemError('');
    try {
      const items = (await apiGet(base)).items || [];
      if (ctl?.aborted) return;
      const found = items.find((i) => i._id === festivalId) || null;
      setItem(found);
      setSiblings(found && found.groupId ? items.filter((i) => i.groupId === found.groupId).sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt)) : []);
    } catch (e) {
      if (!ctl?.aborted) setItemError(e.message || 'The message could not be loaded.');
    } finally {
      if (!ctl?.aborted) setItemLoading(false);
    }
  }, [shop, festivalId, base]);

  useEffect(() => {
    const ctl = { aborted: false };
    loadItem(ctl);
    return () => { ctl.aborted = true; };
  }, [loadItem]);

  // summary: what happened to a sent one. preview: how many people would get a planned notification right now.
  const [summary, setSummary] = useState(null);
  const [preview, setPreview] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState('');

  const loadSummary = useCallback(async (ctl) => {
    if (!shop || !festivalId) { setSummaryLoading(false); return; }
    setSummaryLoading(true);
    setSummaryError('');
    try {
      const data = await apiGet(`${base}/${encodeURIComponent(festivalId)}/summary`);
      if (ctl?.aborted) return;
      setSummary(data.summary || null);
      setPreview(data.preview || null);
    } catch (e) {
      if (!ctl?.aborted) setSummaryError(e.message || 'The numbers could not be loaded.');
    } finally {
      if (!ctl?.aborted) setSummaryLoading(false);
    }
  }, [shop, festivalId, base]);

  useEffect(() => {
    const ctl = { aborted: false };
    loadSummary(ctl);
    return () => { ctl.aborted = true; };
  }, [loadSummary]);

  const [outcome, setOutcome] = useState('all');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [rowsLoading, setRowsLoading] = useState(true);
  const [rowsError, setRowsError] = useState('');
  const sent = !!item && item.status === 'sent';

  const loadRecipients = useCallback(async (ctl) => {
    if (!sent) return; // nobody got it yet
    setRowsLoading(true);
    setRowsError('');
    try {
      const only = outcome !== 'all' ? `&outcome=${encodeURIComponent(outcome)}` : '';
      const data = await apiGet(`${base}/${encodeURIComponent(festivalId)}/recipients?page=${page}${only}`);
      if (ctl?.aborted) return;
      setRows(data.rows || []);
      setTotal(data.total || 0);
    } catch (e) {
      if (!ctl?.aborted) setRowsError(e.message || 'The list could not be loaded.');
    } finally {
      if (!ctl?.aborted) setRowsLoading(false);
    }
  }, [sent, base, festivalId, outcome, page]);

  useEffect(() => {
    const ctl = { aborted: false };
    loadRecipients(ctl);
    return () => { ctl.aborted = true; };
  }, [loadRecipients]);

  const back = { label: 'Queue', href: '/admin/queue' };
  if (itemLoading) return <Page title="Message" back={back}><Loading label="Loading the message" /></Page>;
  if (!item) {
    return (
      <Page title="Message" back={back} note={itemError ? <Note bad action={<Button small onClick={() => loadItem()}>Try again</Button>}>{itemError}</Note> : null}>
        {itemError ? null : <Empty title="This message is not in the queue" action={<Button href="/admin/queue">Open the queue</Button>}>It may have been deleted.</Empty>}
      </Page>
    );
  }

  const today = dayOf(new Date(), tz);
  const status = statusOf(item, today, tz);
  const day = dayOf(item.scheduledAt, tz);
  const at = `${shortDay(dayOf(item.sentAt || item.scheduledAt, tz))}, ${timeOf(item.sentAt || item.scheduledAt, tz)}`;
  const failed = (text, again) => <Note bad action={<Button small onClick={again}>Try again</Button>}>{text}</Note>;

  function planned() {
    if (summaryLoading) return <Loading label="Loading the numbers" />;
    const facts = [
      ['Who gets it', audienceOf(item)],
      wayOf(item) === 'push' ? ['A tap opens', (item.targetType === 'product' && item.productTitle) || 'Your store'] : null,
      wayOf(item) === 'email' && item.subject ? ['Subject line', item.subject] : null,
      zoneNote(tz) ? ['Time', zoneNote(tz)] : null,
    ].filter(Boolean);
    return (
      <Section title={`${longDay(day)}, ${timeOf(item.scheduledAt, tz)}`} note={item.status === 'cancelled' ? null : farOff(day, today)}>
        {preview && preview.total === 0 ? <p className="qd-no"><Icon name="push" />Nobody has allowed notifications yet, so this reaches no one.</p>
          : preview ? (
            <div className="qd-nu">
              <Numbers items={[{ name: preview.total === 1 ? 'person gets it' : 'people get it', value: `About ${num(preview.total)}` }, { name: 'on a phone', value: num(preview.mobile) }, { name: 'on a computer', value: num(preview.desktop) }]} />
              <p className="lo-q">More people can allow notifications until it goes out, so the number can still change.</p>
            </div>
          ) : null}
        <dl className="qd-fa">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      </Section>
    );
  }

  function recipients() {
    if (rowsLoading) return <Loading label="Loading the customers" />;
    if (rowsError) return <Empty title="The list could not be loaded" action={<Button onClick={() => loadRecipients()}>Try again</Button>} />;
    if (!rows.length) {
      return outcome === 'all' ? <Empty title="No list for this one">It went out, but who got it was not kept.</Empty>
        : <Empty title={outcome === 'failed' ? 'It reached everyone' : 'Nobody got it'} />;
    }
    const from = page * LIMIT + 1;
    const to = Math.min((page + 1) * LIMIT, total);
    return (
      <>
        <div className="lo-hd qd"><span>Customer</span><span>When</span><span>Result</span></div>
        <ul>
          {rows.map((r) => {
            const way = WAYS[wayOf(r)];
            const result = OUTCOMES[r.outcome] || { label: 'Sent', tone: '' };
            return (
              <li key={r._id} className="lo-ro">
                <div className="lo-rw qd">
                  <span className={`lo-sq ${way.tone}`}><Icon name={way.icon} /></span>
                  {r.profileId ? <button type="button" className="lo-nm" onClick={() => navigate(`/admin/customers/${r.profileId}?from=queue&fid=${festivalId}`)}>{whoOf(r)}</button> : <span className="lo-nm">{whoOf(r)}</span>}
                  <span className="lo-co">{!r.sentAt ? '' : dayOf(r.sentAt, tz) === dayOf(item.sentAt || item.scheduledAt, tz) ? timeOf(r.sentAt, tz) : shortDay(dayOf(r.sentAt, tz))}</span>
                  <span className="qd-r"><span className={`lo-ch ${result.tone}`}>{result.label}</span></span>
                </div>
              </li>
            );
          })}
        </ul>
        {total > LIMIT ? (
          <div className="lo-foot">
            <Button kind="l" small disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className="lo-q">{from} to {to} of {num(total)}</span>
            <Button kind="l" small disabled={to >= total} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        ) : null}
      </>
    );
  }

  const known = summary && summary.total > 0;
  const ways = Object.entries((summary && summary.byChannel) || {});
  return (
    <Page
      title={item.festival || item.title || item.subject || (wayOf(item) === 'whatsapp' ? 'WhatsApp message' : 'Message')} back={back}
      beside={<><span className={`lo-ch ${status.tone}`}>{status.label}</span>{sent ? <span className="lo-q">{at}</span> : null}</>}
      right={siblings.length > 1 ? (
        <Pick label="Dates of this campaign" value={item._id} onChange={(id) => { if (id !== item._id) navigate(`/admin/queue/${id}`); }}
          list={[...siblings].reverse().map((s) => [s._id, `${shortDay(dayOf(s.scheduledAt, tz))}${s.status === 'sent' ? ', sent' : ''}`])} />
      ) : null}
      note={summaryError ? failed(summaryError, () => loadSummary()) : null}
      tabs={sent ? [
        { id: 'all', name: 'Everyone', icon: 'out', tone: 'look', count: known ? num(summary.total) : null },
        { id: 'delivered', name: 'Delivered', icon: 'done', tone: 'done', count: known ? num(summary.delivered) : null },
        { id: 'failed', name: 'Not delivered', icon: 'price', tone: 'cart', count: known ? num(summary.failed) : null },
      ] : undefined}
      tab={outcome} onTab={(id) => { setOutcome(id); setPage(0); }}
      side={<Side><Seen item={item} store={store} /></Side>}
    >
      <InlineStyle css={QUEUE_CSS + CSS} />
      {sent && ways.length > 1 ? <Numbers items={ways.map(([way, n]) => ({ name: (WAYS[way] || WAYS.push).name, value: num(n.total) }))} /> : null}
      {sent ? recipients() : planned()}
    </Page>
  );
}

const CSS = `
.qd>.lo-co{width:92px}.qd-r{display:flex;flex:none;width:112px}.lo-hd.qd>:nth-child(1){flex:1;padding-left:44px}.lo-hd.qd>:nth-child(2){width:92px}.lo-hd.qd>:nth-child(3){width:112px}
.qd-nu .lo-nu{padding:2px 0 12px}.qd-fa{margin-top:18px;border-bottom:1px solid #EFEDE9}.qd-fa>div{display:flex;gap:16px;padding:12px 0;border-top:1px solid #EFEDE9}.qd-fa dt{flex:none;width:120px;color:#6B6560}.qd-fa dd{min-width:0;font-weight:500;color:#0B0B12;overflow-wrap:anywhere}.qd-no{display:flex;align-items:center;gap:8px;font-weight:500;color:#8A5300}.qd-no .lo-ic{flex:none;width:18px;height:18px}
@media (max-width:759px){.qd>.lo-co{display:none}.qd-r{width:auto}}
`;
