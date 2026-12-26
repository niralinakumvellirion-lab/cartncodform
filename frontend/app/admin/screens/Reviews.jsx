'use client';

import InlineStyle from '../../components/InlineStyle';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiGet, apiSend } from '../../../lib/api';
import { useStoreProduct } from '../../../lib/storeProduct';
import { seenLabel } from '../components/CodButtonSetup';
import { addProductBlockUrl } from '../../../lib/themeEditor';
import { Field, Loading, Note, Option, Page, Section, Side, Switch } from '../look';
import { AddToPage, Line, OnPage, OnStore, SaveFoot, States, WidgetStyle, useStoreFace } from './widgetParts';
import ReviewsManage from './ReviewsManage';
import { SAMPLE_PRODUCT } from './StickyCartPreview';

// ── Options shown on this screen (the backend validates the same limits) ─────────────────
export const WHO_OPTIONS = [
  { value: 'verified', title: 'Verified buyers only', info: 'They bought this product' },
  { value: 'logged_in', title: 'Logged-in users', info: 'They are signed in to their account in your store' },
  { value: 'anyone', title: 'Anyone', info: 'No account or purchase needed' },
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

const Star = ({ on }) => <svg viewBox="0 0 24 24" aria-hidden="true" className={on ? 'is-on' : ''}><path d="M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96z" /></svg>;
export const Stars = ({ count = 5 }) => <span className="rv-st" role="img" aria-label={`${count} out of 5 stars`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} on={n <= count} />)}</span>;

const nf = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

// ── What shoppers see: the reviews on the product page, or the form. Words as in ccf-reviews.js. ──
function Preview({ s, view, store, product }) {
  const photoCount = s.photos.enabled ? Math.min(s.photos.maxPhotos, 3) : 0;
  const item = (name, stars, title, text, photos, votes) => (
    <article>
      <div className="rv-by"><b>{name}</b>{s.verifiedBadge ? <span>Verified buyer</span> : null}{s.starRating ? <Stars count={stars} /> : null}</div>
      <h4>{title}</h4>
      <p>{text}</p>
      {photos > 0 ? <div className="rv-ph" role="img" aria-label={nf(photos, 'photo')}>{Array.from({ length: photos }).map((_, i) => (product ? <img key={i} src={`${product.image}${product.image.indexOf('?') === -1 ? '?' : '&'}width=160`} alt="" /> : <img key={i} src={SAMPLE_PRODUCT.image} alt="" />))}</div> : null}
      {s.helpfulVotes ? <div className="rv-hp">Was this helpful? <span>{votes}</span></div> : null}
    </article>
  );
  return (
    <section className="rv-pv" aria-label="Preview">
      <div className="lo-win rv-win">
        <p className="rv-sh">{store.name}</p>
        {view === 'list' ? (
          <>
            <h3>What customers are saying</h3>
            <div className="rv-sc">
              {s.starRating ? <><b>4.8</b><span><Stars count={5} />Based on 128 reviews</span></> : <span>128 reviews</span>}
              <span className="rv-bt">{s.whoCanReview === 'logged_in' ? 'Log in to write a review' : 'Write a review'}</span>
            </div>
            {item('Priya S.', 5, 'Beautiful fabric and fit', 'Arrived on time and looks exactly like the photos. Will order again.', photoCount, 12)}
            {item('Asha P.', 4, 'Lovely colour', 'Soft, light and true to size.', 0, 3)}
            <span className="rv-bt is-l">Load more reviews</span>
          </>
        ) : (
          <>
            <h3>Write a review</h3>
            {s.starRating ? <div className="rv-q"><b>How would you rate it?{s.starRequired ? null : <small>Optional</small>}</b><Stars count={4} /></div> : null}
            <div className="rv-q"><b>Your review</b><span className="rv-in">Quality, fit, colour, delivery…</span></div>
            {s.photos.enabled ? <div className="rv-q"><b>Add photos<small>Up to {s.photos.maxPhotos}, {s.photos.maxFileSizeMb} MB each</small></b><span className="rv-up">Add photo</span></div> : null}
            <div className="rv-q"><b>Your email</b><span className="rv-in">{s.whoCanReview === 'verified' ? 'The email from your order' : 'Never shown'}</span></div>
            <p className="rv-nt">{s.requireApproval ? 'The store checks every review before it is published.' : 'Your review is published right away.'}</p>
            <span className="rv-bt is-w">Submit review</span>
          </>
        )}
      </div>
    </section>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────────────

/** Reviews (phase 191: the Automation page's look): the reviews to check, how they look, who can write one. */
export default function Reviews({ shop }) {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveField, setSaveField] = useState('');
  const [justSaved, setJustSaved] = useState(false);
  const [tab, setTab] = useState('list');
  const [view, setView] = useState('list'); // the preview: the reviews, or the form
  const [counts, setCounts] = useState(null);
  const [seenAt, setSeenAt] = useState(null); // phase 158: the block was seen on the store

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

  const store = useStoreFace(shop);
  const product = useStoreProduct(shop);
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
  async function save(next = draft) {
    setSaving(true);
    setSaveError('');
    setSaveField('');
    try {
      const data = await apiSend(`/api/reviews/${encodeURIComponent(shop)}/settings`, 'PUT', { settings: next });
      const s = normalize(data && data.settings);
      setSaved(s);
      setDraft(s);
      setJustSaved(true);
    } catch (err) {
      setSaveError(err.message || 'Could not save. Please try again.');
      setSaveField(err.field || '');
      if (err.field === 'photos.allowedTypes') openTab('write');
    } finally {
      setSaving(false);
    }
  }
  function openTab(id) {
    setTab(id);
    setView(id === 'write' ? 'write' : 'list');
  }
  function discard() {
    setDraft(saved);
    setSaveError('');
    setSaveField('');
  }

  if (loading) return <Page title="Reviews"><Loading label="Loading review settings" /></Page>;
  if (loadError || !draft) return <Page title="Reviews"><Note bad>{loadError || 'Could not load your review settings.'}</Note></Page>;

  const photosOff = !draft.photos.enabled;
  const typesError = saveField === 'photos.allowedTypes';
  const waiting = counts ? counts.pending : 0;
  const any = counts ? counts.all > 0 : false;
  const themeHref = addProductBlockUrl(shop, 'product-reviews');
  const pick = (label, value, options, onChange, more = {}) => (
    <select aria-label={label} className="lo-i" value={value} onChange={(e) => onChange(Number(e.target.value))} {...more}>
      {options.map((o) => <option key={o} value={o}>{o}{label === 'Max file size' ? ' MB' : ''}</option>)}
    </select>
  );

  const list = (
    <section className="rv-ls" aria-label="Reviews" data-tour="reviews">
      <ReviewsManage shop={shop} onCounts={onCounts} onOpenSettings={() => openTab('write')} />
    </section>
  );

  const look = (
    <>
      <Section>
        <div className="rv-li">
          <Line name="Star rating"><Switch on={draft.starRating} onChange={(v) => patch({ starRating: v })} label="Enable star rating" /></Line>
          <Line name="“Verified buyer” badge"><Switch on={draft.verifiedBadge} onChange={(v) => patch({ verifiedBadge: v })} label="Show verified owner badge" /></Line>
          <Line name="“Was this helpful?” votes"><Switch on={draft.helpfulVotes} onChange={(v) => patch({ helpfulVotes: v })} label="Helpful vote" /></Line>
          <Line name="Reviews before “Load more”">
            <span className="rv-nr">{pick('Reviews per page', draft.reviewsPerPage, PER_PAGE_OPTIONS.includes(draft.reviewsPerPage) ? PER_PAGE_OPTIONS : [...PER_PAGE_OPTIONS, draft.reviewsPerPage].sort((a, b) => a - b), (v) => patch({ reviewsPerPage: v }))}</span>
          </Line>
        </div>
      </Section>
      {seenAt ? <Section><OnPage href={themeHref} when={seenLabel(seenAt)} /></Section> : null}
    </>
  );

  const write = (
    <>
      <Section title="Who can write a review">
        <div role="radiogroup" aria-label="Who can leave reviews" className="rv-op">
          {WHO_OPTIONS.map((o) => (
            <Option key={o.value} name="whoCanReview" value={o.value} aria-label={o.title} hint={o.info} checked={draft.whoCanReview === o.value} onChange={() => patch({ whoCanReview: o.value })}>{o.title}</Option>
          ))}
        </div>
      </Section>
      <Section>
        <div className="rv-li">
          <Line name="You approve each review first"><Switch on={draft.requireApproval} onChange={(v) => patch({ requireApproval: v })} label="Approve reviews first" /></Line>
          <Line name="They must give stars" note={draft.starRating ? '' : 'Turn on star rating first.'}><Switch on={draft.starRating && draft.starRequired} disabled={!draft.starRating} onChange={(v) => patch({ starRequired: v })} label="Star rating required" /></Line>
        </div>
      </Section>
      <Section title="Photos" right={<Switch on={draft.photos.enabled} onChange={(v) => patchPhotos({ enabled: v })} label="Allow photos in reviews" />}>
        <div className={`rv-fo${photosOff ? ' is-off' : ''}`} aria-disabled={photosOff}>
          <div className="lo-g">
            <Field label="Photos in one review">{pick('Max photos per review', draft.photos.maxPhotos, MAX_PHOTO_OPTIONS, (v) => patchPhotos({ maxPhotos: v }), { disabled: photosOff })}</Field>
            <Field label="Biggest file">{pick('Max file size', draft.photos.maxFileSizeMb, FILE_SIZE_OPTIONS, (v) => patchPhotos({ maxFileSizeMb: v }), { disabled: photosOff })}</Field>
          </div>
          <div className="rv-ty" role="group" aria-label="Allowed file types">
            {FILE_TYPES.map((t) => (
              <Option key={t.value} type="checkbox" checked={draft.photos.allowedTypes.includes(t.value)} disabled={photosOff} onChange={() => toggleType(t.value)} aria-label={`${t.label} files`}>{t.label}</Option>
            ))}
          </div>
          {typesError ? <p className="lo-er" role="alert">Choose at least one file type.</p> : null}
        </div>
      </Section>
    </>
  );

  return (
    <Page
      title="Reviews"
      beside={!dirty && justSaved ? <span className="lo-ch is-ok" role="status">Saved</span>
        : counts ? <span className={`lo-ch${waiting ? ' is-wait' : any ? ' is-ok' : ''}`}>{waiting ? `${waiting} waiting` : any ? 'All checked' : 'No reviews yet'}</span> : null}
      right={<OnStore name="Reviews" on={draft.enabled} disabled={saving} onChange={(v) => save({ ...draft, enabled: v })} />}
      note={!draft.enabled ? <Note icon="cart"><b>Reviews are off.</b> Shoppers can’t see or write them. The ones you have are kept.</Note>
        : !seenAt && themeHref ? <AddToPage href={themeHref} what="reviews" where="Put them below the product details" quiet={dirty} /> : null}
      tabs={[
        { id: 'list', name: 'Reviews', icon: 'star', tone: 'cart' },
        { id: 'look', name: 'Look', icon: 'look' },
        { id: 'write', name: 'Writing a review', icon: 'people', tone: 'offer' },
      ]}
      tab={tab} onTab={openTab}
      side={(
        <Side auto>
          <Preview s={draft} view={view} store={store} product={product} />
          <States label="What shoppers see" value={view} list={[['list', 'Reviews'], ['write', 'Writing one']]} onChange={setView} />
        </Side>
      )}
    >
      <WidgetStyle />
      <InlineStyle css={CSS} />
      {/* The list stays loaded behind the settings: its page, its filter and the count in the title. */}
      <div hidden={tab !== 'list'}>{list}</div>
      {tab === 'look' ? look : tab === 'write' ? write : null}
      <SaveFoot dirty={dirty} saving={saving} error={typesError ? '' : saveError} onSave={() => save()} onDiscard={discard} />
    </Page>
  );
}

const CSS = `
.rv-st{display:inline-flex;gap:1px;vertical-align:middle}.rv-st svg{width:15px;height:15px;fill:#E1DFDB}.rv-st .is-on{fill:#F59E0B}
.rv-li>.wg-li{min-height:48px;margin:0}.rv-li>.wg-li+.wg-li{margin:0;border-top:1px solid #EFEDE9}.rv-nr .lo-i{width:88px}
.rv-op{display:grid;gap:14px;justify-items:start}.rv-fo.is-off{opacity:.55}.rv-ty{display:flex;flex-wrap:wrap;gap:12px 26px;margin-top:18px}.rv-fo>.lo-er{margin-top:10px}
.rv-pv{display:contents}.rv-win{max-width:400px;padding:0 18px 18px;font-family:system-ui,sans-serif;font-size:13.5px;line-height:20px}.rv-win .rv-sh{height:42px;margin:0 -18px 16px;border-bottom:1px solid #EFEFEF;text-align:center;font-weight:650;font-size:14px;line-height:42px}
.rv-win h3{font-size:18px;line-height:26px;font-weight:650;color:#111}.rv-sc{display:flex;align-items:center;gap:10px;margin:10px 0 2px}.rv-sc>b{font-size:32px;line-height:38px;font-weight:700;color:#111}.rv-sc>span:not(.rv-bt){display:grid;font-size:12.5px;line-height:18px;color:#6B6B6B}
.rv-bt{margin-left:auto;padding:9px 14px;border-radius:8px;background:#111;color:#fff;font-size:13px;font-weight:600;line-height:18px;white-space:nowrap}.rv-bt.is-l{display:block;margin:4px 0 0;border:1px solid #D4D4D4;background:#fff;color:#111;text-align:center}.rv-bt.is-w{display:block;margin:0;text-align:center}
.rv-win article{padding:14px 0;border-bottom:1px solid #EFEFEF}.rv-win article:last-of-type{border:0}.rv-by{display:flex;align-items:center;gap:8px}.rv-by>span:not(.rv-st){font-size:12px;color:#15703A;font-weight:550}.rv-by>.rv-st{margin-left:auto}.rv-win h4{margin:6px 0 2px;font-size:14px;font-weight:650;color:#111}.rv-win article p{color:#4A4A4A}
.rv-ph{display:flex;gap:6px;margin-top:10px}.rv-ph>*{width:56px;height:56px;border-radius:8px;object-fit:cover;background:#EFEBE4}.rv-hp{margin-top:10px;font-size:12.5px;color:#6B6B6B}.rv-hp span{display:inline-block;margin-left:6px;padding:2px 10px;border:1px solid #DDD;border-radius:99px;color:#111}.rv-hp span::before{content:"👍 "}
.rv-q{display:grid;gap:7px;margin-top:14px}.rv-q>b{display:flex;justify-content:space-between;font-weight:600;color:#111}.rv-q small{font-size:12px;font-weight:400;color:#6B6B6B}.rv-q .rv-st svg{width:28px;height:28px}.rv-in,.rv-up{padding:10px 12px;border:1px solid #D4D4D4;border-radius:8px;color:#8A8A8A}.rv-up{justify-self:start;border-style:dashed;color:#333;font-weight:550}.rv-win .rv-nt{margin:16px 0 12px;font-size:12.5px;color:#6B6B6B}
@media (min-width:1620px){.rv-win{max-width:440px}}
@media (max-width:1099px){.rv-win{padding:0 12px 14px}.rv-win .rv-sh{margin:0 -12px 14px}.rv-sc{flex-wrap:wrap}.rv-sc>.rv-bt{flex:1 0 100%;text-align:center;margin:0}}
`;
