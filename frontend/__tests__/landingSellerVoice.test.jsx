/**
 * Landing page copy talks to the seller ("you", "your shoppers"), not about "her", and makes no
 * claim the COD form cannot back. The pincode and phone checks it names are the backend's own
 * (backend/utils/codChecks.js): real mobile numbers, pincodes on India Post's list, city filled in.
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
  const landingFiles = () => {
    const files = fs.readdirSync(LANDING).filter((f) => f.endsWith('.jsx')).map((f) => `app/components/landing/${f}`);
    return files.concat('app/layout.js', 'app/opengraph-image.jsx');
  };

  it('the COD section and the hero name the pincode and phone checks', () => {
    const { container: j } = render(<Journey />);
    const cod = j.querySelector('#cod').textContent;
    expect(cod).toContain('Pincode and phone checks, with the city filled in');
    expect(cod).toContain('It takes only real mobile numbers and pincodes on India Post’s list, and fills in the city from the pincode.');
    expect(cod).toContain('name, phone, address and pincode');
    expect(cod).not.toMatch(/nothing more/);
    const { container: h } = render(<Hero />);
    expect(h.textContent).toContain('A COD form with pincode and phone checks');
  });

  it('those checks are what the COD form really does (backend/utils/codChecks.js)', () => {
    const { checkCodPhone, checkPincode } = require('../../backend/utils/codChecks');
    expect(checkCodPhone('98250 31847').ok).toBe(true);
    for (const fake of ['9999999999', '9876543210', '2226543210', '12345']) expect(checkCodPhone(fake).ok).toBe(false);
    expect(checkPincode('999999').ok).toBe(false); // well formed, not on India Post's list
    expect(checkPincode('380015')).toMatchObject({ ok: true, city: 'Ahmedabad', state: 'Gujarat' });
    expect(read('../backend/routes/proxy.js')).toContain('Pincode <span class="req">*</span>');
  });

  it('nothing promises more than that: no OTP, delivery or serviceability checks', () => {
    for (const f of landingFiles()) {
      // The FAQ says plainly that there is no OTP; that sentence is the only mention allowed.
      const text = read(f).replace('There is no OTP', '');
      expect([f, text]).not.toEqual([f, expect.stringMatching(/\b(otp|one[- ]time password|serviceab\w*|deliverab\w*|fake[- ]order)/i)]);
      expect([f, text]).not.toEqual([f, expect.stringMatching(/(pincode|phone)s? (validation|verif\w*)/i)]);
      expect([f, text]).not.toEqual([f, expect.stringMatching(/(stops?|blocks?|prevents?) (all|every) fake/i)]);
    }
  });

  it('the fake COD orders FAQ says what the app does and what it does not', () => {
    const { container } = render(<FaqSection />);
    const item = [...container.querySelectorAll('details')].find((d) => d.querySelector('summary').textContent === 'Can it stop fake COD orders?');
    expect(item).toBeTruthy();
    const a = item.querySelector('p').textContent;
    expect(a).toMatch(/^It stops the easy ones\./);
    expect(a).toContain('There is no OTP');

    // Every number it names as turned away really is, and the pincode rule is the real one.
    const { checkCodPhone, checkPincode } = require('../../backend/utils/codChecks');
    for (const n of a.match(/\b\d{10}\b/g)) expect([n, checkCodPhone(n).ok]).toEqual([n, false]);
    expect(checkCodPhone('2226543210').ok).toBe(false); // landline
    expect(checkPincode('999999').ok).toBe(false);

    // The prepaid offer and the Confirm / Cancel step exist in the app.
    expect(read('../backend/utils/prepaidOffer.js')).toMatch(/createPrepaidCheckout/);
    const codOrders = read('app/admin/screens/CodOrders.jsx');
    expect(codOrders).toContain('Call each shopper to check the order, then tap Confirm or Cancel.');
    expect(read('../backend/routes/cod.js')).toContain("const allowed = ['pending', 'confirmed', 'cancelled'];");
  });
});
