'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { apiGet, apiSend } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import { Button, Empty, Field, Icon, Loading, Note, Option, Page, SaveBar, Section, Seg, Side, leaveFirst, useShopifyBar } from '../look';
import { adminHref } from '../components/EmptyState';
import { GOOGLE_FONTS_HREF, SEGMENTS, TYPE_LABELS, VALID_TYPES, EMPTY_DRAFT, draftFromTemplate } from './emailStudio/lib';
import { LAYOUT_INFO } from './emailStudio/layoutWires';
import { COLORS } from './emailStudio/palette';
import TemplatePicker from './emailStudio/TemplatePicker';
import PhotoCard from './emailStudio/PhotoCard';
import LayoutCard from './emailStudio/LayoutCard';
import ColourCard from './emailStudio/ColourCard';
import FontCard from './emailStudio/FontCard';
import WordsCard from './emailStudio/WordsCard';
import PreviewStage from './emailStudio/PreviewStage';
import FestivalMessagePicker, { kindsFor } from '../components/FestivalMessagePicker';
import { festivalDraft, wordsFor, emailName, isFestivalEmail, READY_DESIGNS } from '../lib/festivalEmail';
import { SECTION_HL } from './emailStudio/previewHighlight';
import _eng from '../lib/emailEngine';

const { PRESETS: ENGINE_PRESETS, FONT_ORDER, FONTS } = _eng || {};

const STARTER_TYPES = ['special_offer', 'festival', 'normal'];

// ── Tabs: the templates, then the parts of the chosen one. The ids are the ones previewHighlight.js knows ──
const TABS = [
  { id: 'templates', name: 'Templates', icon: 'mail' },
  { id: 'words', name: 'Words', d: 'M5 7.500V5h14v2.500M12 5v14M9 19h6', tone: 'cart' },
  { id: 'photo', name: 'Photo', d: 'M4 5h16v14H4zM4 16l5-5 4.500 4.500 2.500-2.500 4 4M15.500 9h.01', tone: 'back' },
  { id: 'layout', name: 'Style', d: 'M4 5h16v14H4zM4 10h16M10 10v9', tone: 'look' },
  { id: 'colours', name: 'Colours', d: 'M12 3.500s6 6.200 6 10.500a6 6 0 0 1-12 0c0-4.300 6-10.500 6-10.500z', tone: 'offer' },
  { id: 'fonts', name: 'Fonts', d: 'M5.500 19 12 5l6.500 14M8 14h8', tone: 'look' },
  { id: 'send', name: 'Send', d: 'M20 4 10.500 13.500M20 4l-6 16-3.500-6.500L4 10z', tone: 'done' },
].map(({ d, name, ...t }) => ({ ...t, name: d ? <><Icon d={d} />{name}</> : name }));

const people = (n) => `${n} ${n === 1 ? 'customer' : 'customers'}`;

// ── Main screen ───────────────────────────────────────────────────────────────
export default function EmailTemplatesScreen() {
  const searchParams = useSearchParams();
  const shopParam     = searchParams ? (searchParams.get('shop')     || '') : '';
  const templateParam = searchParams ? (searchParams.get('template') || '') : '';
  const focusParam    = searchParams ? (searchParams.get('focus')    || '') : '';
  const backParam     = searchParams ? (searchParams.get('back')     || '') : '';

  // Phase 163: opened from a festival popup (?festival=&kind=&offer=&code=).
  const festivalParam = searchParams ? (searchParams.get('festival') || '') : '';
  const kindParam     = searchParams ? (searchParams.get('kind')     || 'wishes') : 'wishes';
  const [festival, setFestival]         = useState(null);
  const [festivalKind, setFestivalKind] = useState('');  // '' = the words saved in the email
  const [festivalOffer, setFestivalOffer] = useState({ offer: '', code: '' });
  const [festivalError, setFestivalError] = useState('');
  const festivalWords = useRef({}); // what the seller wrote, per kind

  const templateAutoSelected = useRef(false);

  // Store brand data
  const [store, setStore] = useState({ shopName: '', logoUrl: null, primaryColor: null, shopDomain: '' });

  // Template list
  const [templates, setTemplates]   = useState([]);
  const [loading, setLoading]       = useState(true);
  const [loadError, setLoadError]   = useState('');
  const [seeding, setSeeding]       = useState(false);
  const [seedError, setSeedError]   = useState('');
  const [seedCount, setSeedCount]   = useState(0);
  const [justSeeded, setJustSeeded] = useState(false);
  const [seedDismissed, setSeedDismissed] = useState(false);

  // Selection
  const [selectedId, setSelectedId] = useState(null);
  const [isNew, setIsNew]           = useState(false);
  const [filter, setFilter]         = useState('all');
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting, setDeleting]     = useState(false);

  // Draft + dirty
  const [draft, setDraft]         = useState(EMPTY_DRAFT);
  const [savedDraft, setSavedDraft] = useState(null);
  const dirty = useMemo(() =>
    !!savedDraft && JSON.stringify(draft) !== JSON.stringify(savedDraft),
  [draft, savedDraft]);

  const shopifyBar = useShopifyBar(); // it asks by itself before unsaved words are left
  const [pendingNav, setPendingNav] = useState(null);

  // Save
  const [saving, setSaving]     = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [saveOk, setSaveOk]     = useState(false);

  // Photo upload
  const [uploading, setUploading]     = useState(false);
  const [photoError, setPhotoError]   = useState('');
  const [photoCardKey, setPhotoCardKey] = useState(0);

  // Generate with AI
  const [generating, setGenerating]   = useState(false);
  const [genError, setGenError]       = useState('');
  const [genNotice, setGenNotice]     = useState('');
  const [productTitle, setProductTitle] = useState('');
  const [genConfirm, setGenConfirm]   = useState(false);

  // Send test
  const [sendRecipient, setSendRecipient] = useState('');
  const [sending, setSending]             = useState(false);
  const [sendResult, setSendResult]       = useState(null);

  // Broadcast
  const [broadcastSegment, setBroadcastSegment]       = useState('everyone');
  const [broadcastCount, setBroadcastCount]           = useState(null);
  const [broadcastCountLoading, setBroadcastCountLoading] = useState(false);
  const [broadcastConfirm, setBroadcastConfirm]       = useState(false);
  const [broadcasting, setBroadcasting]               = useState(false);
  const [broadcastResult, setBroadcastResult]         = useState(null);

  // Preview controls
  const [deviceView, setDeviceView] = useState('desktop'); // 'desktop' | 'mobile'
  const [viewMode, setViewMode]     = useState('fit');      // 'fit' | 'actual'
  const [tab, setTab] = useState(templateParam || festivalParam ? (focusParam === 'photo' ? 'photo' : 'words') : 'templates');
  const [highlight, setHighlight]   = useState(null);       // { key, n } — outlined in the preview (phase 70)
  const hlN = useRef(0);
  const markChanged = (key) => { hlN.current += 1; setHighlight({ key, n: hlN.current }); };

  // ── Effects ──────────────────────────────────────────────────────────────────

  // A small window has no room for the computer's email
  useEffect(() => { if (window.innerWidth < 1100) setDeviceView('mobile'); }, []);

  // Load Google Fonts once
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (document.querySelector(`link[href*="fonts.googleapis.com"][data-etpl]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = GOOGLE_FONTS_HREF;
    link.setAttribute('data-etpl', '1');
    document.head.appendChild(link);
  }, []);

  // Load brand data
  useEffect(() => {
    const shop = shopParam || (typeof window !== 'undefined' && window.shopify?.config?.shop) || '';
    if (!shop) return;
    setStore(s => ({ ...s, shopDomain: shop }));
    apiGet(`/api/profiles/${encodeURIComponent(shop)}/settings`)
      .then(data => {
        setStore({ shopName: data.shopName || '', logoUrl: data.logoUrl || null, primaryColor: data.primaryColor || null, shopDomain: shop });
      })
      .catch(() => {});
  }, [shopParam]);

  useEffect(() => { loadTemplates(); }, []);

  // Nothing chosen (no ?template=): open the first template so the preview is never blank (Phase 34).
  useEffect(() => {
    if (templateParam || festivalParam || selectedId || isNew || templates.length === 0 || templateAutoSelected.current) return;
    templateAutoSelected.current = true;
    _doSelectTemplate(templates[0]);
  }, [templates]); // eslint-disable-line react-hooks/exhaustive-deps

  // Phase 163: a festival email. This festival's own saved email opens as it is; any other template is only
  // the look of a new email, so the template itself stays as it was.
  useEffect(() => {
    if (!festivalParam || templateAutoSelected.current || loading) return undefined;
    const source = [...templates, ...READY_DESIGNS].find((t) => t._id === templateParam);
    if (!source) return undefined;
    templateAutoSelected.current = true;
    apiGet('/api/push/festivals').then((list) => {
      const f = (Array.isArray(list) ? list : []).find((x) => x.name === festivalParam);
      if (!f) throw new Error('no festival');
      if (isFestivalEmail(source, f)) {
        _doSelectTemplate(source);
        setFestivalKind('');
      } else {
        const kind = kindsFor(f).some((k) => k.key === kindParam) ? kindParam : 'wishes';
        const offer = { offer: searchParams.get('offer') || '', code: searchParams.get('code') || '' };
        const shop = shopParam || (typeof window !== 'undefined' && window.shopify?.config?.shop) || '';
        const d = festivalDraft(source, f, kind, offer, shop);
        _doStartNew();
        setDraft(d); setSavedDraft(d);
        setFestivalKind(kind); setFestivalOffer(offer);
      }
      festivalWords.current = {};
      setFestival(f);
    }).catch(() => setFestivalError(`The ${festivalParam} email could not be opened. Go back and try again.`));
    return undefined;
  }, [templates, loading, festivalParam, templateParam]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-select from URL param
  useEffect(() => {
    if (festivalParam || !templateParam || templateAutoSelected.current || templates.length === 0) return;
    const match = templates.find(t => t._id === templateParam);
    if (match) {
      templateAutoSelected.current = true;
      _doSelectTemplate(match);
    }
  }, [templates, templateParam]); // eslint-disable-line react-hooks/exhaustive-deps

  // Broadcast count
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    async function doFetch() {
      setBroadcastCountLoading(true);
      setBroadcastCount(null);
      try {
        const data = await apiGet(`/api/email-templates/count?segment=${encodeURIComponent(broadcastSegment)}`);
        if (!cancelled) setBroadcastCount(data.count);
      } catch {
        if (!cancelled) setBroadcastCount(null);
      } finally {
        if (!cancelled) setBroadcastCountLoading(false);
      }
    }
    doFetch();
    return () => { cancelled = true; };
  }, [selectedId, broadcastSegment]);

  // ── Data helpers ──────────────────────────────────────────────────────────────

  async function loadTemplates() {
    setLoading(true);
    setLoadError('');
    setSeedError('');
    try {
      const data = await apiGet('/api/email-templates');
      const list = data.templates || [];
      setTemplates(list);
      const presentTypes = new Set(list.map(t => t.type));
      if (STARTER_TYPES.some(type => !presentTypes.has(type))) {
        setLoading(false);
        await runSeed(list.length);
        return;
      }
    } catch (e) {
      setLoadError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function runSeed(prevCount = 0) {
    setSeeding(true);
    setSeedError('');
    try {
      const data = await apiSend('/api/email-templates/seed', 'POST', {});
      const newList = data.templates || [];
      setTemplates(newList);
      const added = newList.length - prevCount;
      if (data.seeded && added > 0) { setSeedCount(added); setJustSeeded(true); }
    } catch (e) {
      setSeedError(e.message || 'Could not generate starter templates.');
    } finally {
      setSeeding(false);
    }
  }

  function setDraftField(field, value) {
    setDraft(d => ({ ...d, [field]: value }));
    markChanged(field);
    setSaveOk(false);
    setSaveError(null);
  }

  // Phase 163: the words of a kind go into the email. What was typed under another kind is kept.
  function putFestivalWords(kind, words) {
    setDraft((d) => ({ ...d, ...words, name: kindsFor(festival).some((k) => d.name === emailName(festival, k.key)) ? emailName(festival, kind) : d.name }));
    markChanged('body');
    setSaveOk(false);
    setSaveError(null);
  }
  function pickFestivalKind(kind) {
    const { subject, headline, eyebrow, body, offerText, note, ctaLabel } = draft;
    festivalWords.current[festivalKind] = { subject, headline, eyebrow, body, offerText, note, ctaLabel };
    putFestivalWords(kind, festivalWords.current[kind] || wordsFor(festival, kind, festivalOffer));
    setFestivalKind(kind);
  }
  function changeFestivalOffer(next) {
    setFestivalOffer(next);
    putFestivalWords('offer', wordsFor(festival, 'offer', next));
  }

  function tryNavigate(action) {
    if (dirty && shopifyBar) leaveFirst(action);
    else if (dirty || uploading) { setPendingNav(() => action); }
    else { action(); }
  }

  function executeNav() {
    if (pendingNav) { pendingNav(); setPendingNav(null); }
  }

  function _doSelectTemplate(t) {
    setFestival(null); // the choices belong to the festival email only
    const d = draftFromTemplate(t);
    setSelectedId(t._id); setIsNew(false);
    setDraft(d); setSavedDraft(d);
    setSaveError(null); setSaveOk(false); setConfirmDel(false);
    setSendResult(null); setSendRecipient(''); setProductTitle('');
    setGenError(''); setGenNotice(''); setGenConfirm(false);
    setBroadcastSegment('everyone'); setBroadcastCount(null);
    setBroadcastCountLoading(false); setBroadcastConfirm(false); setBroadcastResult(null);
    setPhotoError(''); setPhotoCardKey(k => k + 1);
  }

  function _doStartNew() {
    setFestival(null);
    setSelectedId(null); setIsNew(true);
    setDraft(EMPTY_DRAFT); setSavedDraft(EMPTY_DRAFT);
    setSaveError(null); setSaveOk(false); setConfirmDel(false);
    setSendResult(null); setSendRecipient(''); setProductTitle('');
    setGenError(''); setGenNotice(''); setGenConfirm(false);
    setBroadcastSegment('everyone'); setBroadcastCount(null);
    setBroadcastCountLoading(false); setBroadcastConfirm(false); setBroadcastResult(null);
    setPhotoError(''); setPhotoCardKey(k => k + 1);
  }

  function selectTemplate(t) { tryNavigate(() => _doSelectTemplate(t)); }
  function startNew()         { tryNavigate(() => { _doStartNew(); setTab('words'); }); }

  async function saveTemplate() {
    if (saving || uploading) return;
    setSaving(true); setSaveError(null); setSaveOk(false);
    try {
      let saved;
      if (selectedId) {
        const res = await apiSend(`/api/email-templates/${selectedId}`, 'PATCH', draft);
        saved = res.template;
        setTemplates(ts => ts.map(t => (t._id === selectedId ? saved : t)));
      } else {
        const res = await apiSend('/api/email-templates', 'POST', draft);
        saved = res.template;
        setTemplates(ts => [saved, ...ts]);
        setSelectedId(saved._id); setIsNew(false);
      }
      const d = draftFromTemplate(saved);
      setDraft(d); setSavedDraft(d); setSaveOk(true);
    } catch (e) {
      setSaveError(e.field ? { error: e.message, field: e.field } : e.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteTemplate() {
    if (!selectedId || deleting) return;
    setDeleting(true);
    try {
      await apiSend(`/api/email-templates/${selectedId}`, 'DELETE', {});
      setTemplates(ts => ts.filter(t => t._id !== selectedId));
      setSelectedId(null); setIsNew(false);
      setDraft(EMPTY_DRAFT); setSavedDraft(null); setConfirmDel(false);
      setPhotoCardKey(k => k + 1);
    } catch (e) {
      setSaveError(e.message); setConfirmDel(false);
    } finally {
      setDeleting(false);
    }
  }

  async function handlePhotoUpload(dataUrl, _file, clientErr) {
    if (clientErr) { setPhotoError(clientErr); return; }
    if (!dataUrl) return;
    setUploading(true); setPhotoError('');
    try {
      const data = await apiSend('/api/email-templates/photo', 'POST', { dataUrl });
      setDraft(d => ({ ...d, imageUrl: data.url, imgW: data.width, imgH: data.height }));
      setSavedDraft(sd => sd ? { ...sd, imageUrl: data.url, imgW: data.width, imgH: data.height } : sd);
      markChanged('imageUrl');
    } catch (e) {
      setPhotoError(e.message);
    } finally {
      setUploading(false);
    }
  }

  function handlePhotoRemove() {
    setDraft(d => ({ ...d, imageUrl: null, imgW: null, imgH: null }));
    setSaveOk(false);
    markChanged('imageUrl');
  }

  function handleGenerateClick() {
    setGenError(''); setGenNotice('');
    if (draft.subject.trim() || draft.body.trim()) { setGenConfirm(true); }
    else { runGenerate(); }
  }

  async function runGenerate() {
    setGenConfirm(false);
    if (generating) return;
    setGenerating(true); setGenError(''); setGenNotice('');
    try {
      const payload = { type: draft.type };
      if (productTitle.trim()) payload.productTitle = productTitle.trim();
      const data = await apiSend('/api/email-templates/generate', 'POST', payload);
      setDraft(d => ({
        ...d,
        subject:   data.subject   || d.subject,
        body:      data.body      || d.body,
        offerText: data.offerText != null ? (data.offerText || '') : d.offerText,
      }));
      setSaveOk(false);
      if (data.fallback) setGenNotice('The AI did not answer, so this is a starter text.');
    } catch (e) {
      setGenError(e.message || 'Generate failed. Please try again.');
    } finally {
      setGenerating(false);
    }
  }

  async function sendEmail() {
    const recipient = sendRecipient.trim();
    if (!selectedId || !recipient || sending) return;
    setSending(true); setSendResult(null);
    try {
      const isEmail = recipient.includes('@');
      const data = await apiSend(`/api/email-templates/${selectedId}/send`, 'POST',
        isEmail ? { email: recipient } : { profileId: recipient }
      );
      const tip = data.warnings && data.warnings.includes('no_photo') ? ' Tip: this email has no offer photo.' : '';
      setSendResult({ ok: true, id: data.id, tip });
    } catch (e) {
      setSendResult({ ok: false, error: e.message });
    } finally {
      setSending(false);
    }
  }

  async function sendBroadcast() {
    if (!selectedId || broadcasting) return;
    setBroadcasting(true); setBroadcastConfirm(false); setBroadcastResult(null);
    try {
      const data = await apiSend(`/api/email-templates/${selectedId}/broadcast`, 'POST', { segment: broadcastSegment });
      const tip = data.warnings && data.warnings.includes('no_photo') ? ' Tip: this email has no offer photo.' : '';
      setBroadcastResult({ ok: true, sent: data.sent, failed: data.failed, tip });
    } catch (e) {
      setBroadcastResult({ ok: false, error: e.message });
    } finally {
      setBroadcasting(false);
    }
  }

  function applyPreset(k) {
    if (!ENGINE_PRESETS || !ENGINE_PRESETS[k]) return;
    const p = ENGINE_PRESETS[k];
    setDraftField('layout', p.layout);
    setDraftField('color',  p.color);
    setDraftField('hFont',  p.hFont);
    setDraftField('bFont',  p.bFont);
    setDraftField('radius', p.radius);
    setDraftField('pageBg', null);
    setDraftField('cardBg', null);
  }

  function surpriseMe() {
    const layouts   = (LAYOUT_INFO || []).map(l => l.k);
    const allFonts  = FONT_ORDER || [];
    const bodyFonts = allFonts.filter(k => !(FONTS && FONTS[k] && FONTS[k].head));
    const radii     = ['round', 'sharp'];
    if (!layouts.length || !allFonts.length) return;
    function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
    setDraftField('layout', pick(layouts));
    setDraftField('color',  pick(COLORS));
    setDraftField('hFont',  pick(allFonts));
    setDraftField('bFont',  pick(bodyFonts.length ? bodyFonts : allFonts));
    setDraftField('radius', pick(radii));
    setDraftField('pageBg', null);
    setDraftField('cardBg', null);
  }

  function openTab(id) {
    setTab(id);
    if (SECTION_HL[id]) markChanged(SECTION_HL[id]);
  }

  function discard() {
    // A new one was never saved: back to the list.
    if (isNew) { setFestival(null); setIsNew(false); setDraft(EMPTY_DRAFT); setSavedDraft(null); }
    else setDraft(savedDraft);
     setSaveError(null); setSaveOk(false); setFestivalKind(''); festivalWords.current = {};
  }

  const showEditor   = isNew || !!selectedId;
  const waiting      = loading || seeding;
  const at           = showEditor || waiting ? tab : 'templates';
  const unsaved      = showEditor && (dirty || isNew);
  const sendDisabled = dirty || uploading;
  const problem      = typeof saveError === 'string' ? saveError : saveError && saveError.error;

  // ── The foot: one line, always the next thing to press ────────────────────────

  const saved = saveOk && !dirty ? <span className="es-ok" role="status">✓ Saved</span> : null;
  let foot = null;
  if (pendingNav) {
    foot = (
      <div className="lo-foot is-stick">
        <p>Discard your changes?</p>
        <Button kind="l" onClick={() => setPendingNav(null)}>Keep editing</Button>
        <Button kind="bad" onClick={executeNav}>Discard</Button>
      </div>
    );
  } else if (unsaved || (showEditor && !['templates', 'send'].includes(at))) {
    foot = <SaveBar dirty={unsaved} saving={saving} disabled={uploading} error={problem || ''} saved={saveOk} onSave={saveTemplate} onDiscard={discard} />;
  } else if (at === 'send' && broadcastConfirm) {
    foot = (
      <div className="lo-foot is-stick">
        <p>Send to {people(broadcastCount)}? This can&apos;t be undone.</p>
        <Button kind="l" onClick={() => setBroadcastConfirm(false)}>Cancel</Button>
        <Button onClick={sendBroadcast} disabled={broadcasting}>Yes, send</Button>
      </div>
    );
  } else if (at === 'send') {
    foot = (
      <div className="lo-foot is-stick">
        <i />{saved}
        <Button
          disabled={sendDisabled || broadcasting || broadcastCountLoading || broadcastCount === null || broadcastCount === 0 || broadcastCount > 90}
          onClick={() => setBroadcastConfirm(true)}
        >
          {broadcasting ? 'Sending…' : broadcastCount ? `Send to ${people(broadcastCount)}` : 'Send'}
        </Button>
      </div>
    );
  }

  // ── The open tab ──────────────────────────────────────────────────────────────

  const card = { draft, setDraftField, saveError };
  const body = {
    templates: () => (
      <TemplatePicker
        templates={templates} selectedId={selectedId} isNew={isNew} filter={filter} colour={store.primaryColor}
        onFilterChange={setFilter} onSelect={selectTemplate} onOpen={() => openTab('words')}
        confirmDel={confirmDel} setConfirmDel={setConfirmDel} onDelete={deleteTemplate} deleting={deleting}
      />
    ),
    words: () => (
      <Section className="lo-se es-ws">
        {isNew && !festival ? <Seg label="Kind of template" value={draft.type} list={VALID_TYPES.map((k) => [k, TYPE_LABELS[k]])} onChange={(v) => setDraftField('type', v)} /> : null}
        {festival ? (
          <div role="region" aria-label={`${festival.name} email`}>
            <FestivalMessagePicker
              festival={festival}
              kind={festivalKind}
              onKind={pickFestivalKind}
              offer={festivalOffer.offer}
              code={festivalOffer.code}
              onOffer={changeFestivalOffer}
            />
          </div>
        ) : null}
        <div className="lo-f">
          <label htmlFor="es-ai">Write with AI</label>
          <div className="es-go">
            <input id="es-ai" className="lo-i" value={productTitle} placeholder="About a product (optional), e.g. Banarasi Silk Kurti"
              onChange={(e) => { setProductTitle(e.target.value); setGenError(''); setGenNotice(''); setGenConfirm(false); }} />
            <Button kind="l" onClick={handleGenerateClick} disabled={generating}>{generating ? 'Writing…' : 'Write'}</Button>
          </div>
          {genConfirm ? (
            <div className="es-go es-cf">
              <b>Replace the subject, message and offer line?</b>
              <Button kind="l" small onClick={() => setGenConfirm(false)}>Cancel</Button>
              <Button small onClick={runGenerate}>Replace</Button>
            </div>
          ) : null}
          {genNotice ? <small role="status">{genNotice}</small> : null}
          {genError ? <small className="lo-er" role="alert">{genError}</small> : null}
        </div>
        <WordsCard {...card} />
      </Section>
    ),
    photo: () => (
      <Section>
        <PhotoCard
          key={photoCardKey}
          draft={draft}
          uploading={uploading}
          photoError={photoError}
          onUpload={handlePhotoUpload}
          onRemove={handlePhotoRemove}
          onClearError={() => setPhotoError('')}
        />
      </Section>
    ),
    layout: () => <LayoutCard {...card} onPreset={applyPreset} onSurprise={surpriseMe} />,
    colours: () => <ColourCard {...card} store={store} />,
    fonts: () => <FontCard {...card} />,
    send: () => (!selectedId || sendDisabled ? <Empty title={selectedId ? 'Save your changes first' : 'Save the template first'} /> : (
      <>
        <Section title="Send a test">
          <form className="es-go" onSubmit={(e) => { e.preventDefault(); sendEmail(); }}>
            <input className="lo-i" type="email" aria-label="Email address for the test" value={sendRecipient} placeholder="customer@example.com"
              onChange={(e) => { setSendRecipient(e.target.value); setSendResult(null); }} />
            <Button type="submit" kind="l" disabled={sending || !sendRecipient.trim()}>{sending ? 'Sending…' : 'Send'}</Button>
          </form>
          {sendResult ? <p className={sendResult.ok ? 'es-ok' : 'lo-er'} role={sendResult.ok ? 'status' : 'alert'}>{sendResult.ok ? `Sent.${sendResult.tip}` : sendResult.error}</p> : null}
        </Section>
        <Section title="Send to customers">
          <div className="es-op" role="radiogroup" aria-label="Who gets it">
            {SEGMENTS.map((s) => (
              <Option key={s.key} name="email-segment" checked={broadcastSegment === s.key}
                onChange={() => { setBroadcastSegment(s.key); setBroadcastConfirm(false); setBroadcastResult(null); }}>{s.label}</Option>
            ))}
          </div>
          {!broadcastCountLoading && broadcastCount === 0 ? <p className="lo-q">No customers in this group</p> : null}
          {!broadcastCountLoading && broadcastCount > 90 ? <p className="lo-er">{`Up to 90 emails can go out at once. This group has ${broadcastCount} customers, so choose a smaller one.`}</p> : null}
          {broadcastResult?.ok ? <p className="es-ok" role="status">{`Sent to ${broadcastResult.sent}${broadcastResult.failed > 0 ? `, failed ${broadcastResult.failed}` : ''}.${broadcastResult.tip}`}</p> : null}
          {broadcastResult && !broadcastResult.ok ? <p className="lo-er" role="alert">{broadcastResult.error}</p> : null}
          {festival ? <p className="lo-q">To send it later, add it in <Link className="lo-a" href={adminHref('/admin/queue')}>Queue</Link>.</p> : null}
        </Section>
      </>
    )),
  }[at];

  // ── Render ────────────────────────────────────────────────────────────────────

  const back = festivalParam
    ? { label: festivalParam, href: `/admin/dashboard?festival=${encodeURIComponent(festivalParam)}&channel=email` }
    : backParam === 'queue' ? { label: 'Queue', href: '/admin/queue' } : undefined;
  const notes = [
    festivalError ? <Note key="f" bad>{festivalError}</Note> : null,
    !waiting && loadError ? <Note key="l" bad>{loadError}</Note> : null,
    !waiting && seedError ? <Note key="s" bad action={<Button kind="l" small onClick={() => runSeed(templates.length)}>Try again</Button>}>{seedError}</Note> : null,
    problem && !(unsaved && !pendingNav) ? <Note key="e" bad>{problem}</Note> : null,
    justSeeded && !seedDismissed ? <Note key="n" closeLabel="Dismiss" onClose={() => setSeedDismissed(true)}>{`${seedCount} starter template${seedCount !== 1 ? 's are' : ' is'} ready`}</Note> : null,
  ].filter(Boolean);

  return (
    <Page
      title="Email templates"
      back={back}
      beside={showEditor ? <span className="es-nm">{draft.name || 'New template'}</span> : null}
      right={<Button kind="l" small onClick={startNew}>New template</Button>}
      note={notes.length ? notes : null}
      tabs={showEditor || waiting ? TABS : TABS.slice(0, 1)}
      tab={at}
      onTab={openTab}
      side={(
        <Side>
          {showEditor ? (
            <PreviewStage
              draft={draft}
              store={store}
              deviceView={deviceView}
              onDeviceViewChange={setDeviceView}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              highlight={highlight}
            />
          ) : waiting ? null : <p className="es-pk">The template you pick shows here</p>}
        </Side>
      )}
    >
      <InlineStyle css={CSS} />
      {waiting ? <Loading label={seeding ? 'Setting up starter templates' : 'Loading your templates'} /> : body()}
      {foot}
    </Page>
  );
}

const CSS = `
.es-nm{flex:0 1 auto;min-width:0;font-size:15px;color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.es-pk{margin:auto;color:rgba(255,255,255,.72)}
.es-ok{color:#15703A;font-weight:500}.lo-se>.es-ok,.lo-se>.lo-er,.lo-se>.lo-q{margin-top:14px}.lo-foot>.es-ok,.lo-foot>.es-no{margin:0 8px 0 auto}.es-no{color:#B42318;text-align:right}
.es-tl{padding:16px 0 12px}.es-tl>.lo-seg{margin:0 12px 12px}.es-tl .lo-rw{display:grid;grid-template-columns:32px minmax(0,1fr) 92px 34px;padding-right:8px}.es-su{display:none;min-width:0;color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.es-tl .lo-xx{position:relative;z-index:1}.es-st1{grid-column:3/5;justify-self:end;margin-right:8px}
.es-de{display:flex;align-items:center;gap:8px;min-height:50px;padding:0 9px 0 16px}.es-de b{flex:1;font-weight:550;color:#0B0B12}
.es-ws{display:grid;gap:18px}.es-ws>.lo-seg{justify-self:start}.es-go{display:flex;align-items:center;gap:8px}.es-go>.lo-i{flex:1;min-width:0}.es-cf{padding-top:4px}.es-cf b{flex:1;font-weight:550}
.es-wo{grid-template-columns:repeat(2,minmax(0,1fr))}.es-wo [data-field=body]{grid-column:1/-1}.es-wo textarea{min-height:120px;max-height:320px;field-sizing:content}.es-lb{display:flex;justify-content:space-between}.es-lb i{font-style:normal;font-weight:400;color:#6B6560;font-variant-numeric:tabular-nums}
.es-ph{display:grid;gap:14px}.es-dr{display:grid;justify-items:center;align-content:center;gap:4px;min-height:240px;padding:24px;border-radius:14px;border:1.5px dashed #C9C6C1!important;text-align:center!important;transition:border-color .16s}.es-dr:hover,.es-dr.on{border-color:var(--ac)!important}.es-dr .lo-ic{width:30px;height:30px;margin-bottom:8px;color:#6B6560}.es-dr b{font-weight:600;color:#0B0B12}.es-dr small{font-size:13px;line-height:18px;color:#6B6560}
.es-im{position:relative;border-radius:14px;overflow:hidden;background:repeating-conic-gradient(#EFEDE9 0 25%,#fff 0 50%) 0 0/16px 16px}.es-im img{display:block;width:100%;height:320px;object-fit:contain}.es-im span{position:absolute;inset:0;display:grid;place-items:center;background:rgba(255,255,255,.8);font-weight:600;color:#0B0B12}.es-pa{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.es-pa .lo-co{margin-left:8px}
.es-ps{display:flex;flex-wrap:wrap;gap:8px}.es-ps i{width:10px;height:10px;border-radius:50%}
.es-ly{--card:#fff;display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:10px}.es-ly .lo-rd{flex-direction:column;align-items:stretch;gap:10px;padding:12px}.es-ly svg{width:72px;height:54px;margin:0 auto;color:#A8A29E}.es-ly .lo-rd:has(input:checked) svg{color:#44403C}.es-ln{display:flex;align-items:center;gap:8px;font-size:13.5px;white-space:nowrap}.es-ln input{margin:0!important}
.es-sws{display:grid;gap:14px}.es-sws>div{display:flex;flex-wrap:wrap;gap:8px}.es-au{display:inline-flex;align-items:center;gap:10px;justify-self:start;font-weight:500;color:#0B0B12}.es-au::before{content:"";width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 1.5px #B9B5AF}.es-au.on::before{box-shadow:inset 0 0 0 5.5px var(--ac)}.es-au i{width:18px;height:18px;border-radius:6px;box-shadow:inset 0 0 0 1px rgba(28,25,23,.14)}
.es-sw{position:relative;display:grid;place-items:center;flex:none;width:30px;height:30px;border-radius:9px;background:var(--sw);box-shadow:inset 0 0 0 1px rgba(28,25,23,.14);cursor:pointer}.es-sw.on::after{content:"";width:13px;height:7px;margin-top:-4px;border:solid #fff;border-width:0 0 2px 2px;transform:rotate(-45deg)}.es-sw.on.is-li::after{border-color:#0B0B12}
.es-cu{background:var(--sw,conic-gradient(#ef4444,#f59e0b,#84cc16,#06b6d4,#3b82f6,#d946ef,#ef4444))}.es-cu input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}.es-cu:focus-within{outline:2px solid var(--ac);outline-offset:2px}
.es-fo{position:relative}.es-fo>button{background:#fff var(--dn) right 14px center/14px no-repeat;border:1px solid #D6D3CE!important;padding:0 36px 0 14px!important}.es-fo [role=listbox]{position:absolute;z-index:20;top:100%;left:0;right:0;max-height:300px;margin-top:6px;padding:6px;overflow-y:auto;border-radius:14px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.1),0 24px 40px -16px rgba(28,25,23,.3)}.es-fo [role=option]{display:flex;align-items:center;justify-content:space-between;min-height:36px;padding:0 10px;border-radius:9px;font-size:15px;font-weight:400;cursor:pointer}.es-fo [role=option]:hover,.es-fo [role=option]:focus-visible{background:#F4F3F0;outline:0}.es-fo [aria-selected=true]::after{content:"";width:8px;height:8px;border-radius:50%;background:var(--ac)}
.es-op{display:grid;gap:14px}.es-ws .fmk-offer{grid-template-columns:repeat(2,minmax(0,1fr));align-items:end;gap:12px 16px}
@media (min-width:1620px){.es-tl .lo-rw{grid-template-columns:32px minmax(0,1fr) minmax(0,1.6fr) 104px 34px}.es-su{display:block}.es-st1{grid-column:4/6}.es-nm{font-size:16px}.es-ly{grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}.es-ly svg{width:88px;height:66px}.es-im img{height:420px}.es-wo textarea{min-height:170px}}
@media (max-width:759px){.es-nm{display:none}.es-ws .fmk-card small{display:none}.es-wo{grid-template-columns:minmax(0,1fr)}.es-tl .lo-rw{grid-template-columns:32px minmax(0,1fr) auto 34px;padding-right:0}.es-tl>.lo-seg{margin:4px 8px 8px}.es-tl .lo-seg button{padding:0 10px;font-size:13px}.es-ly{grid-template-columns:repeat(2,minmax(0,1fr))}.es-sw{width:34px;height:34px}.es-cf{flex-wrap:wrap}.es-cf b{flex:1 1 100%}.es-im img{height:240px}.lo-foot p{min-width:0}}
`;
