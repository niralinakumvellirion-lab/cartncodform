'use client';

/**
 * Reel previews (phase 128):
 * - ReelPlayerModal: watch one reel the way shoppers see it (video or Instagram's player, products under it).
 * - SectionPreview: a phone picture of the Reels row on the store, following the unsaved settings.
 * Display only; nothing here saves.
 */

import { useEffect, useState } from 'react';
import { BlockStack, Box, Button, InlineStack, Modal, Text } from '@shopify/polaris';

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

const phone = {
  width: '100%', maxWidth: 300, margin: '0 auto', aspectRatio: '9 / 16', borderRadius: 18,
  overflow: 'hidden', background: '#000', position: 'relative',
};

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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Preview"
      secondaryActions={many ? [
        { content: 'Previous', onAction: () => setIndex((i) => (i - 1 + reels.length) % reels.length) },
        { content: 'Next', onAction: () => setIndex((i) => (i + 1) % reels.length) },
      ] : []}
    >
      <Modal.Section>
        {reel ? (
          <BlockStack gap="300">
            <div style={phone} data-testid="reel-preview-stage">
              {embed ? (
                <iframe key={embed} src={embed} title="Instagram reel" style={{ width: '100%', height: '100%', border: 0, background: '#fff' }}
                  allow="autoplay; encrypted-media; picture-in-picture" scrolling="no" />
              ) : reel.status === 'ready' && reel.videoUrl ? (
                // eslint-disable-next-line jsx-a11y/media-has-caption
                <video key={reel.videoUrl} src={reel.videoUrl} poster={reel.posterUrl || undefined} controls autoPlay muted loop playsInline
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', padding: 24, textAlign: 'center' }}>
                  {reel.status === 'failed' ? 'This video could not be used.' : 'Shopify is still getting this video ready. Try again in a minute.'}
                </div>
              )}
            </div>
            {reel.caption ? <Text as="p" alignment="center">{reel.caption}</Text> : null}
            {(reel.products || []).length ? (
              <BlockStack gap="200">
                {reel.products.map((p) => (
                  <Box key={p.id} padding="200" borderWidth="025" borderColor="border" borderRadius="200">
                    <InlineStack gap="300" blockAlign="center" wrap={false}>
                      {p.image
                        ? <img src={p.image} alt="" style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'cover' }} />
                        : <span style={{ width: 48, height: 48, borderRadius: 8, background: '#F3F4F6', display: 'inline-block' }} />}
                      <div style={{ flex: 1, minWidth: 0 }}><Text as="span" fontWeight="semibold" truncate>{p.title}</Text></div>
                      <Button size="slim" disabled>Add to cart</Button>
                    </InlineStack>
                  </Box>
                ))}
                <Text as="p" tone="subdued" variant="bodySm">Shoppers see these under the video. The Add to cart button works on your store.</Text>
              </BlockStack>
            ) : (
              <Text as="p" tone="subdued">No products tagged. Shoppers can watch, but not buy from this reel.</Text>
            )}
            {many ? <Text as="p" tone="subdued" alignment="center" variant="bodySm">{`Reel ${index + 1} of ${reels.length}`}</Text> : null}
          </BlockStack>
        ) : null}
      </Modal.Section>
    </Modal>
  );
}

// Sample reels for an empty list: colourful pictures so the layout reads like a real store.
const SAMPLES = [
  { id: 'sample-1', caption: 'New drop', icon: '👗', bg: 'linear-gradient(160deg,#FBCFE8,#DB2777)' },
  { id: 'sample-2', caption: 'Festive', icon: '✨', bg: 'linear-gradient(160deg,#FDE68A,#D97706)' },
  { id: 'sample-3', caption: 'Bestseller', icon: '👜', bg: 'linear-gradient(160deg,#DDD6FE,#7C3AED)' },
  { id: 'sample-4', caption: 'How to style', icon: '💃', bg: 'linear-gradient(160deg,#99F6E4,#0D9488)' },
  { id: 'sample-5', caption: 'Sale', icon: '🏷️', bg: 'linear-gradient(160deg,#BFDBFE,#2563EB)' },
].map((r) => ({ ...r, products: [], sample: true }));

const COLOURS = ['#DB2777', '#D97706', '#7C3AED', '#0D9488', '#2563EB'];

function Picture({ reel, i, round }) {
  const t = thumbOf(reel);
  const base = { position: 'absolute', inset: 0, borderRadius: round ? '50%' : 0 };
  if (t) return <span style={{ ...base, background: `#E5E7EB url("${t}") center/cover` }} />;
  const bg = reel.bg || `linear-gradient(160deg,#F3F4F6,${COLOURS[i % COLOURS.length]})`;
  return (
    <span style={{ ...base, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: round ? 22 : 30 }}>
      {reel.icon || '▶'}
    </span>
  );
}

function Bubble({ reel, i, onOpen }) {
  return (
    <button type="button" onClick={onOpen} aria-label={`Preview: ${labelOf(reel)}`}
      style={{ flex: '0 0 auto', background: 'none', border: 0, padding: 0, cursor: onOpen ? 'pointer' : 'default', textAlign: 'center', color: '#111', font: 'inherit' }}>
      <span style={{ display: 'block', width: 58, height: 58, borderRadius: '50%', padding: 2, background: GRADIENT }}>
        <span style={{ display: 'block', position: 'relative', width: '100%', height: '100%', borderRadius: '50%', border: '2px solid #fff', overflow: 'hidden', background: '#fff' }}>
          <Picture reel={reel} i={i} round />
        </span>
      </span>
      <span style={{ display: 'block', width: 62, marginTop: 4, fontSize: 10, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{labelOf(reel)}</span>
    </button>
  );
}

function CardItem({ reel, i, onOpen }) {
  const product = reel.products && reel.products[0];
  return (
    <button type="button" onClick={onOpen} aria-label={`Preview: ${labelOf(reel)}`}
      style={{ flex: '0 0 auto', width: 96, aspectRatio: '9 / 16', borderRadius: 10, overflow: 'hidden', position: 'relative', border: 0, padding: 0, cursor: onOpen ? 'pointer' : 'default', background: '#111', font: 'inherit' }}>
      <Picture reel={reel} i={i} />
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

function Bar({ w, h = 7, c = '#E5E7EB' }) {
  return <span style={{ display: 'block', height: h, width: w, borderRadius: 4, background: c }} />;
}

/** A phone picture of the store's Reels row, following the unsaved settings. */
export function SectionPreview({ reels, config, onOpen, shop }) {
  const shown = visibleReels(reels);
  const sample = shown.length === 0;
  const list = sample ? SAMPLES : shown;
  const carousel = config.layout === 'carousel';
  const storeName = String(shop || 'Your store').replace(/\.myshopify\.com$/, '').replace(/[-_]+/g, ' ');

  return (
    <BlockStack gap="200">
      <Text as="h3" variant="headingSm">Preview</Text>
      <div style={{ width: 270, margin: '0 auto', padding: 9, borderRadius: 40, background: '#111', boxShadow: '0 10px 30px rgba(0,0,0,.18)' }}>
        <div data-testid="section-preview" style={{ position: 'relative', height: 520, borderRadius: 32, background: '#fff', overflow: 'hidden', fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif', color: '#111' }}>
          {/* status bar + notch */}
          <div style={{ height: 30, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 18px', fontSize: 10, fontWeight: 600 }}>
            <span>9:41</span><span aria-hidden="true" style={{ width: 70, height: 18, borderRadius: 12, background: '#111' }} /><span>▮▮ ◔</span>
          </div>
          {/* announcement + header */}
          <div style={{ background: '#111', color: '#fff', fontSize: 9, textAlign: 'center', padding: '4px 0' }}>Free shipping on prepaid orders</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '9px 12px', borderBottom: '1px solid #F3F4F6', fontSize: 13 }}>
            <span>☰</span>
            <span style={{ fontWeight: 700, textTransform: 'capitalize', maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{storeName}</span>
            <span>🛒</span>
          </div>
          {/* banner */}
          <div style={{ margin: 10, height: 92, borderRadius: 10, background: 'linear-gradient(120deg,#FDE68A,#F9A8D4 60%,#C4B5FD)', padding: 12, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 6 }}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>New arrivals</span>
            <span style={{ alignSelf: 'flex-start', background: '#111', color: '#fff', fontSize: 9, borderRadius: 6, padding: '3px 8px' }}>Shop now</span>
          </div>
          {/* reels section */}
          <div style={{ padding: '6px 12px 10px', opacity: config.enabled ? 1 : 0.3, outline: config.enabled ? '2px dashed #A78BFA' : 'none', outlineOffset: -2, borderRadius: 8, margin: '0 4px' }}>
            {config.title ? <div style={{ fontSize: 13, fontWeight: 700, margin: '2px 0 8px' }}>{config.title}</div> : null}
            <div style={{ display: 'flex', gap: carousel ? 8 : 10, overflow: 'hidden' }}>
              {list.map((r, i) => (carousel
                ? <CardItem key={r.id} reel={r} i={i} onOpen={sample ? undefined : () => onOpen(r.id)} />
                : <Bubble key={r.id} reel={r} i={i} onOpen={sample ? undefined : () => onOpen(r.id)} />))}
            </div>
          </div>
          {/* products below */}
          <div style={{ padding: '10px 12px' }}>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Featured products</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {['#FCE7F3', '#EDE9FE'].map((c) => (
                <div key={c} style={{ display: 'grid', gap: 5 }}>
                  <span style={{ display: 'block', height: 90, borderRadius: 8, background: c }} />
                  <Bar w="80%" /><Bar w="45%" c="#D1D5DB" />
                </div>
              ))}
            </div>
          </div>
          {!config.enabled ? (
            <div style={{ position: 'absolute', left: 16, right: 16, top: 230, padding: '10px 12px', borderRadius: 10, background: '#111', color: '#fff', fontSize: 12, textAlign: 'center' }}>
              Reels are switched off. Shoppers won’t see them.
            </div>
          ) : null}
        </div>
      </div>
      <Text as="p" tone="subdued" variant="bodySm" alignment="center">
        {sample ? 'Sample reels. Your own show here once they are ready.' : 'Tap a reel to watch it. Save to put these settings on your store.'}
      </Text>
    </BlockStack>
  );
}
