'use client';

import { useState, useEffect } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { apiGet, apiSend } from '../../../lib/api';
import { Button, Empty, Icon, Loading, Note, Numbers, Seg, Window } from '../look';
import PushUsersPanel from './PushUsersPanel';
import { CHANNEL_LOOK, DETAIL_CSS } from './detailParts';
import { useWhatsapp } from '../screens/customerShared';

const count = (n) => (Number(n) || 0).toLocaleString('en-IN');

/** One channel's numbers; press it to see who got a message. */
export function ChannelCard({ channel, label, sent, pending, loading, onDetails }) {
  const [icon, tone] = CHANNEL_LOOK[channel];
  return (
    <button type="button" className={tone} aria-label={`View ${label} details`} onClick={onDetails}>
      <em><Icon name={icon} /><span>{label}</span><Icon d="M9.500 5.500l6.500 6.500-6.500 6.500" /></em>
      <b>{loading ? '–' : count(sent)}</b><i>sent{pending ? ` · ${count(pending)} waiting` : ''}</i>
    </button>
  );
}

function MarkDone({ shop, festivalQueueId }) {
  const [state, setState] = useState(''); // '' | 'busy' | 'done'
  if (state === 'done') return <span className="lo-ch is-ok">Marked done</span>;
  return (
    <Button kind="l" small disabled={state === 'busy'} onClick={() => {
      setState('busy');
      apiSend(`/api/queue/${encodeURIComponent(shop)}/festival/${festivalQueueId}`, 'PATCH', { status: 'sent' }).then(() => setState('done')).catch(() => setState(''));
    }}>Mark as done</Button>
  );
}

const when = (t) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const TONES = { Bought: 'is-ok', converted: 'is-ok', 'Added to cart': 'is-wait', 'Started checkout': 'is-wait', clicked: 'is-wait' };

function Message({ item, channel, shop, sendWhatsapp }) {
  const who = item.customer?.name || item.customer?.email || 'Anonymous';
  const p = item.preview || {};
  const title = p.title || p.subject;
  const text = p.body || p.message;
  const chip = item.outcomeChip || item.outcome;
  const small = [item.customer?.name && item.customer.email, item.time && when(item.time), item.sentByLabel && `Sent by ${item.sentByLabel}`].filter(Boolean).join(' · ');
  const act = channel === 'whatsapp' && item.status === 'pending'
    ? item.isFestivalBroadcast ? <MarkDone shop={shop} festivalQueueId={item.festivalQueueId} />
      : <Button small aria-label={`Send WhatsApp to ${who}`} onClick={() => sendWhatsapp({ shopDomain: shop, profileId: item.customer?.profileId, purpose: 'followup' })}>Send on WhatsApp</Button>
    : null;
  return (
    <li className="ud-i">
      <div><span className="lo-nm">{who}{small ? <small>{small}</small> : null}</span>{item.origin === 'manual' ? <span className="lo-ch">Manual</span> : null}<span className="lo-ch">{item.label}</span></div>
      {title || text ? <p>{title ? <b>{title}</b> : null}{text}</p> : null}
      {p.imageUrl ? <img src={p.imageUrl} alt="" /> : null}
      {chip || act ? <footer>{chip ? <span className={`lo-ch ${TONES[chip] || ''}`}>{chip}</span> : null}{act}</footer> : null}
    </li>
  );
}

const LIMIT = 20;
const CHANNEL_LABEL = { push: 'Notifications', email: 'Emails', whatsapp: 'WhatsApp (you send)' };

/** One channel in a window: who got a message, and the messages that wait. */
export function ChannelDrawer({ shop, channel, initialStatus, onClose, from, to }) {
  const [tab, setTab] = useState(initialStatus);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [stats, setStats] = useState(null);
  const { sendWhatsapp, waError, waFallbackUrl, clearWaError } = useWhatsapp();

  // Those who already got one have a list of their own (PushUsersPanel): this asks for the waiting ones only.
  useEffect(() => {
    if (!shop || tab === 'sent') return undefined;
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ status: tab, page: String(page), limit: String(LIMIT) });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    apiGet(`/api/dashboard/${encodeURIComponent(shop)}/channels/${channel}/items?${params}`)
      .then((d) => { if (!cancelled) { setItems(d.items || []); setTotal(d.total || 0); } })
      .catch(() => { if (!cancelled) setItems([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [shop, channel, tab, page, from, to]);

  useEffect(() => {
    if (channel !== 'whatsapp' || !shop) return undefined;
    let cancelled = false;
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    apiGet(`/api/whatsapp/${encodeURIComponent(shop)}/stats?${params}`).then((d) => { if (!cancelled) setStats(d); }).catch(() => {});
    return () => { cancelled = true; };
  }, [shop, channel, from, to]);

  const which = <Seg label="Which messages" value={tab} list={[['sent', 'Sent'], ['pending', 'Waiting']]} onChange={(t) => { setPage(0); setTab(t); }} />;
  return (
    <Window wide title={CHANNEL_LABEL[channel]} onClose={onClose}>
      <InlineStyle css={DETAIL_CSS} />
      <div className="ud">
        {stats ? <Numbers items={[['Waiting', stats.pending], ['Sent', stats.sent], ['Visited', stats.clicked], ['Added to cart', stats.carted], ['Bought', stats.purchased]].map(([name, n]) => ({ name, value: n ?? '–', good: name === 'Bought' && n > 0 }))} /> : null}
        {tab === 'sent' ? null : <div className="ud-r">{which}</div>}
        {waFallbackUrl ? <Note onClose={clearWaError} closeLabel="Dismiss" action={<Button href={waFallbackUrl} external>Open WhatsApp</Button>}>Your browser stopped the new tab.</Note>
          : waError ? <Note bad onClose={clearWaError} closeLabel="Dismiss">{waError}</Note> : null}
        {tab === 'sent' ? <PushUsersPanel shop={shop} from={from} to={to} channel={channel} lead={which} />
          : loading ? <Loading label="Loading messages" />
            : !items.length ? <Empty title="Nothing is waiting" /> : (
              <>
                <ul>{items.map((i) => <Message key={i.id} item={i} channel={channel} shop={shop} sendWhatsapp={sendWhatsapp} />)}</ul>
                {total > LIMIT ? (
                  <div className="ud-p">
                    <span>{page * LIMIT + 1}–{Math.min((page + 1) * LIMIT, total)} of {total}</span>
                    <Button kind="l" small aria-label="Previous page" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Back</Button>
                    <Button kind="l" small aria-label="Next page" disabled={(page + 1) * LIMIT >= total} onClick={() => setPage((p) => p + 1)}>Next</Button>
                  </div>
                ) : null}
              </>
            )}
      </div>
    </Window>
  );
}
