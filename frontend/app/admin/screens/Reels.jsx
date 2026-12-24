'use client';

/**
 * Shoppable reels (phase 126). The seller uploads short videos, tags products and picks where they show.
 * Videos go from the browser straight to the store's own Shopify Files (staged upload); the backend only
 * saves the reel. Business rules (limits, validation) live in backend/utils/reels.js.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Badge, Banner, BlockStack, Box, Button, ButtonGroup, Card, Checkbox, ChoiceList, InlineGrid, InlineStack, Modal, Page,
  ProgressBar, Text, TextField, Thumbnail,
} from '@shopify/polaris';
import { apiGet, apiSend } from '../../../lib/api';
import { addHomeBlockUrl, addProductBlockUrl } from '../../../lib/themeEditor';
import OnOffSwitch from '../components/OnOffSwitch';
import { ReelPlayerModal, SectionPreview, thumbOf } from './ReelPreview';
import { AddReelChooser, LinkReelModal, InstagramReelsModal, openProductPicker } from './ReelSources';

const MAX_MB = 100;
const MAX_SECONDS = 60;
const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
const PAGE_LABELS = { home: 'Home page', product: 'Product pages' };
const BLOCK_HANDLE = 'reels';

/** Reads a video file's length in seconds; null if the browser can't tell. */
export function readDuration(file, timeoutMs = 6000) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !file || typeof URL === 'undefined' || !URL.createObjectURL) {
      resolve(null);
      return;
    }
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
      resolve(val);
    };
    v.preload = 'metadata';
    v.onloadedmetadata = () => finish(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => finish(null);
    setTimeout(() => finish(null), timeoutMs);
    v.src = url;
  });
}

/** Problem with the picked file, in plain words, or ''. */
export function fileProblem(file, durationSec) {
  if (!file) return 'Choose a video.';
  if (!VIDEO_TYPES.includes(String(file.type).toLowerCase())) return 'Choose an MP4, MOV or WebM video.';
  if (file.size > MAX_MB * 1024 * 1024) return `This video is over ${MAX_MB} MB. Use a shorter or smaller video.`;
  if (durationSec != null && durationSec > MAX_SECONDS + 0.5) return `This video is longer than ${MAX_SECONDS} seconds. Trim it and try again.`;
  return '';
}

/** Uploads the file to Shopify's staged upload address. Resolves when done. */
export function sendToShopify(target, file, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    (target.parameters || []).forEach((p) => form.append(p.name, p.value));
    form.append('file', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', target.url);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('The upload failed. Try again.')));
    xhr.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
    xhr.send(form);
  });
}


const SOURCE_LABELS = { embed: 'Instagram link', instagram: 'From Instagram', link: 'Video link' };

function statusBadge(reel) {
  if (reel.status === 'processing') return <Badge tone="attention">Processing</Badge>;
  if (reel.status === 'failed') return <Badge tone="critical">Video failed</Badge>;
  return reel.enabled ? <Badge tone="success">Showing</Badge> : <Badge>Hidden</Badge>;
}

const EMPTY_UPLOAD = { open: false, phase: 'pick', progress: 0, error: '', resourceUrl: '', durationSec: null, fileName: '', products: [], pages: ['home', 'product'], caption: '' };

export default function ReelsScreen({ shop }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reels, setReels] = useState([]);
  const [config, setConfig] = useState({ enabled: true, layout: 'stories', title: 'Watch & shop' });
  const [savedConfig, setSavedConfig] = useState(null);
  const [limit, setLimit] = useState(5);
  const [maxProducts, setMaxProducts] = useState(3);
  const [needsPermission, setNeedsPermission] = useState(false);
  const [approving, setApproving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [upload, setUpload] = useState(EMPTY_UPLOAD);
  const [previewId, setPreviewId] = useState(null); // reel open in the preview player
  const [seen, setSeen] = useState(null); // phase 158: { home, product } the Reels block is on that page of the theme
  const [addMode, setAddMode] = useState(''); // '' | choose | link | instagram
  const fileRef = useRef(null);

  const base = `/api/reels/${shop}`;

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const data = await apiGet(base);
      setReels(data.reels || []);
      setConfig(data.config);
      setSavedConfig(data.config);
      setLimit(data.limit === undefined ? 5 : data.limit);
      setMaxProducts(data.maxProducts || 3);
      setSeen(data.seen || null);
    } catch (e) {
      setLoadError(e.message || 'Could not load your reels.');
    } finally {
      setLoading(false);
    }
  }, [base]);

  useEffect(() => { if (shop) load(); }, [shop, load]);

  // While a video is being processed by Shopify, check it every few seconds.
  const processingIds = reels.filter((r) => r.status === 'processing').map((r) => r.id).join(',');
  useEffect(() => {
    if (!processingIds) return undefined;
    const t = setInterval(async () => {
      for (const id of processingIds.split(',')) {
        try {
          const data = await apiGet(`${base}/${id}/status`);
          if (data && data.reel && data.reel.status !== 'processing') {
            setReels((list) => list.map((r) => (r.id === id ? { ...r, ...data.reel, products: r.products } : r)));
          }
        } catch { /* try again next time */ }
      }
    }, 5000);
    return () => clearInterval(t);
  }, [processingIds, base]);

  const atLimit = limit !== null && reels.length >= limit;

  function flash(msg) {
    setNotice(msg);
    setError('');
  }

  function openAdd() {
    setError('');
    setAddMode('choose');
  }

  function chooseAdd(mode) {
    setAddMode(mode === 'upload' ? '' : mode);
    if (mode === 'upload') openUpload();
  }

  /** New reels from a link or Instagram import. */
  function reelsAdded(list, msg) {
    setReels((cur) => [...cur, ...list]);
    setAddMode('');
    flash(msg);
  }

  // ── Upload ──────────────────────────────────────────────────────────────
  function openUpload() {
    setError('');
    setUpload({ ...EMPTY_UPLOAD, open: true });
  }

  async function onFilePicked(e) {
    const file = e.target.files && e.target.files[0];
    if (e.target) e.target.value = '';
    if (!file) return;
    setUpload((u) => ({ ...u, fileName: file.name, error: '', phase: 'checking', progress: 0 }));
    const durationSec = await readDuration(file);
    const problem = fileProblem(file, durationSec);
    if (problem) {
      setUpload((u) => ({ ...u, phase: 'pick', error: problem }));
      return;
    }
    try {
      const res = await apiSend(`${base}/upload-target`, 'POST', {
        filename: file.name, mimeType: file.type, fileSize: file.size, durationSec,
      });
      if (res && res.needsPermission) {
        setNeedsPermission(true);
        setUpload({ ...EMPTY_UPLOAD });
        return;
      }
      setUpload((u) => ({ ...u, phase: 'uploading' }));
      await sendToShopify(res.target, file, (p) => setUpload((u) => ({ ...u, progress: p })));
      setUpload((u) => ({ ...u, phase: 'ready', progress: 100, resourceUrl: res.target.resourceUrl, durationSec }));
    } catch (err) {
      setUpload((u) => ({ ...u, phase: 'pick', error: err.message || 'The upload failed. Try again.' }));
    }
  }

  async function pickUploadProducts() {
    try {
      const picked = await openProductPicker(upload.products.map((p) => p.id), maxProducts);
      if (picked) setUpload((u) => ({ ...u, products: picked }));
    } catch (e) {
      setUpload((u) => ({ ...u, error: e.message }));
    }
  }

  async function saveUpload() {
    setUpload((u) => ({ ...u, phase: 'saving', error: '' }));
    try {
      const res = await apiSend(base, 'POST', {
        resourceUrl: upload.resourceUrl,
        productIds: upload.products.map((p) => p.id),
        pages: upload.pages,
        caption: upload.caption,
        durationSec: upload.durationSec,
      });
      if (res && res.needsPermission) {
        setNeedsPermission(true);
        setUpload({ ...EMPTY_UPLOAD });
        return;
      }
      setReels((list) => [...list, { ...res.reel, products: upload.products }]);
      setUpload({ ...EMPTY_UPLOAD });
      flash('Reel added. Shopify is getting the video ready; it shows on your store in a minute or two.');
    } catch (e) {
      setUpload((u) => ({ ...u, phase: 'ready', error: e.message || 'Could not save the reel.' }));
    }
  }

  // ── Edit one reel ──────────────────────────────────────────────────────
  async function patchReel(reel, patch, products) {
    setBusyId(reel.id);
    setError('');
    try {
      const res = await apiSend(`${base}/${reel.id}`, 'PATCH', patch);
      setReels((list) => list.map((r) => (r.id === reel.id ? { ...r, ...res.reel, products: products || r.products } : r)));
    } catch (e) {
      setError(e.message || 'Could not save the reel.');
    } finally {
      setBusyId('');
    }
  }

  async function editProducts(reel) {
    try {
      const picked = await openProductPicker(reel.productIds || [], maxProducts);
      if (picked) await patchReel(reel, { productIds: picked.map((p) => p.id) }, picked);
    } catch (e) {
      setError(e.message);
    }
  }

  function togglePage(reel, page) {
    const pages = reel.pages.includes(page) ? reel.pages.filter((p) => p !== page) : [...reel.pages, page];
    if (!pages.length) {
      setError('A reel needs at least one page. Hide it instead.');
      return;
    }
    patchReel(reel, { pages });
  }

  async function move(index, dir) {
    const j = index + dir;
    if (j < 0 || j >= reels.length) return;
    const next = reels.slice();
    [next[index], next[j]] = [next[j], next[index]];
    setReels(next);
    try {
      await apiSend(`${base}/reorder`, 'POST', { ids: next.map((r) => r.id) });
    } catch (e) {
      setError(e.message || 'Could not save the order.');
      load();
    }
  }

  async function doDelete() {
    const reel = confirmDelete;
    setConfirmDelete(null);
    if (!reel) return;
    setBusyId(reel.id);
    try {
      await apiSend(`${base}/${reel.id}`, 'DELETE');
      setReels((list) => list.filter((r) => r.id !== reel.id));
      flash('Reel deleted.');
    } catch (e) {
      setError(e.message || 'Could not delete the reel.');
    } finally {
      setBusyId('');
    }
  }

  // ── Settings ───────────────────────────────────────────────────────────
  const configChanged = savedConfig && JSON.stringify(config) !== JSON.stringify(savedConfig);
  async function saveConfig() {
    setSavingConfig(true);
    setError('');
    try {
      const res = await apiSend(`${base}/config`, 'PUT', config);
      setConfig(res.config);
      setSavedConfig(res.config);
      flash('Settings saved.');
    } catch (e) {
      setError(e.message || 'Could not save the settings.');
    } finally {
      setSavingConfig(false);
    }
  }

  // The On/Off switch saves right away; other changes on the page stay unsaved.
  const [switching, setSwitching] = useState(false);
  async function switchReels(enabled) {
    setSwitching(true);
    setError('');
    try {
      const res = await apiSend(`${base}/config`, 'PUT', { enabled });
      setConfig((c) => ({ ...c, enabled: res.config.enabled }));
      setSavedConfig((c) => ({ ...c, enabled: res.config.enabled }));
    } catch (e) {
      setError(e.message || 'Could not save. Please try again.');
    } finally {
      setSwitching(false);
    }
  }

  async function approvePermission() {
    setApproving(true);
    try {
      await apiSend(`/api/auth/${shop}/reconnect`, 'POST', {});
      setNeedsPermission(false);
      flash('Permission approved. You can upload reels now.');
    } catch {
      setError('Could not refresh the permission. Close the app, open it again from Apps, and try once more.');
    } finally {
      setApproving(false);
    }
  }

  if (loading) {
    return <Page title="Reels"><Card><Text as="p" tone="subdued">Loading your reels…</Text></Card></Page>;
  }

  const reelsOn = config.enabled && reels.length > 0; // the same rule as the Features page
  const uploadBusy = ['checking', 'uploading', 'saving'].includes(upload.phase);
  const limitText = limit === null ? `${reels.length} ${reels.length === 1 ? 'reel' : 'reels'}` : `${reels.length} of ${limit} reels`;

  return (
    <Page
      title="Reels"
      subtitle="Short product videos shoppers can watch and buy from."
      primaryAction={{ content: 'Add reel', onAction: openAdd, disabled: atLimit }}
    >
      <BlockStack gap="400">
        {loadError && (
          <Banner tone="critical" title="Could not load your reels" action={{ content: 'Try again', onAction: load }}>
            <Text as="p">{loadError}</Text>
          </Banner>
        )}
        {needsPermission && (
          <Banner tone="warning" title="Approve permission to save videos">
            <BlockStack gap="200">
              <Text as="p">Reels are saved in your store&apos;s own Shopify Files. The app needs your OK for that once.</Text>
              <InlineStack><Button onClick={approvePermission} loading={approving}>Approve permission</Button></InlineStack>
            </BlockStack>
          </Banner>
        )}
        {notice && <Banner tone="success" onDismiss={() => setNotice('')}><Text as="p">{notice}</Text></Banner>}
        {error && <Banner tone="critical" onDismiss={() => setError('')}><Text as="p">{error}</Text></Banner>}
        {atLimit && (
          <Banner tone="info" title={`Your plan allows ${limit} reels`}>
            <Text as="p">Delete a reel, or move to the All-in-one plan to add more.</Text>
          </Banner>
        )}

        <Card>
          <InlineStack align="space-between" blockAlign="center" gap="300" wrap={false}>
            <BlockStack gap="100">
              <Text as="h2" variant="headingMd">Reels are {reelsOn ? 'on' : 'off'}</Text>
              <Text as="p" tone="subdued">
                {!reels.length ? 'Add your first reel to turn this on.' : reelsOn ? 'Shoppers see your reels on the pages you picked.' : 'Shoppers don’t see any reels. The ones you have are kept.'}
              </Text>
            </BlockStack>
            <OnOffSwitch label="Turn on Reels" checked={reelsOn} disabled={!reels.length || switching || !savedConfig} onChange={switchReels} />
          </InlineStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h2" variant="headingMd">Your reels</Text>
              <Text as="span" tone="subdued">{limitText}</Text>
            </InlineStack>
            {reels.length === 0 ? (
              <Box paddingBlock="600">
                <BlockStack gap="300" inlineAlign="center">
                  <Text as="p" variant="headingSm">No reels yet</Text>
                  <Text as="p" tone="subdued" alignment="center">Add reels from your Instagram, paste a reel link, or upload a video. Tag the products in it, and shoppers can buy straight from the video.</Text>
                  <Button variant="primary" onClick={openAdd}>Add reel</Button>
                </BlockStack>
              </Box>
            ) : (
              <BlockStack gap="300">
                {reels.map((reel, i) => (
                  <ReelRow
                    key={reel.id}
                    reel={reel}
                    seen={seen}
                    first={i === 0}
                    last={i === reels.length - 1}
                    busy={busyId === reel.id}
                    onUp={() => move(i, -1)}
                    onDown={() => move(i, 1)}
                    onToggle={() => patchReel(reel, { enabled: !reel.enabled })}
                    onPage={(p) => togglePage(reel, p)}
                    onProducts={() => editProducts(reel)}
                    onDelete={() => setConfirmDelete(reel)}
                    onPreview={() => setPreviewId(reel.id)}
                  />
                ))}
              </BlockStack>
            )}
          </BlockStack>
        </Card>

        <Card>
          <InlineGrid columns={{ xs: 1, md: 2 }} gap="400">
          <BlockStack gap="300">
            <Text as="h2" variant="headingMd">How reels look</Text>
            <ChoiceList
              title="Layout"
              choices={[
                { label: 'Stories', value: 'stories', helpText: 'Round bubbles, like Instagram stories.' },
                { label: 'Carousel', value: 'carousel', helpText: 'A row of tall video cards that play by themselves.' },
              ]}
              selected={[config.layout]}
              onChange={(v) => setConfig((c) => ({ ...c, layout: v[0] }))}
            />
            <TextField label="Title above the reels" value={config.title} maxLength={60} autoComplete="off"
              helpText="Leave empty for no title." onChange={(v) => setConfig((c) => ({ ...c, title: v }))} />
            <InlineStack align="end">
              <Button variant="primary" onClick={saveConfig} loading={savingConfig} disabled={!configChanged}>Save</Button>
            </InlineStack>
          </BlockStack>
          <SectionPreview reels={reels} config={config} onOpen={setPreviewId} shop={shop} />
          </InlineGrid>
        </Card>

        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingMd">Show it on your store</Text>
            <Text as="p" tone="subdued">Add the Reels block to your theme once. It shows the reels you switched on for that page.</Text>
            <ButtonGroup>
              {seen && seen.home ? null : <Button url={addHomeBlockUrl(shop, BLOCK_HANDLE)} target="_blank">Add to home page</Button>}
              {seen && seen.product ? null : <Button url={addProductBlockUrl(shop, BLOCK_HANDLE)} target="_blank">Add to product page</Button>}
            </ButtonGroup>
            {seen && (seen.home || seen.product) ? (
              <Text as="p" tone="success">{`✓ On your ${[seen.home && 'home page', seen.product && 'product pages'].filter(Boolean).join(' and ')}`}</Text>
            ) : null}
            {seen && seen.home && seen.product ? null : (
              <Text as="p" tone="subdued">Then click Save in the theme editor. This page updates when a shopper next opens your store.</Text>
            )}
          </BlockStack>
        </Card>
      </BlockStack>

      <ReelPlayerModal reels={reels} startId={previewId} onClose={() => setPreviewId(null)} />
      <AddReelChooser open={addMode === 'choose'} onClose={() => setAddMode('')} onChoose={chooseAdd} uploadBlocked={needsPermission} />
      <LinkReelModal
        open={addMode === 'link'}
        shop={shop}
        maxProducts={maxProducts}
        onClose={() => setAddMode('')}
        onPermission={() => { setAddMode(''); setNeedsPermission(true); }}
        onAdded={(reel) => reelsAdded([reel], reel.source === 'embed'
          ? 'Reel added. It plays in Instagram’s player on your store.'
          : 'Reel added. Shopify is getting the video ready; it shows on your store in a minute or two.')}
      />
      <InstagramReelsModal
        open={addMode === 'instagram'}
        shop={shop}
        maxProducts={maxProducts}
        roomLeft={limit === null ? null : Math.max(0, limit - reels.length)}
        onClose={() => setAddMode('')}
        onPermission={() => { setAddMode(''); setNeedsPermission(true); }}
        onPasteLink={() => setAddMode('link')}
        onAdded={(reel) => setReels((cur) => [...cur, reel])}
        onDone={(n) => reelsAdded([], `${n} reel${n === 1 ? '' : 's'} added from Instagram.`)}
      />

      <input ref={fileRef} type="file" accept="video/mp4,video/quicktime,video/webm" style={{ display: 'none' }}
        onChange={onFilePicked} data-testid="reel-file" />

      <Modal
        open={upload.open}
        onClose={() => { if (!uploadBusy) setUpload({ ...EMPTY_UPLOAD }); }}
        title="Upload reel"
        primaryAction={{ content: 'Save reel', onAction: saveUpload, disabled: upload.phase !== 'ready', loading: upload.phase === 'saving' }}
        secondaryActions={[{ content: 'Cancel', onAction: () => setUpload({ ...EMPTY_UPLOAD }), disabled: uploadBusy }]}
      >
        <Modal.Section>
          <BlockStack gap="400">
            {upload.error && <Banner tone="critical"><Text as="p">{upload.error}</Text></Banner>}
            <BlockStack gap="200">
              <Text as="h3" variant="headingSm">1. Video</Text>
              {upload.phase === 'pick' && (
                <BlockStack gap="100">
                  <InlineStack><Button onClick={() => fileRef.current && fileRef.current.click()}>Choose video</Button></InlineStack>
                  <Text as="p" tone="subdued">MP4, MOV or WebM. Up to {MAX_SECONDS} seconds and {MAX_MB} MB. Tall (9:16) videos look best.</Text>
                </BlockStack>
              )}
              {upload.phase === 'checking' && <Text as="p" tone="subdued">Checking {upload.fileName}…</Text>}
              {['uploading', 'ready', 'saving'].includes(upload.phase) && (
                <BlockStack gap="100">
                  <Text as="p">{upload.fileName}</Text>
                  <ProgressBar progress={upload.progress} size="small" tone={upload.phase === 'uploading' ? 'highlight' : 'success'} />
                  <Text as="p" tone="subdued">{upload.phase === 'uploading' ? `Uploading… ${upload.progress}%` : 'Uploaded'}</Text>
                </BlockStack>
              )}
            </BlockStack>

            <BlockStack gap="200">
              <Text as="h3" variant="headingSm">2. Products in this video</Text>
              {upload.products.length > 0 && (
                <BlockStack gap="100">
                  {upload.products.map((p) => <Text as="p" key={p.id}>{p.title}</Text>)}
                </BlockStack>
              )}
              <InlineStack>
                <Button onClick={pickUploadProducts}>{upload.products.length ? 'Change products' : 'Add products'}</Button>
              </InlineStack>
              <Text as="p" tone="subdued">Up to {maxProducts}. Shoppers see them with an Add to cart button.</Text>
            </BlockStack>

            <ChoiceList
              allowMultiple
              title="3. Show on"
              choices={[{ label: PAGE_LABELS.home, value: 'home' }, { label: PAGE_LABELS.product, value: 'product' }]}
              selected={upload.pages}
              error={upload.pages.length ? undefined : 'Choose at least one page.'}
              onChange={(v) => setUpload((u) => ({ ...u, pages: v }))}
            />
            <TextField label="Caption (optional)" value={upload.caption} maxLength={120} autoComplete="off"
              onChange={(v) => setUpload((u) => ({ ...u, caption: v }))} />
          </BlockStack>
        </Modal.Section>
      </Modal>

      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title="Delete this reel?"
        primaryAction={{ content: 'Delete', destructive: true, onAction: doDelete }}
        secondaryActions={[{ content: 'Cancel', onAction: () => setConfirmDelete(null) }]}
      >
        <Modal.Section>
          <Text as="p">The reel leaves your store and the video is removed from your Shopify Files. This can&apos;t be undone.</Text>
        </Modal.Section>
      </Modal>
    </Page>
  );
}

function ReelRow({ reel, seen, first, last, busy, onUp, onDown, onToggle, onPage, onProducts, onDelete, onPreview }) {
  const names = (reel.products || []).map((p) => p.title).join(', ');
  const missing = seen && reel.enabled && reel.status === 'ready'
    ? [['home', 'home page'], ['product', 'product pages']].filter(([p]) => reel.pages.includes(p) && !seen[p]).map(([, name]) => name)
    : [];
  return (
    <Box padding="300" borderWidth="025" borderColor="border" borderRadius="200">
      <InlineStack gap="300" wrap={false} blockAlign="start">
        <button type="button" onClick={onPreview} aria-label="Watch this reel" style={{ position: 'relative', border: 0, padding: 0, background: 'none', cursor: 'pointer' }}>
          <Thumbnail source={thumbOf(reel) || 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs='} alt={reel.caption || 'Reel'} size="large" />
          <span aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 22, textShadow: '0 1px 4px rgba(0,0,0,.6)' }}>▶</span>
        </button>
        <BlockStack gap="150">
          <InlineStack gap="200" blockAlign="center">
            {statusBadge(reel)}
            {SOURCE_LABELS[reel.source] ? <Badge>{SOURCE_LABELS[reel.source]}</Badge> : null}
            {reel.caption ? <Text as="span" fontWeight="semibold">{reel.caption}</Text> : null}
            {reel.permalink ? <Button variant="plain" url={reel.permalink} target="_blank">View on Instagram</Button> : null}
          </InlineStack>
          <Text as="p" tone={names ? undefined : 'subdued'}>{names || 'No products tagged'}</Text>
          <Text as="p" tone="subdued">{`${reel.views} views · ${reel.productTaps} product taps · ${reel.addToCarts} added to cart`}</Text>
          <InlineStack gap="300">
            {['home', 'product'].map((p) => (
              <Checkbox key={p} label={PAGE_LABELS[p]} checked={reel.pages.includes(p)} disabled={busy} onChange={() => onPage(p)} />
            ))}
          </InlineStack>
          {missing.length ? (
            <Text as="p" tone="caution">{`Not on your ${missing.join(' and ')} yet. Add the Reels block below, under “Show it on your store”.`}</Text>
          ) : null}
          <InlineStack gap="200">
            <Button size="slim" onClick={onPreview}>Watch</Button>
            <Button size="slim" onClick={onToggle} disabled={busy || reel.status !== 'ready'}>{reel.enabled ? 'Hide' : 'Show'}</Button>
            <Button size="slim" onClick={onProducts} disabled={busy}>Products</Button>
            <Button size="slim" onClick={onUp} disabled={busy || first} accessibilityLabel="Move up">↑</Button>
            <Button size="slim" onClick={onDown} disabled={busy || last} accessibilityLabel="Move down">↓</Button>
            <Button size="slim" tone="critical" variant="plain" onClick={onDelete} disabled={busy}>Delete</Button>
          </InlineStack>
        </BlockStack>
      </InlineStack>
    </Box>
  );
}
