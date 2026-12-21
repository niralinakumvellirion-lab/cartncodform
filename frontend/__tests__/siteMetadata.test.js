/**
 * Site-wide metadata (app/layout.js) and the link preview image (app/opengraph-image.jsx).
 * The home page has no metadata of its own, so these are what Google and WhatsApp show.
 */

jest.mock('next/og', () => ({
  ImageResponse: class ImageResponse {
    constructor(element, options) {
      this.element = element;
      this.options = options;
    }
  },
}));

import { metadata } from '../app/layout';
import OpengraphImage, { alt, size, contentType } from '../app/opengraph-image';

// Collect every text node of a React element tree, calling function components on the way.
function textOf(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  if (typeof node.type === 'function') return textOf(node.type(node.props));
  return textOf(node.props && node.props.children);
}

describe('site metadata', () => {
  it('describes the app as it is today, not the old multi-store wording', () => {
    expect(metadata.description).not.toMatch(/multi-store/i);
    expect(metadata.description).toMatch(/Shopify/);
    expect(metadata.description).toMatch(/COD form/);
    expect(metadata.description.length).toBeLessThanOrEqual(160);
  });

  it('keeps the title a plain string so privacy, terms and support keep their own titles', () => {
    expect(typeof metadata.title).toBe('string');
    expect(metadata.title).toMatch(/^ShopiReachBoost AI/);
    expect(metadata.title.length).toBeLessThanOrEqual(70);
  });

  it('makes preview image links absolute on the www site', () => {
    expect(metadata.metadataBase).toBeInstanceOf(URL);
    expect(metadata.metadataBase.origin).toBe('https://www.shopireachboost.com');
  });

  it('has Open Graph and X card tags for link previews', () => {
    expect(metadata.openGraph).toMatchObject({
      type: 'website',
      siteName: 'ShopiReachBoost AI',
      locale: 'en_IN',
      title: metadata.title,
      description: metadata.description,
    });
    expect(metadata.twitter).toMatchObject({ card: 'summary_large_image' });
  });

  it('sets no canonical or og:url that every page would inherit', () => {
    expect(metadata.alternates).toBeUndefined();
    expect(metadata.openGraph.url).toBeUndefined();
  });
});

describe('link preview image', () => {
  it('is a 1200x630 PNG with alt text', () => {
    expect(size).toEqual({ width: 1200, height: 630 });
    expect(contentType).toBe('image/png');
    expect(alt).toMatch(/ShopiReachBoost/);
  });

  it('renders the hero headline and the main features at the right size', () => {
    const res = OpengraphImage();
    expect(res.options).toMatchObject({ width: 1200, height: 630 });
    const text = textOf(res.element);
    expect(text).toMatch(/\d+ Shopify apps\./);
    expect(text).toContain('One subscription.');
    expect(text).toContain('WhatsApp at Meta’s price.');
    expect(text).toContain('For Indian D2C stores on Shopify');
    ['COD form', 'Partial COD', 'WhatsApp', 'Quantity offers', 'Size finder', 'Reviews'].forEach((f) =>
      expect(text).toContain(f),
    );
  });
});
