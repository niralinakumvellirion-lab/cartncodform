/**
 * Landing page: features shown in the owner's priority order (2026-12-15), most useful first:
 * COD, cart reminders and alerts, bigger orders, know every shopper, fewer returns, first visits.
 */
import { render } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import Journey, { CHAPTER_IDS } from '../app/components/landing/Journey';
import { STEPS } from '../app/components/landing/WaveStream';
import SellerSide from '../app/components/landing/SellerSide';

const PRIORITY = [
  ['cod', '01', 'Cash on Delivery', 'Take COD orders right on the product page'],
  ['comes-back', '02', 'Cart reminders and alerts', 'Win back carts on WhatsApp, push and email'],
  ['offers', '03', 'Bigger orders', 'Get bigger orders from the same visitors'],
  ['shoppers', '04', 'Know every shopper', 'See what every shopper looked at and did'],
  ['size-finder', '05', 'Fewer returns', 'Cut wrong-size returns before they start'],
  ['first-visits', '06', 'First visits', 'Turn new visitors into email sign-ups'],
];

const src = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

describe('feature chapters in priority order', () => {
  let sections;
  beforeAll(() => {
    const { container } = render(<Journey />);
    sections = [...container.querySelectorAll('#journey > section')];
  });

  it('renders six numbered chapters, most useful first', () => {
    expect(sections.map((s) => s.id)).toEqual(PRIORITY.map((p) => p[0]));
    expect(CHAPTER_IDS).toEqual(PRIORITY.map((p) => p[0]));
    sections.forEach((s, i) => {
      const [, n, kicker, title] = PRIORITY[i];
      const label = s.querySelector('p').textContent;
      expect(label.startsWith(n)).toBe(true);
      expect(label).toContain(kicker);
      expect(s.querySelector('h2').textContent).toBe(title);
    });
  });

  it('alternates picture and text sides from one chapter to the next', () => {
    // Chapter 06 is the exception: its text sits above the games strip, which runs the full width.
    const sideBySide = sections.filter((s) => s.id !== 'first-visits');
    expect(sideBySide).toHaveLength(5);
    const textOnRight = sideBySide.map((s) => s.querySelector('h2').parentElement.className.includes('lg:order-2'));
    textOnRight.forEach((v, i) => expect(v).toBe(i % 2 === 1));
  });
});

describe('the hero phones follow the same order', () => {
  it('each phone links to a real chapter, in chapter order', () => {
    const ids = STEPS.map((s) => s.href.replace('#', ''));
    ids.forEach((id) => expect(CHAPTER_IDS).toContain(id));
    const positions = ids.map((id) => CHAPTER_IDS.indexOf(id));
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(STEPS[0].label).toBe('Cash on Delivery');
  });
});

describe('other feature lists use the same order', () => {
  const firstIndex = (text, words) => words.map((w) => text.indexOf(w));
  const ascending = (arr) => arr.every((v, i) => v >= 0 && (i === 0 || v > arr[i - 1]));

  it('hero line, site description and preview chips start with COD and end with games', () => {
    expect(ascending(firstIndex(src('app/components/landing/Hero.jsx'), ['COD form', 'reminders', 'quantity offers', 'timeline', 'size finder', 'play-and-win']))).toBe(true);
    expect(ascending(firstIndex(src('app/layout.js'), ['a COD form', 'push and email', 'quantity offers', 'a size finder', 'play-and-win']))).toBe(true);
    expect(src('app/opengraph-image.jsx')).toContain("['COD form', 'WhatsApp, push, email', 'Quantity offers', 'Size finder', 'Play and win']");
  });

  it('the admin mock lists its switches COD first, games last', () => {
    const { container } = render(<SellerSide />);
    const items = [...container.querySelectorAll('li')].map((li) => li.textContent.trim()).filter((t) =>
      ['Cash on Delivery form', 'Prepaid offer', 'Web push and email', 'WhatsApp messages', 'Quantity offers', 'Find my size', 'Play and win'].includes(t),
    );
    expect(items).toEqual(['Cash on Delivery form', 'Prepaid offer', 'Web push and email', 'WhatsApp messages', 'Quantity offers', 'Find my size', 'Play and win']);
  });
});
