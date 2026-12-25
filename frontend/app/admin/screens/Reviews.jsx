'use client';

import InlineStyle from '../../components/InlineStyle';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { seenLabel } from '../components/CodButtonSetup';
import ThemeBlockSetup from '../components/ThemeBlockSetup';
import { addProductBlockUrl } from '../../../lib/themeEditor';
import ReviewsManage from './ReviewsManage';

// ── Options shown on this screen (the backend validates the same limits) ─────────────────
export const WHO_OPTIONS = [
  { value: 'verified', title: 'Verified buyers only', info: 'Only customers who bought this product can write a review.' },
  { value: 'logged_in', title: 'Logged-in users', info: 'Any customer who is signed in to their store account can write a review.' },
  { value: 'anyone', title: 'Anyone', info: 'Every visitor can write a review, no account or purchase needed.' },
];
const PER_PAGE_OPTIONS = [5, 10, 15, 20, 25, 50];
const MAX_PHOTO_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const FILE_SIZE_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const FILE_TYPES = [
  { value: 'jpeg', label: 'JPEG', hint: '.jpg, .jpeg' },
  { value: 'png', label: 'PNG', hint: '.png' },
  { value: 'gif', label: 'GIF', hint: '.gif' },
  { value: 'webp', label: 'WEBP', hint: '.webp' },
];

const DEFAULTS = {
  enabled: true,
  whoCanReview: 'verified',
  verifiedBadge: true,
  starRating: true,
  starRequired: true,
  reviewsPerPage: 10,
  photos: { enabled: true, maxPhotos: 3, maxFileSizeMb: 5, allowedTypes: ['jpeg', 'png', 'webp'] },
  helpfulVotes: true,
  requireApproval: true,
};

export function normalize(raw) {
  const s = raw || {};
  const p = s.photos || {};
  return {
    enabled: typeof s.enabled === 'boolean' ? s.enabled : DEFAULTS.enabled,
    whoCanReview: s.whoCanReview || DEFAULTS.whoCanReview,
    verifiedBadge: typeof s.verifiedBadge === 'boolean' ? s.verifiedBadge : DEFAULTS.verifiedBadge,
    starRating: typeof s.starRating === 'boolean' ? s.starRating : DEFAULTS.starRating,
    starRequired: typeof s.starRequired === 'boolean' ? s.starRequired : DEFAULTS.starRequired,
    reviewsPerPage: Number.isInteger(s.reviewsPerPage) ? s.reviewsPerPage : DEFAULTS.reviewsPerPage,
    photos: {
      enabled: typeof p.enabled === 'boolean' ? p.enabled : DEFAULTS.photos.enabled,
      maxPhotos: Number.isInteger(p.maxPhotos) ? p.maxPhotos : DEFAULTS.photos.maxPhotos,
      maxFileSizeMb: Number.isInteger(p.maxFileSizeMb) ? p.maxFileSizeMb : DEFAULTS.photos.maxFileSizeMb,
      allowedTypes: Array.isArray(p.allowedTypes) ? [...p.allowedTypes] : [...DEFAULTS.photos.allowedTypes],
    },
    helpfulVotes: typeof s.helpfulVotes === 'boolean' ? s.helpfulVotes : DEFAULTS.helpfulVotes,
    requireApproval: typeof s.requireApproval === 'boolean' ? s.requireApproval : DEFAULTS.requireApproval,
  };
}

/** Plain one-line summaries for the closed sections. */
export function summaries(s) {
  const who = WHO_OPTIONS.find((o) => o.value === s.whoCanReview);
  const stars = s.starRating ? (s.starRequired ? 'Stars on, required' : 'Stars on, optional') : 'Stars off';
  const types = FILE_TYPES.filter((t) => s.photos.allowedTypes.includes(t.value)).map((t) => t.label).join(', ') || 'no file types';
  return {
    who: who ? who.title : '',
    display: `${stars} · ${s.reviewsPerPage} per page · Verified badge ${s.verifiedBadge ? 'on' : 'off'}`,
    photos: s.photos.enabled ? `Up to ${s.photos.maxPhotos} photo${s.photos.maxPhotos === 1 ? '' : 's'} · ${s.photos.maxFileSizeMb} MB · ${types}` : 'Off',
    approval: `${s.requireApproval ? 'You approve new reviews first' : 'New reviews show right away'} · Helpful votes ${s.helpfulVotes ? 'on' : 'off'}`,
    live: 'Product page, below the product details',
  };
}

// ── Small building blocks ───────────────────────────────────────────────────────────────

function Switch({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{ ...ui.toggle, background: checked ? '#29845A' : '#B5B5B5', opacity: disabled ? 0.45 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}
    >
      <span style={{ ...ui.knob, transform: checked ? 'translateX(14px)' : 'translateX(0)' }} />
    </button>
  );
}

function Row({ title, info, control, dimmed, htmlFor }) {
  return (
    <div className="rv-row" style={{ opacity: dimmed ? 0.6 : 1 }}>
      <span className="rv-rowcopy">
        {htmlFor ? <label htmlFor={htmlFor} className="rv-rowname">{title}</label> : <span className="rv-rowname">{title}</span>}
        <span className="rv-help">{info}</span>
      </span>
      <span style={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}>{control}</span>
    </div>
  );
}

function Select({ id, value, onChange, options, suffix, disabled, label }) {
  return (
    <select id={id} aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} style={{ ...ui.select, opacity: disabled ? 0.55 : 1 }}>
      {options.map((o) => <option key={o} value={o}>{o}{suffix || ''}</option>)}
    </select>
  );
}

function Stars({ count = 5, size = 16 }) {
  return (
    <span aria-label={`${count} out of 5 stars`} style={{ color: '#F59E0B', fontSize: size, letterSpacing: 1 }}>
      {'★'.repeat(count)}{'☆'.repeat(5 - count)}
    </span>
  );
}

// ── "What shoppers see" ────────────────────────────────────────────────────────────────
function Preview({ s }) {
  const photoCount = s.photos.enabled ? Math.min(s.photos.maxPhotos, 3) : 0;
  const who = WHO_OPTIONS.find((o) => o.value === s.whoCanReview);
  return (
    <aside className="rv-preview" aria-label="Preview">
      <div className="rv-previewtitle">What shoppers see</div>
      <div className="rv-device">
        {s.starRating ? (
          <div style={ui.previewSummary}>
            <span style={{ fontSize: 26, fontWeight: 750, color: '#303030' }}>4.8</span>
            <Stars count={5} size={18} />
            <span style={{ fontSize: 12, color: '#616161' }}>128 reviews</span>
          </div>
        ) : (
          <div style={{ ...ui.previewSummary, fontSize: 13, color: '#303030', fontWeight: 600 }}>128 reviews</div>
        )}
        <div style={ui.sampleReview}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={ui.avatar}>P</span>
            <div>
              <div style={{ fontSize: 13, fontWeight: 650, color: '#303030' }}>Priya S.</div>
              {s.verifiedBadge ? <span style={ui.verified}>✓ Verified owner</span> : null}
            </div>
            {s.starRating ? <div style={{ marginLeft: 'auto' }}><Stars count={5} size={14} /></div> : null}
          </div>
          <div style={{ fontSize: 13, fontWeight: 650, color: '#303030', marginTop: 8 }}>Beautiful fabric and fit</div>
          <p style={{ fontSize: 12.5, color: '#4A4A4A', margin: '4px 0 8px', lineHeight: 1.5 }}>Arrived on time and looks exactly like the photos. Will order again.</p>
          {photoCount > 0 ? (
            <div style={{ display: 'flex', gap: 6, marginBottom: 8 }} aria-label={`${photoCount} photos`}>
              {Array.from({ length: photoCount }).map((_, i) => <span key={i} style={ui.thumb} aria-hidden="true">▣</span>)}
            </div>
          ) : null}
          {s.helpfulVotes ? <button type="button" style={ui.helpfulBtn} tabIndex={-1} aria-label="Helpful (sample)">👍 Helpful (12)</button> : null}
        </div>
        <div style={ui.previewNotes}>
          <div>{who ? who.info : ''}</div>
          <div>{s.starRating ? (s.starRequired ? 'A star rating is required.' : 'A star rating is optional.') : 'Star ratings are off.'}</div>
          <div>Shows {s.reviewsPerPage} reviews per page.</div>
          <div>{s.requireApproval ? 'New reviews wait for your approval.' : 'New reviews appear right away.'}</div>
        </div>
      </div>
    </aside>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────────────

/**
 * "Product reviews" in the simple design: header with the waiting count, unsaved bar, 3-step checklist,
 * the reviews to check, settings in sections (one open at a time) and a live preview.
 */
export default function Reviews({ shop }) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveField, setSaveField] = useState('');
  const [justSaved, setJustSaved] = useState(false);
  const [section, setSection] = useState('');
  const [counts, setCounts] = useState(null);
  const [seenAt, setSeenAt] = useState(null); // phase 158: the block was seen on the store
  const [wide, setWide] = useState(true);

  useEffect(() => {
    const check = () => setWide(window.innerWidth >= 1100);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    if (!shop) return undefined;
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    apiGet(`/api/reviews/${encodeURIComponent(shop)}/settings`)
      .then((data) => {
        if (cancelled) return;
        const s = normalize(data && data.settings);
        setSaved(s);
        setDraft(s);
        setSeenAt((data && data.seenAt) || null);
      })
      .catch((err) => { if (!cancelled) setLoadError(err.message || 'Could not load your review settings.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [shop]);

  const onCounts = useCallback((c) => setCounts(c), []);
  const dirty = useMemo(() => !!draft && !!saved && JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);

  function patch(changes) {
    setJustSaved(false);
    setSaveError('');
    setSaveField('');
    setDraft((d) => {
      const next = { ...d, ...changes };
      if (next.starRating === false) next.starRequired = false;
      return next;
    });
  }
  function patchPhotos(changes) {
    setJustSaved(false);
    setSaveError('');
    setSaveField('');
    setDraft((d) => ({ ...d, photos: { ...d.photos, ...changes } }));
  }
  function toggleType(type) {
    const has = draft.photos.allowedTypes.includes(type);
    patchPhotos({ allowedTypes: has ? draft.photos.allowedTypes.filter((t) => t !== type) : [...draft.photos.allowedTypes, type] });
  }
  async function save() {
    setSaving(true);
    setSaveError('');
    setSaveField('');
    try {
      const data = await apiSend(`/api/reviews/${encodeURIComponent(shop)}/settings`, 'PUT', { settings: draft });
      const s = normalize(data && data.settings);
      setSaved(s);
      setDraft(s);
      setJustSaved(true);
    } catch (err) {
      setSaveError(err.message || 'Could not save. Please try again.');
      setSaveField(err.field || '');
      if (err.field === 'photos.allowedTypes') setSection('photos');
    } finally {
      setSaving(false);
    }
  }
  function discard() {
    setDraft(saved);
    setSaveError('');
    setSaveField('');
  }

  if (loading) {
    return (
      <div style={ui.page}>
        <h1 className="rv-h1" style={ui.h1}>Product reviews</h1>
        <p style={ui.muted} role="status" aria-label="Loading review settings">Loading your review settings…</p>
      </div>
    );
  }
  if (loadError || !draft) {
    return (
      <div style={ui.page}>
        <h1 style={ui.h1}>Product reviews</h1>
        <p style={ui.errorBox} role="alert">{loadError || 'Could not load your review settings.'}</p>
      </div>
    );
  }

  const photosOff = !draft.photos.enabled;
  const typesError = saveField === 'photos.allowedTypes';
  const sum = summaries(draft);
  const waiting = counts ? counts.pending : 0;
  const any = counts ? counts.all > 0 : false;
  const themeHref = addProductBlockUrl(shop, 'product-reviews');

  const sections = [
    { id: 'who', icon: 'people', title: 'Who can review', summary: sum.who },
    { id: 'display', icon: 'star', title: 'Stars and display', summary: sum.display },
    { id: 'photos', icon: 'photo', title: 'Photos', summary: sum.photos },
    { id: 'approval', icon: 'check', title: 'Approval and helpful votes', summary: sum.approval },
    { id: 'live', icon: 'pin', title: 'Where it shows', summary: sum.live },
  ];

  const body = {
    who: (
      <div role="radiogroup" aria-label="Who can leave reviews" className="rv-box">
        {WHO_OPTIONS.map((o) => {
          const id = `who-${o.value}`;
          return (
            <Row
              key={o.value}
              htmlFor={id}
              title={o.title}
              info={o.info}
              control={<input id={id} type="radio" name="whoCanReview" value={o.value} checked={draft.whoCanReview === o.value} onChange={() => patch({ whoCanReview: o.value })} style={ui.radio} />}
            />
          );
        })}
      </div>
    ),
    display: (
      <div className="rv-box" role="group" aria-label="Stars and display">
        <Row title="Show “Verified owner” badge" info="Adds a green badge next to reviews written by customers who bought the product." control={<Switch checked={draft.verifiedBadge} onChange={(v) => patch({ verifiedBadge: v })} label="Show verified owner badge" />} />
        <Row title="Enable star rating" info="Lets customers give 1 to 5 stars and shows the average on your product page." control={<Switch checked={draft.starRating} onChange={(v) => patch({ starRating: v })} label="Enable star rating" />} />
        <Row
          title="Star rating required"
          info={draft.starRating ? 'Customers must pick a star rating before they can submit.' : 'Turn on star rating first.'}
          dimmed={!draft.starRating}
          control={<Switch checked={draft.starRating && draft.starRequired} disabled={!draft.starRating} onChange={(v) => patch({ starRequired: v })} label="Star rating required" />}
        />
        <Row
          htmlFor="reviews-per-page"
          title="Reviews per page"
          info="How many reviews show before the “Load more” button."
          control={<Select id="reviews-per-page" label="Reviews per page" value={draft.reviewsPerPage} options={PER_PAGE_OPTIONS.includes(draft.reviewsPerPage) ? PER_PAGE_OPTIONS : [...PER_PAGE_OPTIONS, draft.reviewsPerPage].sort((a, b) => a - b)} onChange={(v) => patch({ reviewsPerPage: v })} />}
        />
      </div>
    ),
    photos: (
      <div className="rv-box" role="group" aria-label="Photos">
        <Row title="Allow photos in reviews" info="Customers can attach photos when they write a review." control={<Switch checked={draft.photos.enabled} onChange={(v) => patchPhotos({ enabled: v })} label="Allow photos in reviews" />} />
        <div style={{ opacity: photosOff ? 0.55 : 1 }} aria-disabled={photosOff}>
          <Row htmlFor="max-photos" title="Max photos per review" info="The most photos one customer can add to a single review." control={<Select id="max-photos" label="Max photos per review" value={draft.photos.maxPhotos} options={MAX_PHOTO_OPTIONS} disabled={photosOff} onChange={(v) => patchPhotos({ maxPhotos: v })} />} />
          <Row htmlFor="max-file-size" title="Max file size" info="Photos larger than this are not accepted." control={<Select id="max-file-size" label="Max file size" value={draft.photos.maxFileSizeMb} options={FILE_SIZE_OPTIONS} suffix=" MB" disabled={photosOff} onChange={(v) => patchPhotos({ maxFileSizeMb: v })} />} />
          <div className="rv-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <span className="rv-rowcopy" style={{ flex: '1 1 180px' }}>
              <span className="rv-rowname" id="file-types-label">Allowed file types</span>
              <span className="rv-help">Only these picture formats can be uploaded.</span>
              {typesError ? <span style={ui.fieldError} role="alert">Choose at least one file type.</span> : null}
            </span>
            <span className="rv-types" role="group" aria-labelledby="file-types-label">
              {FILE_TYPES.map((t) => {
                const on = draft.photos.allowedTypes.includes(t.value);
                return (
                  <label key={t.value} className={`rv-type${on ? ' is-on' : ''}`} style={{ cursor: photosOff ? 'not-allowed' : 'pointer' }}>
                    <input type="checkbox" checked={on} disabled={photosOff} onChange={() => toggleType(t.value)} aria-label={`${t.label} files`} style={{ accentColor: '#303030' }} />
                    <span style={{ fontWeight: 650 }}>{t.label}</span>
                    <span style={{ color: '#616161', fontSize: 11 }}>{t.hint}</span>
                  </label>
                );
              })}
            </span>
          </div>
        </div>
      </div>
    ),
    approval: (
      <div className="rv-box" role="group" aria-label="Approval and helpful votes">
        <Row title="Approve reviews first" info="New reviews wait in the list above until you approve them. Turn off to publish them straight away." control={<Switch checked={draft.requireApproval} onChange={(v) => patch({ requireApproval: v })} label="Approve reviews first" />} />
        <Row title="Helpful vote" info="Shows a “Helpful” button so shoppers can vote for the reviews that helped them." control={<Switch checked={draft.helpfulVotes} onChange={(v) => patch({ helpfulVotes: v })} label="Helpful vote" />} />
      </div>
    ),
    live: (
      <ThemeBlockSetup shop={shop} handle="product-reviews" blockName="Product reviews" place="below the product details" whenLive="These settings apply to every product that has the block." />
    ),
  };

  return (
    <div style={ui.page}>
      <InlineStyle css={CSS} />
      <div className="rv-layout">
        <div className="rv-main">
          {dirty && (
            <div className="rv-unsaved" role="region" aria-label="Unsaved changes">
              <span className="rv-unsavedtext">Unsaved changes</span>
              {saveError && !typesError ? <span className="rv-unsavederr" role="alert">{saveError}</span> : null}
              <span style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="rv-discard" onClick={discard} disabled={saving}>Discard</button>
                <button type="button" onClick={save} disabled={saving} style={ui.saveLight}>{saving ? 'Saving…' : 'Save'}</button>
              </span>
            </div>
          )}

          <header className="rv-head">
            <div className="rv-titlerow">
              <h1 style={ui.h1}>Product reviews</h1>
              {counts && (
                <span className={`rv-badge${waiting ? ' is-wait' : any ? ' is-ok' : ''}`}>{waiting ? `${waiting} waiting` : any ? 'All checked' : 'No reviews yet'}</span>
              )}
              {!dirty && justSaved && <span style={ui.ok} role="status">✓ Saved</span>}
              <span className="rv-onoff"><span>Show on store</span><Switch checked={draft.enabled} onChange={(v) => patch({ enabled: v })} label="Turn on Product reviews" /></span>
            </div>
            <p className="rv-help" style={{ marginTop: 2 }}>Customers write reviews on your product pages. Approve, hide or delete them here, and choose what a review can include.</p>
            {!draft.enabled && <p className="rv-offnote">Reviews are off. Shoppers can’t see or write them. The ones you have are kept.</p>}
          </header>

          <section style={ui.card} aria-label="Setup checklist">
            <h2 className="rv-cardtitle">Set up in 3 steps</h2>
            <ol className="rv-checks">
              <li className={seenAt ? 'is-done' : ''}>
                <span className="rv-mark" aria-hidden="true">{seenAt ? '✓' : 1}</span>
                <span className="rv-checklabel">Add reviews to your product page{seenAt ? <span className="rv-sr"> (done)</span> : null}<span className="rv-help">{seenAt ? `On your store · seen ${seenLabel(seenAt)}.` : 'Do this once in your theme editor, then click Save there. The tick comes when the page is next opened.'}</span></span>
                {themeHref && !seenAt && <a href={themeHref} target="_blank" rel="noreferrer" className="rv-checkbtn">Add to product page ↗</a>}
              </li>
              <li className="is-done">
                <span className="rv-mark" aria-hidden="true">✓</span>
                <span className="rv-checklabel">Choose who can review<span className="rv-sr"> (done)</span><span className="rv-help">{sum.who}. Change it in “Who can review”.</span></span>
              </li>
              <li className={any ? 'is-done' : ''}>
                <span className="rv-mark" aria-hidden="true">{any ? '✓' : '3'}</span>
                <span className="rv-checklabel">Get your first review{any ? <span className="rv-sr"> (done)</span> : null}<span className="rv-help">{any ? `${counts.all} review${counts.all === 1 ? '' : 's'} so far.` : 'Ask a happy customer to review what they bought.'}</span></span>
              </li>
            </ol>
          </section>

          <section style={ui.card} aria-label="Reviews" data-tour="reviews">
            <h2 className="rv-cardtitle" style={{ marginBottom: 12 }}>Reviews</h2>
            <ReviewsManage shop={shop} onCounts={onCounts} onOpenSettings={() => setSection('who')} />
          </section>

          <section style={{ ...ui.card, padding: 0 }} aria-label="Settings">
            {sections.map((sct) => {
              const open = section === sct.id;
              return (
                <div key={sct.id} className={`rv-section${open ? ' is-open' : ''}`}>
                  <button type="button" className="rv-sectionhead" aria-expanded={open} aria-label={sct.title} onClick={() => setSection(open ? '' : sct.id)}>
                    <span className="rv-sectionicon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{ICONS[sct.icon]}</svg>
                    </span>
                    <span className="rv-sectioncopy">
                      <span className="rv-sectiontitle">{sct.title}</span>
                      <span className="rv-sectionsummary">{sct.summary}</span>
                    </span>
                    <span className="rv-sectionaction">{open ? 'Close' : 'Edit'}</span>
                  </button>
                  {open && <div className="rv-sectionbody">{body[sct.id]}</div>}
                </div>
              );
            })}
          </section>
        </div>

        {wide
          ? <div className="rv-side"><div className="rv-sticky"><Preview s={draft} /></div></div>
          : <Preview s={draft} />}
      </div>
    </div>
  );
}

const ICONS = {
  people: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a5.5 5.5 0 0 1 3.5 6" /></>,
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />,
  photo: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m21 16-5-5-8 8" /></>,
  check: <path d="M20 6 9 17l-5-5" />,
  pin: <><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>,
};

const CSS = `
.rv-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,360px);gap:20px;align-items:start}
.rv-main{display:flex;flex-direction:column;gap:16px;min-width:0;padding-bottom:40px}
.rv-side{align-self:stretch;min-width:0}
.rv-sticky{position:sticky;top:16px}
.rv-head{padding:4px 2px 0}
.rv-titlerow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rv-help{display:block;font-size:13px;line-height:20px;color:#616161;margin:0;font-weight:450}
.rv-onoff{margin-left:auto;display:inline-flex;align-items:center;gap:10px;font-size:13px;color:#303030}
.rv-offnote{margin:10px 0 0;padding:10px 12px;border-radius:8px;background:#FFF1E3;font-size:13px;line-height:20px;color:#5E4200}
.rv-badge{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:8px;font-size:12px;font-weight:550;background:#E3E3E3;color:#303030}
.rv-badge.is-wait{background:#FFD6A4;color:#5E4200}
.rv-badge.is-ok{background:#CDFEE1;color:#0C5132}
.rv-cardtitle{font-size:14px;line-height:20px;font-weight:650;margin:0;color:#303030}
.rv-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.rv-unsaved{position:sticky;top:8px;z-index:5;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 12px 10px 16px;border-radius:12px;background:#1A1A1A;color:#fff;box-shadow:0 4px 12px rgba(0,0,0,.18)}
.rv-unsavedtext{font-size:13px;font-weight:600;flex:1}
.rv-unsavederr{font-size:13px;color:#FEC1B5;flex-basis:100%;order:3}
.rv-discard{height:32px;padding:0 12px;border-radius:8px;border:1px solid #4A4A4A;background:transparent;color:#fff;font-size:13px;font-weight:550;cursor:pointer;font-family:inherit}
.rv-checks{list-style:none;margin:12px 0 0;padding:0}
.rv-checks li{display:flex;align-items:center;gap:12px;padding:8px 0;border-top:1px solid #F1F1F1}
.rv-checks li:first-child{border-top:0}
.rv-mark{width:24px;height:24px;border-radius:50%;border:1.5px solid #B5B5B5;color:#616161;font-size:12px;font-weight:650;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.rv-checks li.is-done .rv-mark{border-color:#0C5132;background:#CDFEE1;color:#0C5132}
.rv-checks li.is-done .rv-checklabel{color:#616161}
.rv-checklabel{flex:1;min-width:0;font-size:13px;line-height:20px;font-weight:550;color:#303030}
.rv-checkbtn{height:30px;display:inline-flex;align-items:center;padding:0 12px;border-radius:8px;background:#303030;color:#fff;font-size:13px;font-weight:550;text-decoration:none;white-space:nowrap}
.rv-section{border-top:1px solid #EBEBEB}
.rv-section:first-child{border-top:0}
.rv-sectionhead{display:flex;align-items:center;gap:12px;width:100%;padding:14px 16px;border:0;background:transparent;text-align:left;cursor:pointer;font-family:inherit;border-radius:12px}
.rv-sectionhead:hover{background:#FAFAFA}
.rv-sectionhead:focus-visible,.rv-checkbtn:focus-visible{outline:2px solid #005BD3;outline-offset:-2px}
.rv-sectionicon{width:32px;height:32px;border-radius:8px;background:#F1F1F1;color:#4A4A4A;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.rv-section.is-open .rv-sectionicon{background:#303030;color:#fff}
.rv-sectioncopy{display:flex;flex-direction:column;flex:1;min-width:0}
.rv-sectiontitle{font-size:14px;line-height:20px;font-weight:650;color:#303030}
.rv-sectionsummary{font-size:13px;line-height:20px;color:#616161;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rv-sectionaction{font-size:13px;font-weight:550;color:#303030;flex-shrink:0;height:30px;display:inline-flex;align-items:center;padding:0 12px;border-radius:8px;box-shadow:0 1px 0 #E3E3E3,inset 0 -1px 0 #B5B5B5,0 0 0 1px #E3E3E3;background:#fff}
.rv-section.is-open .rv-sectionaction{box-shadow:none;background:transparent;color:#616161}
.rv-sectionbody{padding:0 16px 16px 60px}
.rv-box{border:1px solid #EBEBEB;border-radius:10px;overflow:hidden}
.rv-row{display:flex;align-items:center;gap:12px;padding:12px 14px;border-top:1px solid #EBEBEB;background:#fff}
.rv-box > .rv-row:first-child,.rv-box > div:first-child .rv-row:first-child{border-top:0}
.rv-rowcopy{display:flex;flex-direction:column;flex:1;min-width:0}
.rv-rowname{font-size:13px;line-height:20px;font-weight:550;color:#303030}
.rv-types{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;flex:0 1 300px;min-width:0}
.rv-type{display:inline-flex;align-items:center;gap:6px;border:1px solid #D4D4D4;border-radius:8px;padding:6px 10px;font-size:12.5px;color:#303030;background:#fff}
.rv-type.is-on{border-color:#303030;background:#F7F7F7}
.rv-preview{background:#fff;border-radius:12px;padding:16px;box-shadow:0 1px 0 0 rgba(26,26,26,.07),inset 0 -1px 0 0 rgba(0,0,0,.08),inset 1px 0 0 0 rgba(0,0,0,.04),inset -1px 0 0 0 rgba(0,0,0,.04)}
.rv-previewtitle{font-size:14px;font-weight:650;color:#303030;margin-bottom:12px}
.rv-device{border:1px solid #E3E3E3;border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:14px}
@media (max-width:1100px){.rv-layout{grid-template-columns:minmax(0,1fr)}}
@media (max-width:640px){.rv-sectionbody{padding:0 12px 14px}.rv-sectionhead{padding:12px}.rv-checks li{flex-wrap:wrap}.rv-checklabel{flex-basis:calc(100% - 40px)}.rv-checks .rv-checkbtn{margin-left:36px}.rv-types{grid-template-columns:minmax(0,1fr)}}
`;

const ui = {
  page: { fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'San Francisco', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif", WebkitFontSmoothing: 'antialiased', color: '#303030', maxWidth: 1280, margin: '0 auto', padding: '16px 16px 0' },
  h1: { fontSize: 20, lineHeight: '28px', fontWeight: 650, margin: 0, color: '#303030', letterSpacing: '-0.01em' },
  card: { background: '#fff', borderRadius: 12, padding: 16, boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)' },
  muted: { fontSize: 13, color: '#616161', margin: '12px 0' },
  ok: { fontSize: 13, color: '#0C5132' },
  errorBox: { background: '#FEE9E8', color: '#8E1F0B', borderRadius: 8, padding: '10px 14px', fontSize: 13, margin: '12px 0' },
  fieldError: { color: '#8E1F0B', fontSize: 12, marginTop: 4, fontWeight: 600 },
  saveLight: { background: '#fff', color: '#1A1A1A', border: 'none', borderRadius: 8, height: 32, padding: '0 16px', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' },
  toggle: { position: 'relative', display: 'inline-flex', alignItems: 'center', width: 32, height: 18, borderRadius: 9, border: 'none', padding: 0, flexShrink: 0 },
  knob: { position: 'absolute', left: 2, width: 14, height: 14, background: '#fff', borderRadius: '50%', transition: 'transform 0.15s', boxShadow: '0 1px 2px rgba(0,0,0,.2)' },
  radio: { width: 18, height: 18, accentColor: '#303030', cursor: 'pointer' },
  select: { height: 32, minWidth: 90, padding: '0 8px', border: '1px solid #D4D4D4', borderRadius: 8, fontSize: 13, color: '#303030', background: '#fff', fontFamily: 'inherit' },
  previewSummary: { display: 'flex', alignItems: 'center', gap: 8 },
  sampleReview: { border: '1px solid #EBEBEB', borderRadius: 10, padding: 12 },
  avatar: { width: 28, height: 28, borderRadius: 999, background: '#F1F1F1', color: '#303030', fontWeight: 700, fontSize: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' },
  verified: { display: 'inline-block', fontSize: 11, fontWeight: 600, color: '#0C5132', background: '#CDFEE1', borderRadius: 8, padding: '1px 8px', marginTop: 2 },
  thumb: { width: 44, height: 44, borderRadius: 8, background: '#F1F1F1', color: '#8A8A8A', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 },
  helpfulBtn: { border: '1px solid #D4D4D4', background: '#fff', borderRadius: 999, padding: '4px 12px', fontSize: 12, fontWeight: 600, color: '#303030' },
  previewNotes: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: '#616161', borderTop: '1px solid #F1F1F1', paddingTop: 12, lineHeight: 1.45 },
};
