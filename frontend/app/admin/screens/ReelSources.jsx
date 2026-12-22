'use client';

/**
 * Ways to add a reel besides uploading (phase 127): paste a link (an Instagram reel, or a video file link)
 * and pick reels from the seller's connected Instagram account. Rules live in backend/utils/reelSources.js.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Badge, Banner, BlockStack, Box, Button, Checkbox, InlineStack, Modal, Select, Spinner, Text, TextField, Thumbnail,
} from '@shopify/polaris';
import { apiGet, apiSend } from '../../../lib/api';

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

/** Products + pages + caption, shared by both modals. */
function ReelDetails({ products, setProducts, pages, setPages, caption, setCaption, maxProducts, captionHelp, onError }) {
  async function pick() {
    try {
      const picked = await openProductPicker(products.map((p) => p.id), maxProducts);
      if (picked) setProducts(picked);
    } catch (err) {
      onError(err.message);
    }
  }
  function togglePage(p, on) {
    setPages((cur) => (on ? [...new Set([...cur, p])] : cur.filter((x) => x !== p)));
  }
  return (
    <BlockStack gap="300">
      <BlockStack gap="100">
        <Text as="h3" variant="headingSm">Products in the video</Text>
        <Text as="p" tone="subdued">Up to {maxProducts}. Shoppers see them with an Add to cart button.</Text>
        {products.length ? (
          <InlineStack gap="200" wrap>
            {products.map((p) => <Badge key={p.id}>{p.title}</Badge>)}
          </InlineStack>
        ) : null}
        <Box><Button onClick={pick}>{products.length ? 'Change products' : 'Pick products'}</Button></Box>
      </BlockStack>
      <BlockStack gap="100">
        <Text as="h3" variant="headingSm">Show on</Text>
        <InlineStack gap="400">
          {Object.keys(PAGE_LABELS).map((p) => (
            <Checkbox key={p} label={PAGE_LABELS[p]} checked={pages.includes(p)} onChange={(on) => togglePage(p, on)} />
          ))}
        </InlineStack>
      </BlockStack>
      <TextField label="Caption (optional)" value={caption} onChange={setCaption} maxLength={120} autoComplete="off" helpText={captionHelp} />
    </BlockStack>
  );
}

function useDetails(open) {
  const [products, setProducts] = useState([]);
  const [pages, setPages] = useState(['home', 'product']);
  const [caption, setCaption] = useState('');
  useEffect(() => {
    if (open) { setProducts([]); setPages(['home', 'product']); setCaption(''); }
  }, [open]);
  return {
    products, setProducts, pages, setPages, caption, setCaption,
    body: { productIds: products.map((p) => p.id), pages, caption },
  };
}

/** First step of Add reel: where the video comes from. */
export function AddReelChooser({ open, onClose, onChoose, uploadBlocked }) {
  const ways = [
    { id: 'instagram', title: 'From my Instagram', text: 'Connect your Instagram account and pick your reels.' },
    { id: 'link', title: 'Paste a link', text: 'An Instagram reel link, or a link to a video file (.mp4, Dropbox, Google Drive).' },
    { id: 'upload', title: 'Upload a video', text: 'A video from your computer or phone, up to 60 seconds.', blocked: uploadBlocked },
  ];
  return (
    <Modal open={open} onClose={onClose} title="Add a reel">
      <Modal.Section>
        <BlockStack gap="300">
          {ways.map((w) => (
            <Box key={w.id} padding="300" borderWidth="025" borderColor="border" borderRadius="200">
              <InlineStack align="space-between" blockAlign="center" gap="300" wrap={false}>
                <BlockStack gap="050">
                  <Text as="h3" variant="headingSm">{w.title}</Text>
                  <Text as="p" tone="subdued">{w.blocked ? 'Approve the new permission first (see the banner).' : w.text}</Text>
                </BlockStack>
                <Button onClick={() => onChoose(w.id)} disabled={!!w.blocked} accessibilityLabel={w.title}>Choose</Button>
              </InlineStack>
            </Box>
          ))}
        </BlockStack>
      </Modal.Section>
    </Modal>
  );
}

/** Paste an Instagram reel link or a video file link. */
export function LinkReelModal({ open, shop, maxProducts, onClose, onAdded, onPermission }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const d = useDetails(open);
  useEffect(() => {
    if (open) { setUrl(''); setError(''); setSaving(false); }
  }, [open]);

  const kind = linkKind(url);
  const hint = {
    instagram: 'Instagram reel: it plays in Instagram’s own player on your store, with your products under it. The reel must be public.',
    video: 'Video file: we copy it into your Shopify Files, so it plays in our full-screen player.',
    profile: 'That is an account link. Use “From my Instagram” to pick reels from an account, or paste one reel link.',
    unknown: 'Paste an Instagram reel link, or a direct link to a video file.',
  }[kind] || 'Example: https://www.instagram.com/reel/C9xYz12ab/';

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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Paste a reel link"
      primaryAction={{ content: 'Add reel', onAction: save, loading: saving, disabled: !url.trim() || kind === 'profile' || saving }}
      secondaryActions={[{ content: 'Cancel', onAction: onClose }]}
    >
      <Modal.Section>
        <BlockStack gap="400">
          {error ? <Banner tone="critical" onDismiss={() => setError('')}><p>{error}</p></Banner> : null}
          <TextField label="Link" value={url} onChange={setUrl} autoComplete="off" placeholder="https://www.instagram.com/reel/…" helpText={hint} />
          <ReelDetails {...d} maxProducts={maxProducts} onError={setError} captionHelp="Shown under the video." />
        </BlockStack>
      </Modal.Section>
    </Modal>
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
  const d = useDetails(open);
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

  let primaryAction;
  if (connected) {
    primaryAction = {
      content: addLabel, onAction: () => addReels(picked, false), disabled: !picked.length || overRoom || !!adding,
    };
  } else if (status && status.configured) {
    primaryAction = { content: 'Connect Instagram', onAction: connect, loading: waiting };
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add reels from Instagram"
      large
      primaryAction={primaryAction}
      secondaryActions={[{ content: 'Cancel', onAction: onClose }]}
    >
      <Modal.Section>
        <BlockStack gap="400">
          {error ? (
            <div ref={errorRef}><Banner
              tone={noFile.length ? 'warning' : 'critical'}
              onDismiss={() => { setError(''); setNoFile([]); }}
              action={noFile.length ? { content: noFile.length === 1 ? 'Add it by link' : `Add ${noFile.length} by link`, onAction: () => addReels(noFile, true) } : undefined}
            >
              <p>{error}</p>
            </Banner></div>
          ) : null}
          {!status ? <InlineStack align="center"><Spinner size="small" /></InlineStack> : null}

          {status && !status.configured ? (
            <Banner tone="info">
              <p>Connecting Instagram is coming soon. For now, paste a reel link instead.</p>
              <Box paddingBlockStart="200"><Button onClick={onPasteLink}>Paste a link</Button></Box>
            </Banner>
          ) : null}

          {status && status.configured && !connected ? (
            <BlockStack gap="300">
              {status.expired ? <Banner tone="warning"><p>Your Instagram connection expired. Connect it again.</p></Banner> : null}
              <Text as="p">{waiting ? 'Finish in the login window…' : 'Connect your Instagram Business or Creator account.'}</Text>
            </BlockStack>
          ) : null}

          {connected ? (
            <BlockStack gap="300">
              <InlineStack align="space-between" blockAlign="center">
                {accounts.length > 1 ? (
                  <Select
                    label="Instagram account"
                    labelHidden
                    options={accounts.map((a) => ({ label: `@${a.username || a.id}`, value: a.id }))}
                    value={account || accounts[0].id}
                    onChange={changeAccount}
                  />
                ) : <Text as="p">Connected as <b>@{status.username || 'instagram'}</b>. Pick up to {MAX_PICK} reels.</Text>}
                <Button variant="plain" onClick={disconnect}>Disconnect</Button>
              </InlineStack>
              {overRoom ? <Banner tone="warning"><p>Your plan has room for {roomLeft} more reel{roomLeft === 1 ? '' : 's'}.</p></Banner> : null}
              {!loading && !items.length ? <Text as="p" tone="subdued">No videos found on this account.</Text> : null}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 12 }}>
                {items.map((m) => (
                  <Box key={m.id} padding="200" borderWidth="025" borderColor={picked.includes(m.id) ? 'border-emphasis' : 'border'} borderRadius="200">
                    <BlockStack gap="100">
                      {m.thumbnail ? <img src={m.thumbnail} alt="" style={{ width: '100%', aspectRatio: '9 / 16', objectFit: 'cover', borderRadius: 6 }} /> : <Thumbnail source="" alt="" size="large" />}
                      <Text as="p" variant="bodySm" truncate>{m.caption || 'No caption'}</Text>
                      {m.imported
                        ? <Badge tone="success">Added</Badge>
                        : <Checkbox label="Add" checked={picked.includes(m.id)} onChange={(on) => toggle(m.id, on)} disabled={!!adding || (!picked.includes(m.id) && picked.length >= MAX_PICK)} />}
                    </BlockStack>
                  </Box>
                ))}
              </div>
              {loading ? <InlineStack align="center"><Spinner size="small" /></InlineStack> : null}
              {after && !loading ? <Box><Button onClick={() => loadMedia(after, account)}>Load more</Button></Box> : null}
              {picked.length ? (
                <ReelDetails {...d} maxProducts={maxProducts} onError={setError} captionHelp="Leave empty to use each reel’s Instagram caption." />
              ) : null}
            </BlockStack>
          ) : null}
        </BlockStack>
      </Modal.Section>
    </Modal>
  );
}
