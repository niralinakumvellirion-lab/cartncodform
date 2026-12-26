'use client';

/**
 * Reel previews (phase 128):
 * - ReelPlayerModal: watch one reel the way shoppers see it (video or Instagram's player, products under it).
 * - SectionPreview: the store's page with the Reels row on it, following the unsaved settings.
 * Display only; nothing here saves.
 */

import { useEffect, useState } from 'react';
import { useStoreProducts } from '../../../lib/storeProduct';
import InlineStyle from '../../components/InlineStyle';
import { Button, Window } from '../look';

const EMBED_RE = /^https:\/\/www\.instagram\.com\/reel\/[A-Za-z0-9_-]{5,40}\/embed\/$/;
const GRADIENT = 'linear-gradient(135deg,#F59E0B,#DB2777 55%,#7C3AED)';

export function embedOf(reel) {
  return reel && reel.source === 'embed' && EMBED_RE.test(reel.embedUrl || '') ? reel.embedUrl : '';
}

/** Picture for a bubble/card: the reel's poster, or the first product's photo. */
export function thumbOf(reel) {
  if (!reel) return '';
  if (reel.posterUrl) return reel.posterUrl;
  const p = reel.products && reel.products[0];
  return (p && p.image) || '';
}

/** Reels a shopper would see: switched on and ready. */
export function visibleReels(reels) {
  return (reels || []).filter((r) => r.enabled !== false && r.status === 'ready');
}

function labelOf(reel) {
  return reel.caption || (reel.products && reel.products[0] && reel.products[0].title) || 'Watch reel';
}

/** Watch one reel. Prev/next walk through the list. */
export function ReelPlayerModal({ reels, startId, onClose }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const i = (reels || []).findIndex((r) => r.id === startId);
    setIndex(i < 0 ? 0 : i);
  }, [reels, startId]);

  const open = !!startId && !!(reels && reels.length);
  const reel = open ? reels[index] : null;
  const embed = embedOf(reel);
  const many = open && reels.length > 1;

  if (!open) return null;
  return (
    <Window title="Preview" onClose={onClose} footer={many ? <>
      <Button kind="l" onClick={() => setIndex((i) => (i - 1 + reels.length) % reels.length)}>Previous</Button>
      <span className="lo-q">{`${index + 1} of ${reels.length}`}</span>
      <Button kind="l" onClick={() => setIndex((i) => (i + 1) % reels.length)}>Next</Button>
    </> : null}>
      <InlineStyle css={CSS} />
      <div className="rp-pl">
        <div className="rp-st" data-testid="reel-preview-stage">
          {embed ? (
            <iframe key={embed} src={embed} title="Instagram reel" allow="autoplay; encrypted-media; picture-in-picture" scrolling="no" />
          ) : reel.status === 'ready' && reel.videoUrl ? (
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <video key={reel.videoUrl} src={reel.videoUrl} poster={reel.posterUrl || undefined} controls autoPlay muted loop playsInline />
          ) : (
            <p>{reel.status === 'failed' ? 'This video could not be used.' : 'Shopify is still getting this video ready. Try again in a minute.'}</p>
          )}
        </div>
        <div className="rp-pr">
          {reel.caption ? <b>{reel.caption}</b> : null}
          {(reel.products || []).map((p) => (
            <div key={p.id}>
              {p.image ? <img src={p.image} alt="" /> : <i />}
              <span>{p.title}</span>
              <Button kind="l" small disabled>Add to cart</Button>
            </div>
          ))}
          {(reel.products || []).length ? null : <p className="lo-q">No products tagged. Shoppers can watch, but not buy from this reel.</p>}
        </div>
      </div>
    </Window>
  );
}

// Sample reels for an empty list: the store's own product photos, or drawn clothes until there are any.
const drawn = (back, front, shape) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 200"><rect width="120" height="200" fill="${back}"/><path d="${shape}" transform="translate(0 22)" fill="${front}"/></svg>`)}`;
const KURTA = 'M44 34l10-6c3 5 9 5 12 0l10 6 17 21-11 9-6-7v77H44V57l-6 7-11-9z';
const DRESS = 'M47 32h6c2 6 12 6 14 0h6l3 26-5 12 23 68H26l23-68-5-12z';
const BAG = 'M46 70c0-36 28-36 28 0h14l6 62H26l6-62zm6 0h16c0-28-16-28-16 0z';
const TEE = 'M41 46l13-6c3 6 9 6 12 0l13 6 17 21-13 9-5-5v58H42V71l-5 5-13-9z';
const SAMPLES = [
  { id: 'sample-1', caption: 'New drop', posterUrl: drawn('#E8E1D5', '#B49B78', KURTA) },
  { id: 'sample-2', caption: 'Festive', posterUrl: drawn('#F0DCD3', '#A8483A', DRESS) },
  { id: 'sample-3', caption: 'Bestseller', posterUrl: drawn('#DCE3DD', '#4F6B57', BAG) },
  { id: 'sample-4', caption: 'How to style', posterUrl: drawn('#DDE3EA', '#3F5878', TEE) },
  { id: 'sample-5', caption: 'Sale', posterUrl: drawn('#EFE3C8', '#C28A2B', KURTA) },
].map((x) => ({ ...x, products: [], sample: true }));

const sized = (url, w) => (/^https:/.test(url || '') ? `${url}${url.indexOf('?') === -1 ? '?' : '&'}width=${w}` : url);

function Picture({ reel, round }) {
  const t = thumbOf(reel);
  const base = { position: 'absolute', inset: 0, borderRadius: round ? '50%' : 0 };
  if (t) return <span style={{ ...base, background: `#E9E6E0 url("${t}") center/cover` }} />;
  return <span style={{ ...base, background: '#2A2A33', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: round ? 18 : 24, color: '#fff' }}>▶</span>;
}

function Bubble({ reel, onOpen }) {
  return (
    <button type="button" onClick={onOpen} aria-label={`Preview: ${labelOf(reel)}`}
      style={{ flex: '0 0 auto', background: 'none', border: 0, padding: 0, cursor: onOpen ? 'pointer' : 'default', textAlign: 'center', color: '#111', font: 'inherit' }}>
      <span style={{ display: 'block', width: 58, height: 58, borderRadius: '50%', padding: 2, background: GRADIENT }}>
        <span style={{ display: 'block', position: 'relative', width: '100%', height: '100%', borderRadius: '50%', border: '2px solid #fff', overflow: 'hidden', background: '#fff' }}>
          <Picture reel={reel} round />
        </span>
      </span>
      <span style={{ display: 'block', width: 62, marginTop: 4, fontSize: 10, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{labelOf(reel)}</span>
    </button>
  );
}

function CardItem({ reel, onOpen }) {
  const product = reel.products && reel.products[0];
  return (
    <button type="button" onClick={onOpen} aria-label={`Preview: ${labelOf(reel)}`}
      style={{ flex: '0 0 auto', width: 96, aspectRatio: '9 / 16', borderRadius: 10, overflow: 'hidden', position: 'relative', border: 0, padding: 0, cursor: onOpen ? 'pointer' : 'default', background: '#111', font: 'inherit' }}>
      <Picture reel={reel} />
      <span aria-hidden="true" style={{ position: 'absolute', top: 6, left: 6, width: 18, height: 18, borderRadius: '50%', background: 'rgba(0,0,0,.45)', color: '#fff', fontSize: 8, lineHeight: '18px', textAlign: 'center' }}>▶</span>
      {embedOf(reel) ? <span style={{ position: 'absolute', top: 6, right: 6, fontSize: 8, color: '#fff', background: 'rgba(0,0,0,.55)', borderRadius: 999, padding: '1px 5px' }}>Instagram</span> : null}
      <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '18px 6px 6px', color: '#fff', fontSize: 10, textAlign: 'left', background: 'linear-gradient(transparent,rgba(0,0,0,.7))' }}>
        <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{labelOf(reel)}</span>
        {product || reel.sample ? (
          <span style={{ display: 'inline-block', marginTop: 3, background: '#fff', color: '#111', borderRadius: 999, padding: '1px 6px', fontSize: 8, fontWeight: 600 }}>Shop</span>
        ) : null}
      </span>
    </button>
  );
}

/** The store's page with its Reels row, following the unsaved settings. */
export function SectionPreview({ reels, config, onOpen, store, shop }) {
  const products = useStoreProducts(shop).filter((p) => p.image);
  const shown = visibleReels(reels);
  const sample = shown.length === 0;
  const list = !sample ? shown : SAMPLES.map((x, i) => (products[i] ? { ...x, posterUrl: sized(products[i].image, 240) } : x));
  const carousel = config.layout === 'carousel';
  const photo = (i) => (products[i] ? sized(products[i].image, 500) : SAMPLES[i].posterUrl);

  return (
    <>
      <InlineStyle css={CSS} />
      <div className="lo-win rp-pg" data-testid="section-preview">
        <p>{store.name}</p>
        <img src={photo(0)} alt="" />
        <div className={`rp-se${config.enabled ? '' : ' is-off'}`}>
          {config.title ? <b>{config.title}</b> : null}
          <div style={{ display: 'flex', gap: carousel ? 8 : 10, overflow: 'hidden' }}>
            {list.map((x) => (carousel
              ? <CardItem key={x.id} reel={x} onOpen={sample ? undefined : () => onOpen(x.id)} />
              : <Bubble key={x.id} reel={x} onOpen={sample ? undefined : () => onOpen(x.id)} />))}
          </div>
        </div>
        <div className="rp-ft" aria-hidden="true">
          <b>Featured products</b>
          <img src={photo(1)} alt="" /><img src={photo(2)} alt="" />
        </div>
        {!config.enabled ? <div className="rp-of">Reels are switched off. Shoppers won’t see them.</div> : null}
      </div>
      {sample ? <p className="rp-no">Sample reels. Yours show here once they are ready.</p> : null}
    </>
  );
}

const CSS = `
.rp-pg{position:relative;max-width:360px;padding:0 16px 18px;font-family:system-ui,sans-serif}.rp-pg>p{height:40px;margin:0 -16px;border-bottom:1px solid #EFEFEF;text-align:center;font-weight:650;line-height:40px;text-transform:capitalize}.rp-pg>img{display:block;width:calc(100% + 32px);max-width:none;height:190px;margin:0 -16px 16px;object-fit:cover;object-position:50% 34%;background:#EFEBE4}
.rp-se>b,.rp-ft>b{display:block;margin-bottom:10px;font-size:15px;line-height:20px;font-weight:700;overflow-wrap:anywhere}.rp-se>div{margin-right:-16px}.rp-se.is-off{opacity:.25}
.rp-ft{display:grid;grid-template-columns:1fr 1fr;gap:0 10px;margin-top:20px}.rp-ft>b{grid-column:1/-1}.rp-ft>img{display:block;width:100%;height:150px;border-radius:10px;object-fit:cover;object-position:50% 34%;background:#EFEBE4}
.rp-of{position:absolute;left:24px;right:24px;top:270px;padding:12px 14px;border-radius:12px;background:#0B0B12;color:#fff;font-weight:500;text-align:center}.rp-no{font-size:13px;line-height:18px;color:rgba(255,255,255,.7);text-align:center}
.rp-pl{display:grid;grid-template-columns:250px minmax(0,1fr);gap:22px}.rp-st{position:relative;aspect-ratio:9/16;border-radius:16px;overflow:hidden;background:#0B0B12;color:#fff}.rp-st>*{display:block;width:100%;height:100%;border:0;object-fit:cover}.rp-st>iframe{background:#fff}.rp-st>p{display:grid;place-items:center;padding:24px;text-align:center}
.rp-pr{display:grid;gap:12px;align-content:center;min-width:0}.rp-pr>b{font-size:16px;line-height:22px;font-weight:600;color:#0B0B12}.rp-pr>div{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}.rp-pr img,.rp-pr i{flex:none;width:46px;height:46px;border-radius:10px;object-fit:cover;background:#EFEDE9}.rp-pr span{flex:1;min-width:0;font-weight:500;color:#0B0B12}
@media (max-width:759px){.rp-pl{grid-template-columns:minmax(0,1fr)}.rp-st{width:min(100%,230px);margin:0 auto}}
`;
