'use client';

/**
 * Ways to add a reel besides uploading (phase 127): paste a link (an Instagram reel, or a video file link)
 * and pick reels from the seller's connected Instagram account. Rules live in backend/utils/reelSources.js.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import { Button, Field, Icon, Loading, Note, Option, Window } from '../look';

const PAGE_LABELS = { home: 'Home page', product: 'Product pages' };
const MAX_PICK = 10;
const COPY_WAIT_MS = 120 * 1000; // the server copies one video in at most 80 s

/** Shopify's product picker; returns [{ id, title, image }] or null when closed. */
export async function openProductPicker(selectedIds, max) {
  if (typeof window === 'undefined' || !window.shopify || !window.shopify.resourcePicker) {
    throw new Error('The product picker opens inside Shopify admin only.');
  }
  const picked = await window.shopify.resourcePicker({
    type: 'product',
    action: 'select',
    multiple: max,
    selectionIds: selectedIds.map((id) => ({ id: `gid://shopify/Product/${id}` })),
  });
  if (!picked) return null;
  return picked.slice(0, max).map((p) => ({
    id: String(p.id).split('/').pop(),
    title: p.title,
    image: (p.images && p.images[0] && (p.images[0].originalSrc || p.images[0].url)) || '',
  }));
}

/** What a pasted link looks like, for the hint under the box. Mirrors backend classifyLink loosely. */
export function linkKind(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (/instagram\.com\/([^/]+\/)?(reel|reels|p|tv)\/[a-z0-9_-]+/.test(s)) return 'instagram';
  if (/instagram\.com\/[a-z0-9._]+\/?(\?.*)?$/.test(s)) return 'profile';
  if (/dropbox\.com|drive\.google\.com|\.(mp4|mov|webm|m4v)(\?|$)/.test(s)) return 'video';
  return 'unknown';
}

/** Products + pages + caption, the same in every window that adds a reel. onPick: opens the product picker. */
export function ReelDetails({ products, onPick, pages, setPages, caption, setCaption, maxProducts, captionHelp }) {
  return (
    <>
      <div className="lo-f">Products in the video
        <InlineStyle css={CSS} />
        <div className="rs-pr">
          {products.map((p) => <span key={p.id} className="lo-ch">{p.title}</span>)}
          <Button kind="l" small onClick={onPick}>{products.length ? 'Change products' : 'Add products'}</Button>
        </div>
        <small>Up to {maxProducts}</small>
      </div>
      <div className="lo-f" role="group" aria-label="Show on">Show on
        <div className="rs-pg">
          {Object.keys(PAGE_LABELS).map((p) => (
            <Option key={p} type="checkbox" checked={pages.includes(p)} onChange={(e) => setPages(e.target.checked ? [...new Set([...pages, p])] : pages.filter((x) => x !== p))}>{PAGE_LABELS[p]}</Option>
          ))}
        </div>
        {pages.length ? null : <small className="lo-er" role="alert">Choose at least one page.</small>}
      </div>
      <Field label="Caption (optional)" hint={captionHelp}>
        <input type="text" className="lo-i" value={caption} maxLength={120} autoComplete="off" onChange={(e) => setCaption(e.target.value)} aria-label="Caption (optional)" />
      </Field>
    </>
  );
}

function useDetails(open, maxProducts, onError) {
  const [products, setProducts] = useState([]);
  const [pages, setPages] = useState(['home', 'product']);
  const [caption, setCaption] = useState('');
  useEffect(() => {
    if (open) { setProducts([]); setPages(['home', 'product']); setCaption(''); }
  }, [open]);
  async function onPick() {
    try {
      const picked = await openProductPicker(products.map((p) => p.id), maxProducts);
      if (picked) setProducts(picked);
    } catch (err) {
      onError(err.message);
    }
  }
  return {
    onPick, maxProducts, products, pages, setPages, caption, setCaption,
    body: { productIds: products.map((p) => p.id), pages, caption },
  };
}

const INSTAGRAM = 'M8 3.75h8A4.25 4.25 0 0 1 20.25 8v8A4.25 4.25 0 0 1 16 20.25H8A4.25 4.25 0 0 1 3.75 16V8A4.25 4.25 0 0 1 8 3.75ZM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM16.7 7.2v.1';
const LINK = 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 1 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 1 0 5.7 5.7l1-1';
const UPLOAD = 'M12 15.5V4.5M7.5 9 12 4.5 16.5 9M4.5 15v3A1.5 1.5 0 0 0 6 19.5h12a1.5 1.5 0 0 0 1.5-1.5v-3';

/** The three ways to add a reel, each one tap. uploadBlocked: the store has to approve the permission first. */
export const AddWays = ({ onChoose, disabled, uploadBlocked }) => (
  <div className="rl-ways" role="group" aria-label="Add a reel">
    <button type="button" disabled={disabled} onClick={() => onChoose('instagram')}><Icon d={INSTAGRAM} />From Instagram</button>
    <button type="button" disabled={disabled} onClick={() => onChoose('link')}><Icon d={LINK} />Paste a link</button>
    <button type="button" disabled={disabled || uploadBlocked} onClick={() => onChoose('upload')}><Icon d={UPLOAD} />Upload a video</button>
  </div>
);

/** Paste an Instagram reel link or a video file link. */
export function LinkReelModal({ open, shop, maxProducts, onClose, onAdded, onPermission }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const d = useDetails(open, maxProducts, setError);
  useEffect(() => {
    if (open) { setUrl(''); setError(''); setSaving(false); }
  }, [open]);

  const kind = linkKind(url);
  const hint = {
    instagram: 'Instagram reel: it plays in Instagram’s own player on your store, with your products under it. The reel must be public.',
    video: 'Video file: we copy it into your Shopify Files, so it plays in our full-screen player.',
    profile: 'That is an account link. Use “From Instagram” to pick reels from an account, or paste one reel link.',
    unknown: 'Paste an Instagram reel link, or a direct link to a video file.',
  }[kind] || 'An Instagram reel, or a video file';

  async function save() {
    setSaving(true);
    setError('');
    try {
      const data = await apiSend(`/api/reels/${encodeURIComponent(shop)}/from-link`, 'POST', { url, ...d.body }, COPY_WAIT_MS);
      if (data.needsPermission) { onPermission(); return; }
      onAdded(data.reel);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;
  return (
    <Window title="Paste a reel link" onClose={onClose} footer={<>
      <Button kind="l" onClick={onClose}>Cancel</Button>
      <Button onClick={save} disabled={!url.trim() || kind === 'profile' || saving}>{saving ? 'Adding…' : 'Add reel'}</Button>
    </>}>
      <div className="rl-fm">
        {error ? <Note bad onClose={() => setError('')}>{error}</Note> : null}
        <Field label="Link" hint={hint}>
          <input type="url" className="lo-i" value={url} onChange={(e) => setUrl(e.target.value)} autoComplete="off" placeholder="https://www.instagram.com/reel/…" aria-label="Link" />
        </Field>
        <ReelDetails {...d} />
      </div>
    </Window>
  );
}

/** "2 of 5 not added." and why; just the reason when there was only one reel. */
export function failText(failed, total) {
  const why = [...new Set(failed.map((f) => f.error))].join(' ');
  return total === 1 ? why : `${failed.length} of ${total} not added. ${why}`;
}

/** Connect Instagram, then pick reels to copy into Shopify Files. onAdded: one reel is in; onDone: all are. */
export function InstagramReelsModal({ open, shop, maxProducts, roomLeft, onClose, onAdded, onDone, onPermission, onPasteLink }) {
  const base = `/api/reels/${encodeURIComponent(shop)}/instagram`;
  const [status, setStatus] = useState(null); // { configured, connected, username, accounts }
  const [account, setAccount] = useState(''); // '' = the first shared account
  const [items, setItems] = useState([]);
  const [after, setAfter] = useState(null);
  const [loading, setLoading] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [picked, setPicked] = useState([]);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(null); // { n, total } while reels are being copied
  const [noFile, setNoFile] = useState([]); // reels Instagram sent no file for: they can be added by link
  const d = useDetails(open, maxProducts, setError);
  const runRef = useRef(0); // goes up when the window opens or closes, which ends a run of copies
  const pollRef = useRef(null);
  const errorRef = useRef(null);
  const loadRef = useRef(0); // the newest list request; an older answer is dropped

  // The seller may have scrolled down to the products: bring the reason into view.
  useEffect(() => {
    if (error && errorRef.current && errorRef.current.scrollIntoView) errorRef.current.scrollIntoView({ block: 'nearest' });
  }, [error]);

  const stopPoll = () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } setWaiting(false); };

  // An error that asks to connect Instagram brings the button back ("Check your connection" does not).
  const showError = useCallback((err) => {
    setError(err.message);
    if (/connect (it again|your instagram)/i.test(err.message)) setStatus((s) => (s ? { ...s, connected: false } : s));
  }, []);

  const loadMedia = useCallback(async (cursor, accountId) => {
    loadRef.current += 1;
    const mine = loadRef.current;
    const q = new URLSearchParams();
    if (cursor) q.set('after', cursor);
    if (accountId) q.set('account', accountId);
    setLoading(true);
    try {
      const data = await apiGet(`${base}/media${q.toString() ? `?${q.toString()}` : ''}`);
      if (mine !== loadRef.current) return;
      setItems((cur) => (cursor ? [...cur, ...(data.items || [])] : (data.items || [])));
      setAfter(data.after || null);
    } catch (err) {
      if (mine === loadRef.current) showError(err);
    } finally {
      if (mine === loadRef.current) setLoading(false);
    }
  }, [base, showError]);

  const loadStatus = useCallback(async () => {
    const s = await apiGet(base);
    setStatus(s);
    return s;
  }, [base]);

  useEffect(() => {
    runRef.current += 1;
    setAdding(null);
    if (!open) { stopPoll(); return undefined; }
    setItems([]); setAfter(null); setPicked([]); setError(''); setNoFile([]); setStatus(null); setAccount('');
    loadStatus().then((s) => { if (s.connected) loadMedia(); }).catch((err) => setError(err.message));
    return stopPoll;
  }, [open, loadStatus, loadMedia]);

  async function connect() {
    setError('');
    // Open the window first (inside the click), then point it at Meta's login: pop-up blockers allow that.
    const win = typeof window !== 'undefined' ? window.open('', 'ccf-instagram', 'width=520,height=720') : null;
    try {
      const { url } = await apiGet(`${base}/connect-url`);
      if (win) win.location.href = url; else window.open(url, '_blank');
    } catch (err) {
      if (win) win.close();
      setError(err.message);
      return;
    }
    // Meta's page cuts the link back to this window, so check every few seconds instead.
    stopPoll();
    setWaiting(true);
    let tries = 0;
    pollRef.current = setInterval(async () => {
      tries += 1;
      try {
        const s = await loadStatus();
        if (s.connected) { stopPoll(); setError(''); setAccount(''); loadMedia(); }
      } catch { /* keep waiting */ }
      if (tries >= 60) stopPoll();
    }, 3000);
  }

  async function disconnect() {
    try {
      await apiSend(base, 'DELETE');
      setItems([]); setPicked([]);
      await loadStatus();
    } catch (err) {
      setError(err.message);
    }
  }

  function changeAccount(id) {
    setAccount(id);
    setItems([]); setAfter(null); setPicked([]); setError(''); setNoFile([]);
    loadMedia(null, id);
  }

  function toggle(id, on) {
    setPicked((cur) => (on ? [...cur, id].slice(0, MAX_PICK) : cur.filter((x) => x !== id)));
  }

  /** One request per reel, so none runs long. Closing the window stops after the reel being copied. */
  async function addReels(ids, asLink) {
    setError('');
    setNoFile([]);
    const run = runRef.current;
    const failed = [];
    let stop = null;
    for (let i = 0; i < ids.length && run === runRef.current && !stop; i += 1) {
      setAdding({ n: i + 1, total: ids.length });
      try {
        const data = await apiSend(`${base}/import`, 'POST', { mediaId: ids[i], ...(asLink ? { asLink: true } : {}), ...d.body }, COPY_WAIT_MS);
        if (data.reel) onAdded(data.reel);
        if (run !== runRef.current) return;
        if (data.needsPermission) { onPermission(); return; }
        if (data.reel) {
          setPicked((cur) => cur.filter((x) => x !== ids[i]));
          setItems((cur) => cur.map((m) => (m.id === ids[i] ? { ...m, imported: true } : m)));
        } else failed.push({ id: ids[i], error: data.error, noFile: data.noFile });
      } catch (err) {
        if (['instagram', 'limit'].includes(err.field)) stop = err;
        else failed.push({ id: ids[i], error: err.message });
      }
    }
    if (run !== runRef.current) return;
    setAdding(null);
    if (stop) { showError(stop); return; }
    if (!failed.length) { onDone(ids.length); return; }
    setError(failText(failed, ids.length));
    setNoFile(failed.filter((f) => f.noFile).map((f) => f.id));
  }

  const overRoom = roomLeft !== null && roomLeft !== undefined && picked.length > roomLeft;
  const connected = status && status.connected;
  const accounts = (status && status.accounts) || [];

  let addLabel = picked.length ? `Add ${picked.length} reel${picked.length === 1 ? '' : 's'}` : 'Add reels';
  if (adding) addLabel = `Adding ${adding.n} of ${adding.total}…`;

  let primary = null;
  if (connected) primary = <Button onClick={() => addReels(picked, false)} disabled={!picked.length || overRoom || !!adding}>{addLabel}</Button>;
  else if (status && status.configured) primary = <Button onClick={connect} disabled={waiting}>Connect Instagram</Button>;
  else if (status) primary = <Button onClick={onPasteLink}>Paste a link</Button>;

  if (!open) return null;
  return (
    <Window title="Add reels from Instagram" wide onClose={onClose} footer={<><Button kind="l" onClick={onClose}>Cancel</Button>{primary}</>}>
      <div className="rl-fm">
        <InlineStyle css={CSS} />
        {error ? (
          <div ref={errorRef}>
            <Note bad onClose={() => { setError(''); setNoFile([]); }}
              action={noFile.length ? <Button kind="l" small onClick={() => addReels(noFile, true)}>{noFile.length === 1 ? 'Add it by link' : `Add ${noFile.length} by link`}</Button> : null}>
              {error}
            </Note>
          </div>
        ) : null}
        {!status && !error ? <Loading /> : null}
        {status && !status.configured ? <p>Connecting Instagram is coming soon. For now, paste a reel link instead.</p> : null}
        {status && status.configured && !connected ? (
          <p>{status.expired && !waiting ? 'Your Instagram connection expired. ' : ''}{waiting ? 'Finish in the login window…' : status.expired ? 'Connect it again.' : 'Connect your Instagram Business or Creator account.'}</p>
        ) : null}

        {connected ? (
          <>
            <div className="rs-ac">
              {accounts.length > 1 ? (
                <select className="lo-i" aria-label="Instagram account" value={account || accounts[0].id} onChange={(e) => changeAccount(e.target.value)}>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{`@${a.username || a.id}`}</option>)}
                </select>
              ) : <b>@{status.username || 'instagram'}</b>}
              <span className="lo-q">Up to {MAX_PICK} at a time</span>
              <Button kind="l" small onClick={disconnect}>Disconnect</Button>
            </div>
            {overRoom ? <Note bad>Your plan has room for {roomLeft} more reel{roomLeft === 1 ? '' : 's'}.</Note> : null}
            {!loading && !items.length ? <p className="lo-q">No videos found on this account.</p> : null}
            {items.length ? (
              <div className="rs-gr">
                {items.map((m) => {
                  const on = picked.includes(m.id);
                  return (
                    <label key={m.id} className={`rs-it${on ? ' is-on' : ''}${m.imported ? ' is-in' : ''}`}>
                      <span>
                        {m.thumbnail ? <img src={m.thumbnail} alt="" /> : null}
                        {m.imported ? <em className="lo-ch is-ok">Added</em> : (
                          <span className="lo-rd"><input type="checkbox" checked={on} aria-label={`Add ${m.caption || 'this reel'}`} onChange={(e) => toggle(m.id, e.target.checked)}
                            disabled={!!adding || (!on && picked.length >= MAX_PICK)} /></span>
                        )}
                      </span>
                      <small>{m.caption || 'No caption'}</small>
                    </label>
                  );
                })}
              </div>
            ) : null}
            {loading ? <Loading /> : null}
            {after && !loading ? <div><Button kind="l" small onClick={() => loadMedia(after, account)}>Load more</Button></div> : null}
            {picked.length ? <ReelDetails {...d} captionHelp="Empty: each reel keeps its Instagram caption" /> : null}
          </>
        ) : null}
      </div>
    </Window>
  );
}

const CSS = `
.rs-pr{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.rs-pg{display:flex;flex-wrap:wrap;gap:10px 24px;min-height:24px;align-items:center}
.rs-ac{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}.rs-ac b{color:#0B0B12}.rs-ac .lo-q{flex:1}.rs-ac select{width:auto;max-width:100%}
.rs-gr{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:14px 12px}
.rs-it{display:grid;gap:6px;min-width:0;cursor:pointer}.rs-it.is-in{cursor:default}.rs-it>span{position:relative;display:block;aspect-ratio:9/14;border-radius:12px;overflow:hidden;background:#E9E6E0}.rs-it.is-on>span{box-shadow:0 0 0 1px var(--ac)}.rs-it img{display:block;width:100%;height:100%;object-fit:cover}
.rs-it .lo-rd,.rs-it em{position:absolute;top:8px;left:8px;font-style:normal}.rs-it.is-in img{opacity:.55}.rs-it small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;color:#57534E}
`;
