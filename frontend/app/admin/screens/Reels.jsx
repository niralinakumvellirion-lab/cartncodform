'use client';

/**
 * Shoppable reels (phase 126; phase 191: the Automation page's look). The seller uploads short videos, tags products and picks where they show.
 * Videos go from the browser straight to the store's own Shopify Files (staged upload); the backend only
 * saves the reel. Business rules (limits, validation) live in backend/utils/reels.js.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { addHomeBlockUrl, addProductBlockUrl } from '../../../lib/themeEditor';
import InlineStyle from '../../components/InlineStyle';
import { Button, Empty, Field, Icon, Loading, Note, Option, Page, Section, Side, Switch, Window } from '../look';
import { ReelPlayerModal, SectionPreview, thumbOf } from './ReelPreview';
import { AddWays, InstagramReelsModal, LinkReelModal, ReelDetails, openProductPicker } from './ReelSources';
import { Choices, Line, OnStore, SaveFoot, WidgetStyle, useStoreFace } from './widgetParts';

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
const PLACES = { home: 'home page', product: 'product pages' };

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
  const [addMode, setAddMode] = useState(''); // '' | link | instagram
  const [tab, setTab] = useState('reels'); // reels · look
  const [openId, setOpenId] = useState(''); // the reel whose settings are open
  const [saved, setSaved] = useState(false); // the look was just saved
  const [configError, setConfigError] = useState('');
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
  const store = useStoreFace(shop);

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

  function chooseAdd(mode) {
    setError('');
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
    setConfigError('');
    try {
      const res = await apiSend(`${base}/config`, 'PUT', config);
      setConfig(res.config);
      setSavedConfig(res.config);
      setSaved(true);
    } catch (e) {
      setConfigError(e.message || 'Could not save the settings.');
    } finally {
      setSavingConfig(false);
    }
  }

  function changeConfig(patch) {
    setConfig((c) => ({ ...c, ...patch }));
    setSaved(false);
    setConfigError('');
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

  if (loading) return <Page title="Reels"><Loading label="Loading your reels" /></Page>;

  const reelsOn = config.enabled && reels.length > 0; // the same rule as the Features page
  const uploadBusy = ['checking', 'uploading', 'saving'].includes(upload.phase);
  const editorUrl = { home: addHomeBlockUrl(shop, BLOCK_HANDLE), product: addProductBlockUrl(shop, BLOCK_HANDLE) };
  // Pages a reel should be on, where the theme does not have the Reels block yet.
  const missing = !reelsOn ? [] : ['home', 'product'].filter((p) => !(seen && seen[p])
    && reels.some((x) => x.enabled && x.status === 'ready' && x.pages.includes(p)));
  const ways = <AddWays onChoose={chooseAdd} disabled={atLimit} uploadBlocked={needsPermission} />;

  const note = (
    <>
      {loadError ? <Note bad action={<Button kind="l" small onClick={load}>Try again</Button>}><b>Could not load your reels.</b> {loadError}</Note> : null}
      {error ? <Note bad onClose={() => setError('')}>{error}</Note> : null}
      {notice ? <Note icon="done" onClose={() => setNotice('')}>{notice}</Note> : null}
      {needsPermission ? (
        <Note icon="lock" action={<Button small onClick={approvePermission} disabled={approving}>{approving ? 'Approving…' : 'Approve'}</Button>}>
          <b>Approve permission to save videos.</b> Reels are kept in your store&apos;s own Shopify Files. Shopify asks for your OK once.
        </Note>
      ) : null}
      {atLimit ? <Note icon="stock"><b>{`Your plan allows ${limit} ${limit === 1 ? 'reel' : 'reels'}.`}</b> Delete a reel, or move to the All-in-one plan to add more.</Note> : null}
      {missing.length ? (
        <Note icon="home" action={<span className="rl-to">{missing.map((p) => <Button key={p} small kind={configChanged ? 'l' : ''} href={editorUrl[p]} external>{`Add to ${p === 'home' ? 'home' : 'product'} page`}</Button>)}</span>}>
          <b>{`Add the Reels block to your ${missing.map((p) => PLACES[p]).join(' and ')}.`}</b> Then click Save in the theme editor.
        </Note>
      ) : null}
    </>
  );

  return (
    <>
      <Page
        title="Reels"
        beside={saved && !configChanged ? <span className="lo-ch is-ok" role="status">Saved</span> : null}
        right={<OnStore name="Reels" on={reelsOn} disabled={!reels.length || switching || !savedConfig} onChange={switchReels} />}
        note={note}
        tabs={[
          { id: 'reels', name: 'Your reels', icon: 'look', count: reels.length || null },
          { id: 'look', name: 'Look', icon: 'sliders', tone: 'offer' },
        ]}
        tab={tab} onTab={setTab}
        side={<Side auto><SectionPreview reels={reels} config={config} onOpen={setPreviewId} store={store} shop={shop} /></Side>}
      >
        <WidgetStyle />
        <InlineStyle css={CSS} />
        {tab === 'reels' ? (
          reels.length ? (
            <>
              <div className="rl-hd">{ways}{limit === null ? null : <span className="lo-co">{`${reels.length} of ${limit} reels`}</span>}</div>
              <ul className="rl-l">
                {reels.map((reel, i) => (
                  <ReelRow
                    key={reel.id}
                    reel={reel}
                    open={openId === reel.id}
                    onOpen={() => setOpenId(openId === reel.id ? '' : reel.id)}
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
              </ul>
            </>
          ) : loadError ? null : (
            <Empty title="No reels yet" action={ways}>Shoppers watch your short videos and buy the products in them, without leaving the page.</Empty>
          )
        ) : (
          <>
            <Section>
              <div className="lo-f">Layout
                <Choices label="Layout" value={config.layout} onChange={(layout) => changeConfig({ layout })} list={[['stories', 'Stories', <Drawn key="s" round />], ['carousel', 'Carousel', <Drawn key="c" />]]} />
              </div>
            </Section>
            <Section>
              <Field label="Title above the reels" hint="Empty: no title">
                <input type="text" className="lo-i rl-ti" value={config.title} maxLength={60} autoComplete="off" onChange={(e) => changeConfig({ title: e.target.value })} aria-label="Title above the reels" />
              </Field>
            </Section>
            <Section title="On your store">
              {['home', 'product'].map((p) => (
                <Line key={p} name={PAGE_LABELS[p]}>
                  {seen && seen[p] ? <span className="lo-ch is-ok">Added</span>
                    : missing.includes(p) ? <span className="lo-ch">Not added yet</span>
                      : <Button kind="l" small href={editorUrl[p]} external>{`Add to ${p === 'home' ? 'home' : 'product'} page`}</Button>}
                </Line>
              ))}
            </Section>
          </>
        )}
        <SaveFoot dirty={!!configChanged} saving={savingConfig} error={configError} onSave={saveConfig} onDiscard={() => { setConfig(savedConfig); setConfigError(''); }} />
      </Page>

      <ReelPlayerModal reels={reels} startId={previewId} onClose={() => setPreviewId(null)} />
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

      {upload.open ? (
        <Window
          title="Upload a video"
          onClose={() => { if (!uploadBusy) setUpload({ ...EMPTY_UPLOAD }); }}
          footer={<>
            <Button kind="l" onClick={() => setUpload({ ...EMPTY_UPLOAD })} disabled={uploadBusy}>Cancel</Button>
            <Button onClick={saveUpload} disabled={upload.phase !== 'ready'}>{upload.phase === 'saving' ? 'Saving…' : 'Save reel'}</Button>
          </>}
        >
          <div className="rl-fm">
            {upload.error && <Note bad>{upload.error}</Note>}
            <div className="lo-f">Video
              {upload.phase === 'pick' ? (
                <>
                  <button type="button" className="rl-pk" onClick={() => fileRef.current && fileRef.current.click()}><Icon d={UPLOAD} />Choose video</button>
                  <small>MP4, MOV or WebM, up to {MAX_SECONDS} seconds and {MAX_MB} MB. Tall (9:16) videos look best.</small>
                </>
              ) : (
                <div className="rl-up">
                  <span>{upload.fileName}</span>
                  <em>{upload.phase === 'checking' ? 'Checking…' : upload.phase === 'uploading' ? `${upload.progress}%` : 'Uploaded'}</em>
                  <i role="progressbar" aria-label="Upload" aria-valuenow={upload.progress} aria-valuemin={0} aria-valuemax={100}><b style={{ width: `${upload.progress}%` }} /></i>
                </div>
              )}
            </div>
            <ReelDetails
              products={upload.products} onPick={pickUploadProducts} maxProducts={maxProducts}
              pages={upload.pages} setPages={(pages) => setUpload((u) => ({ ...u, pages }))}
              caption={upload.caption} setCaption={(caption) => setUpload((u) => ({ ...u, caption }))}
            />
          </div>
        </Window>
      ) : null}

      {confirmDelete ? (
        <Window title="Delete this reel?" onClose={() => setConfirmDelete(null)} footer={<>
          <Button kind="l" onClick={() => setConfirmDelete(null)}>Cancel</Button>
          <Button kind="bad" onClick={doDelete}>Delete</Button>
        </>}>
          <p>The reel leaves your store and the video is removed from your Shopify Files. This can&apos;t be undone.</p>
        </Window>
      ) : null}
    </>
  );
}

const UPLOAD = 'M12 15.5V4.5M7.5 9 12 4.5 16.5 9M4.5 15v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3';
const UP = 'm6 14.5 6-6 6 6';
const DOWN = 'm6 9.5 6 6 6-6';

// A reel that is not ready has no numbers yet: its state stands in their place.
const WAITING = {
  processing: <span className="lo-ch is-wait rl-wt">Getting ready</span>,
  failed: <span className="lo-ch is-bad rl-wt">Video failed</span>,
};

/** One reel: its picture, its name and numbers, on or off; its pages, products and place under it. */
function ReelRow({ reel, open, onOpen, first, last, busy, onUp, onDown, onToggle, onPage, onProducts, onDelete, onPreview }) {
  const products = (reel.products || []).map((p) => p.title).join(', ');
  const name = reel.caption || products || 'Reel';
  const picture = thumbOf(reel);
  return (
    <li className={`lo-ro${open ? ' is-now' : ''}`}>
      <div className="lo-rw rl-rw">
        <button type="button" className="rl-th" onClick={onPreview} aria-label="Watch this reel">
          {picture ? <img src={picture} alt="" /> : null}<i aria-hidden="true" />
        </button>
        <span className="rl-nm">
          <button type="button" className="lo-nm" aria-expanded={open} onClick={onOpen}>{name}</button>
          <small>
            <span>{reel.caption ? products || 'No products tagged' : products ? '' : 'No products tagged'}</span>
            {SOURCE_LABELS[reel.source] ? <span>{SOURCE_LABELS[reel.source]}</span> : null}
          </small>
          {WAITING[reel.status] || (
            <>
              <small className="rl-st">{`${reel.views} views · ${reel.productTaps} product taps · ${reel.addToCarts} added to cart`}</small>
              <small className="rl-st rl-sh">{`${reel.views} views · ${reel.productTaps} taps · ${reel.addToCarts} in cart`}</small>
            </>
          )}
        </span>
        <Switch on={reel.enabled && reel.status === 'ready'} label={`Show ${name}`} disabled={busy || reel.status !== 'ready'} onChange={onToggle} />
      </div>
      {open ? (
        <div className="rl-bd">
          <span className="rl-pp" role="group" aria-label="Show on">
            {['home', 'product'].map((p) => (
              <Option key={p} type="checkbox" checked={reel.pages.includes(p)} disabled={busy} onChange={() => onPage(p)}>{PAGE_LABELS[p]}</Option>
            ))}
          </span>
          <span className="rl-ac">
            {reel.permalink ? <a className="lo-a" href={reel.permalink} target="_blank" rel="noreferrer">View on Instagram</a> : null}
            <Button kind="l" small onClick={onProducts} disabled={busy}>{products ? 'Change products' : 'Tag products'}</Button>
            <button type="button" className="lo-xx" onClick={onUp} disabled={busy || first} aria-label="Move up"><Icon d={UP} /></button>
            <button type="button" className="lo-xx" onClick={onDown} disabled={busy || last} aria-label="Move down"><Icon d={DOWN} /></button>
            <button type="button" className="lo-xx" onClick={onDelete} disabled={busy} aria-label="Delete reel"><Icon name="bin" /></button>
          </span>
        </div>
      ) : null}
    </li>
  );
}

const Drawn = ({ round }) => <span className={`rl-dr${round ? ' is-r' : ''}`}><i /><i /><i /></span>;

const CSS = `
.rl-hd{display:flex;align-items:center;gap:12px;padding:6px 16px 14px 12px}.rl-hd .rl-ways{flex:1}
.rl-ways{display:flex;flex-wrap:wrap;gap:8px}.rl-ways button{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 16px 0 13px;border-radius:99px;font-weight:550;color:#0B0B12;white-space:nowrap;box-shadow:inset 0 0 0 1px #E1DFDB;transition:box-shadow .16s}.rl-ways button:hover:not(:disabled){box-shadow:inset 0 0 0 1px #B9B5AF}.rl-ways button:disabled{color:#A8A29E;cursor:default}.rl-ways .lo-ic{color:#57534E}.lo-no .rl-ways{justify-content:center;margin-top:14px}
.rl-l>li+li:not(.is-now){box-shadow:none}.rl-rw{min-height:72px;gap:14px}.rl-rw>.rl-th,.rl-rw>[role=switch]{position:relative;z-index:1}
.rl-th{flex:none;width:42px;height:56px;border-radius:9px;overflow:hidden;background:#E9E6E0}.rl-th img{display:block;width:100%;height:100%;object-fit:cover}.rl-th i{position:absolute;inset:0;margin:auto;width:20px;height:20px;border-radius:50%;background:rgba(11,11,18,.55)}.rl-th i::after{content:"";position:absolute;inset:0;margin:auto;left:2px;width:0;height:0;border:solid transparent;border-width:4px 0 4px 7px;border-left-color:#fff}
.rl-nm{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:16px;flex:1;min-width:0;align-items:center}.rl-nm>.lo-nm{grid-column:1}.rl-nm small{grid-column:1;display:flex;gap:10px;min-width:0;font-size:13px;line-height:18px;color:#6B6560;white-space:nowrap}.rl-nm small span{overflow:hidden;text-overflow:ellipsis}.rl-nm small span:empty{display:none}.rl-nm small span+span{flex:none;color:#8A847C}.rl-nm .rl-st{grid-area:1/2/span 2;font-size:14px;font-variant-numeric:tabular-nums}
.rl-nm .rl-sh{display:none}.rl-wt{grid-area:1/2/span 2}
.rl-bd{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 24px;padding:4px 12px 16px 68px;animation:lo-in .26s var(--ease)}.rl-pp{display:flex;flex-wrap:wrap;gap:10px 22px}.rl-ac{display:flex;align-items:center;gap:4px}.rl-ac>.lo-btn{margin-right:6px}.rl-ac>.lo-a{margin-right:12px}.rl-ac .lo-xx .lo-ic{width:18px;height:18px}.rl-ac .lo-xx:disabled{opacity:.35;cursor:default}
.rl-ti{max-width:420px}.rl-to{display:flex;flex-wrap:wrap;gap:6px}
.rl-dr{display:flex;gap:3px;align-items:center;margin-right:2px}.rl-dr i,.wg-ch .rl-dr i,.wg-ch [aria-checked=true] .rl-dr i{width:9px;height:16px;border-radius:2.5px;background:#C9C4BC;box-shadow:none}.wg-ch .rl-dr.is-r i{height:10px;width:10px;border-radius:50%}
.rl-fm{display:grid;gap:18px}.rl-fm .lo-nx{margin:0}.rl-pk{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;height:76px;border-radius:14px;background:#F6F5F2;font-weight:550;color:#0B0B12}.rl-pk:hover{background:#EFEDE9}
.rl-up{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 12px;font-weight:500;color:#0B0B12}.rl-up span{min-width:0;overflow:hidden;text-overflow:ellipsis}.rl-up em{font-style:normal;color:#6B6560;font-variant-numeric:tabular-nums}.rl-up>i{flex:1 0 100%;height:5px;border-radius:9px;background:#EDEBE7;overflow:hidden}.rl-up b{display:block;height:100%;border-radius:9px;background:var(--ac);transition:width .2s}
@media (max-width:1619px){.rl-hd .rl-ways button{padding:0 13px 0 11px;gap:6px;font-size:14px}.rl-hd:has(>.lo-co) .rl-ways .lo-ic{display:none}.rl-hd:has(>.lo-co) .rl-ways button{padding:0 13px}.rl-wt{grid-area:auto;grid-column:1;justify-self:start;margin-top:3px;line-height:21px;font-size:12.5px}.rl-nm .rl-st{grid-area:auto;grid-column:1;font-size:13px}.rl-rw{min-height:84px}.rl-th{height:62px}}
@media (max-width:759px){.rl-hd:has(>.lo-co) .rl-ways .lo-ic{display:block}.rl-hd:has(>.lo-co) .rl-ways button{padding:0 4px}.rl-hd{flex-wrap:wrap;padding:4px 8px 12px}.rl-hd>.lo-co{display:none}.rl-ways{flex-wrap:nowrap;width:100%}.rl-hd .rl-ways button,.lo-no .rl-ways button{flex:1;flex-direction:column;justify-content:center;gap:5px;height:66px;padding:0 4px;border-radius:14px;font-size:12.5px;line-height:16px}.rl-rw{gap:12px}.rl-bd{padding:4px 8px 16px}.rl-nm small{flex-wrap:nowrap}.rl-nm .rl-st{display:none}.rl-nm .rl-sh{display:block;overflow:hidden;text-overflow:ellipsis}.rl-ac{width:100%}.rl-ac>.lo-btn{margin-right:auto}}
`;
