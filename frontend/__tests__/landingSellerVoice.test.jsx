/**
 * Landing page copy talks to the seller ("you", "your shoppers"), not about "her", and makes no
 * claim the COD form cannot back: the real form (backend/routes/proxy.js /cod-form) has pincode as
 * an optional field and only checks that name, phone and address are filled in.
 */
import { render } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import Journey from '../app/components/landing/Journey';
import Hero from '../app/components/landing/Hero';
import FaqSection from '../app/components/landing/FaqSection';
import SellerSide from '../app/components/landing/SellerSide';

// The hero's moving phones (WaveStream) use ResizeObserver, which jsdom does not have.
beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const LANDING = path.join(__dirname, '..', 'app/components/landing');

describe('landing copy speaks to the seller', () => {
  it('no she / her anywhere in the rendered page sections', () => {
    for (const C of [Hero, Journey, SellerSide, FaqSection]) {
      const { container, unmount } = render(<C />);
      expect(container.textContent).not.toMatch(/\b(she|her|hers|herself)\b/i);
      unmount();
    }
  });

  it('feature headlines name what the seller gets', () => {
    const { container } = render(<Journey />);
    const titles = [...container.querySelectorAll('#journey > section h2')].map((h) => h.textContent);
    expect(titles).toEqual([
      'Take COD orders right on the product page',
      'Win back carts on WhatsApp, push and email',
      'Get bigger orders from the same visitors',
      'See what every shopper looked at and did',
      'Cut wrong-size returns before they start',
      'Turn new visitors into email sign-ups',
    ]);
  });

  it('the example shopper uses the admin’s own heading', () => {
    expect(read('app/admin/screens/CustomerDetail.jsx')).toContain('title="What they want"');
    expect(read('app/components/landing/ShopperInsights.jsx')).toContain('What they want');
  });
});

describe('no claims the COD form cannot back', () => {
  it('nothing promises pincode or phone checks', () => {
    const files = fs.readdirSync(LANDING).filter((f) => f.endsWith('.jsx')).map((f) => `app/components/landing/${f}`);
    files.push('app/layout.js', 'app/opengraph-image.jsx');
    for (const f of files) {
      expect([f, read(f)]).not.toEqual([f, expect.stringMatching(/(pincode|phone)( and phone)? (checks?|validation|verif)/i)]);
    }
  });
});
