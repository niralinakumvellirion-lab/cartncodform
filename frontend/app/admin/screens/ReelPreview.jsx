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

function Bubble({ reel, onOpen }) {
  const t = thumbOf(reel);
  return (
    <button type="button" onClick={onOpen} aria-label={`Preview: ${labelOf(reel)}`}
      style={{ flex: '0 0 auto', background: 'none', border: 0, padding: 0, cursor: onOpen ? 'pointer' : 'default', textAlign: 'center', color: '#111' }}>
      <span style={{ display: 'block', width: 56, height: 56, borderRadius: '50%', padding: 2, background: GRADIENT }}>
        <span style={{ display: 'block', width: '100%', height: '100%', borderRadius: '50%', border: '2px solid #fff', background: t ? `#E5E7EB url("${t}") center/cover` : '#E5E7EB' }} />
      </span>
      <span style={{ display: 'block', width: 60, marginTop: 4, fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{labelOf(reel)}</span>
    </button>
  );
}

function CardItem({ reel, onOpen }) {
  const t = thumbOf(reel);
  return (
    <button type="button" onClick={onOpen} aria-label={`Preview: ${labelOf(reel)}`}
      style={{ flex: '0 0 auto', width: 96, aspectRatio: '9 / 16', borderRadius: 10, overflow: 'hidden', position: 'relative', border: 0, padding: 0, cursor: onOpen ? 'pointer' : 'default', background: t ? `#111 url("${t}") center/cover` : GRADIENT }}>
      {embedOf(reel) ? <span style={{ position: 'absolute', top: 5, right: 5, fontSize: 8, color: '#fff', background: 'rgba(0,0,0,.55)', borderRadius: 999, padding: '1px 5px' }}>Instagram</span> : null}
      <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '14px 6px 6px', color: '#fff', fontSize: 10, textAlign: 'left', background: 'linear-gradient(transparent,rgba(0,0,0,.65))', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{labelOf(reel)}</span>
    </button>
  );
}

const SAMPLES = [1, 2, 3, 4].map((n) => ({ id: `sample-${n}`, caption: `Reel ${n}`, products: [] }));

/** A phone picture of the store's Reels row, following the unsaved settings. */
export function SectionPreview({ reels, config, onOpen }) {
  const shown = visibleReels(reels);
  const sample = shown.length === 0;
  const list = sample ? SAMPLES : shown;
  const carousel = config.layout === 'carousel';
  const line = (w) => <span style={{ display: 'block', height: 8, width: w, borderRadius: 4, background: '#E5E7EB' }} />;

  return (
    <BlockStack gap="200">
      <Text as="h3" variant="headingSm">Preview</Text>
      <div data-testid="section-preview" style={{ width: '100%', maxWidth: 280, margin: '0 auto', border: '8px solid #111', borderRadius: 28, background: '#fff', overflow: 'hidden', position: 'relative' }}>
        <div style={{ padding: '10px 12px', borderBottom: '1px solid #F3F4F6', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          {line(70)}<span style={{ fontSize: 12 }}>🛒</span>
        </div>
        <div style={{ height: 70, background: '#F3F4F6' }} />
        <div style={{ padding: 12, opacity: config.enabled ? 1 : 0.35 }}>
          {config.title ? <div style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px', color: '#111' }}>{config.title}</div> : null}
          <div style={{ display: 'flex', gap: carousel ? 8 : 10, overflow: 'hidden' }}>
            {list.map((r) => (carousel
              ? <CardItem key={r.id} reel={r} onOpen={sample ? undefined : () => onOpen(r.id)} />
              : <Bubble key={r.id} reel={r} onOpen={sample ? undefined : () => onOpen(r.id)} />))}
          </div>
        </div>
        <div style={{ padding: '4px 12px 16px', display: 'grid', gap: 6 }}>{line('90%')}{line('60%')}{line('75%')}</div>
        {!config.enabled ? (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, textAlign: 'center', fontSize: 13, color: '#111', background: 'rgba(255,255,255,.6)' }}>
            Reels are switched off. Shoppers won’t see this.
          </div>
        ) : null}
      </div>
      <Text as="p" tone="subdued" variant="bodySm" alignment="center">
        {sample ? 'Sample reels. Your own show here once they are ready.' : 'Tap a reel to watch it. Save to put these settings on your store.'}
      </Text>
    </BlockStack>
  );
}
