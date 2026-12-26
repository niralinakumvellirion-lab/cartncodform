/**
 * Landing page redesign (phase LP1): every claim is one the code backs, the numbers add up,
 * and the page asks for early access (not an App Store install).
 */
import { render, act, fireEvent } from '@testing-library/react';
import Lenis from 'lenis';

// Lenis ships as an ES module, which Jest does not load; the stack only needs scrollTo and destroy.
jest.mock('lenis', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ scrollTo: jest.fn(), destroy: jest.fn() })),
}));
import fs from 'fs';
import path from 'path';
import Navbar from '../app/components/landing/Navbar';
import HeroSection, { THEIR_UPDATE, OUR_UPDATE, HERO_TRUST } from '../app/components/landing/HeroSection';
import AppsSection from '../app/components/landing/AppsSection';
import { createLiquid } from '../app/components/landing/liquid';
import WhatsAppSection from '../app/components/landing/WhatsAppSection';
import TrackingSection from '../app/components/landing/TrackingSection';
import LiveProfile from '../app/components/landing/LiveProfile';
import Stack from '../app/components/landing/Stack';
import ShopifySection from '../app/components/landing/ShopifySection';
import RtoSection, { RtoCalculator } from '../app/components/landing/RtoSection';
import PricingSection from '../app/components/landing/PricingSection';
import FaqSection from '../app/components/landing/FaqSection';
import Footer from '../app/components/landing/Footer';
import { PHONE, PHONE_DISPLAY, SUPPORT_EMAIL } from '../app/components/landing/contact';
import SupportPage from '../app/support/page';
import PrivacyPage from '../app/privacy/page';
import TermsPage from '../app/terms/page';
import SecurityPage, { SECURITY_FACTS } from '../app/security/page';
import { WA_POINTS } from '../app/components/landing/WhatsAppSection';
import { GROUPS, ALL_APPS, LIVE_APPS, SOON_APPS, TIMELINE, PRICE_MONTHLY, SMS_PER_MONTH, EXTRA_SMS, META_RATE, TYPICAL_RATE, EXAMPLE, RTO_INPUTS, RTO_FACTS, rtoMonth } from '../app/components/landing/content';

const ROOT = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

const SECTIONS = [Navbar, HeroSection, AppsSection, WhatsAppSection, TrackingSection, ShopifySection, RtoSection, PricingSection, FaqSection, Footer];
const renderAll = () => {
  const box = document.createElement('div');
  SECTIONS.forEach((S) => box.appendChild(render(<S />).container));
  return box;
};

// Where each app on the page lives in the code (main). A moved or deleted file fails here.
const EVIDENCE = {
  'COD order form': ['backend/utils/codChecks.js', 'backend/services/codShopifyOrder.js', 'extensions/cartncodform-embed/blocks/cod-button.liquid'],
  'Partial COD': ['backend/services/advanceCheckout.js', 'extensions/hide-cod-advance'],
  'Prepaid offer': ['backend/utils/prepaidOffer.js'],
  'Fake order check': ['backend/utils/fakeOrderCheck.js'],
  'Order tracking': ['backend/services/orderTracking.js', 'backend/utils/trackingPage.js', 'backend/routes/orderTrackingProxy.js', 'frontend/app/admin/screens/OrderTracking.jsx'],
  'COD OTP by SMS': ['backend/utils/sms.js', 'backend/utils/codOtp.js', 'frontend/app/admin/screens/CodOtp.jsx'],
  'WhatsApp messages': ['backend/services/whatsappAutomation.js', 'backend/services/whatsappSender.js'],
  'Web push': ['extensions/cartncodform-embed/assets/ccf-push.js'],
  Email: ['frontend/app/admin/screens/EmailTemplates.jsx', 'backend/utils/emailBroadcast.js'],
  'Cart and win-back flows': ['backend/utils/automationEvents.js'],
  'Quantity offers': ['extensions/quantity-tier-discount'],
  'Cart progress bar': ['extensions/cartncodform-embed/assets/ccf-bxgy-cart.js'],
  'Sticky add to cart': ['extensions/cartncodform-embed/assets/ccf-sticky-atc.js'],
  'Discount popup': ['backend/utils/popupBehaviour.js'],
  'Play and win': ['backend/utils/playWin.js'],
  'Size finder': ['backend/utils/sizeFinder.js'],
  'Photo reviews': ['backend/routes/reviews.js'],
  'Pincode checker': ['backend/utils/pincodeChecker.js', 'backend/routes/pincodeCheckerProxy.js', 'extensions/cartncodform-embed/blocks/pincode-checker.liquid', 'extensions/cartncodform-embed/assets/ccf-pincode.js'],
  'Shoppable reels': ['backend/routes/reels.js', 'backend/routes/reelsProxy.js', 'extensions/cartncodform-embed/blocks/reels.liquid', 'extensions/cartncodform-embed/assets/ccf-reels.js'],
  'Back in stock and price drop': ['extensions/cartncodform-embed/blocks/back-in-stock.liquid', 'extensions/cartncodform-embed/blocks/price-drop.liquid'],
  'Shopper timeline': ['frontend/app/admin/screens/CustomerDetail.jsx', 'backend/utils/firstTouch.js', 'backend/services/moneySummary.js'],
};

describe('no store address', () => {
  // Shopify forbids asking a merchant to type their myshopify.com address to install (was InstallModal's test)
  it('no section has a text field or a form, or mentions a myshopify.com address', () => {
    const box = renderAll();
    // the RTO calculator's sliders are the only inputs
    expect(box.querySelector('input:not([type="range"]), textarea, form')).toBeNull();
    expect(box.textContent).not.toMatch(/myshopify\.com/i);
  });
});

describe('proof we can show today (phase LP2)', () => {
  it('claims nothing Meta, Shopify or ASCI rules forbid, on the landing page and the security page', () => {
    const text = [renderAll(), render(<SecurityPage />).container].map((c) => c.textContent).join(' ');
    expect(text).not.toMatch(/\b(best|No\.? ?1|#1|cheapest|official|guarantee)\b/i);
    expect(text).not.toMatch(/Meta (Business )?Partner|Powered by|Tech Provider|Built for Shopify|Shopify[- ]approved|endorsed by Meta|Meta Verified/i);
  });

  it('says what WhatsApp is built on, and that a Shopify Partner makes it: at the top, and again below', () => {
    expect(HERO_TRUST).toEqual(['Built on Meta’s WhatsApp Business Platform', 'Made by a Shopify Partner in Surat']);
    const trust = render(<HeroSection />).container.querySelector('[data-trust]');
    expect([...trust.querySelectorAll('li')].map((li) => li.textContent)).toEqual(HERO_TRUST);
    // the WhatsApp mark only, in WhatsApp green; no Meta or Shopify logo, no image badges
    expect(trust.querySelectorAll('svg')[0].getAttribute('class')).toContain('text-[#25D366]');
    expect(trust.querySelector('img')).toBeNull();
    expect(WA_POINTS[0]).toBe('Built on Meta’s WhatsApp Business Platform');
    const footer = render(<Footer />).container;
    expect(footer.textContent).toContain('Made by a Shopify Partner in Surat.');
    expect(footer.textContent).toContain('ShopiReachBoost is not made or endorsed by Shopify.');
    expect(footer.querySelector('a[href="/security"]')).not.toBeNull();
  });

  it('RTO calculator: shipping there and back on the COD orders that come back, nothing more', () => {
    expect(rtoMonth({ orders: 1000, cod: 50, rto: 25, cost: 150 })).toEqual({ parcels: 125, month: 18750, year: 225000 });
    expect(RTO_INPUTS.map((i) => i.key)).toEqual(['orders', 'cod', 'rto', 'cost']);
    const { container } = render(<RtoCalculator />);
    expect(container.querySelector('[data-rto="month"]').textContent).toBe('₹18,750');
    expect(container.textContent).toContain('125 parcels back · ₹2,25,000 a year');
    fireEvent.change(container.querySelector('input[name="orders"]'), { target: { value: '2000' } });
    expect(container.querySelector('[data-rto="month"]').textContent).toBe('₹37,500');
    expect([...container.querySelectorAll('input')].every((i) => i.type === 'range')).toBe(true);
  });

  it('quotes each market figure with its source link, and sits just before pricing', () => {
    expect(RTO_FACTS.map((f) => f.figure)).toEqual(['52%', '58%']);
    const card = render(<RtoSection />).container;
    for (const f of RTO_FACTS) {
      const a = card.querySelector(`a[href="${f.href}"]`);
      expect([f.figure, a && a.textContent, a && a.rel]).toEqual([f.figure, f.source, 'noopener noreferrer']);
    }
    expect(read('frontend/app/page.js')).toMatch(/<ShopifySection \/>\s*<RtoSection \/>\s*<PricingSection \/>/);
  });

  it('security page: one line per fact the code backs, and a way to report a problem', () => {
    const page = render(<SecurityPage />).container;
    expect(page.querySelectorAll('li')).toHaveLength(SECURITY_FACTS.length);
    expect(page.textContent).toContain('AES-256-GCM');
    expect(read('backend/utils/appCredentials.js')).toMatch(/aes-256-gcm/);
    expect(read('backend/models/WhatsAppAccount.js')).toMatch(/accessTokenEnc/);
    expect(read('backend/routes/webhooks.js')).toMatch(/X-Shopify-Hmac-Sha256/);
    expect(read('backend/routes/webhooks.js')).toMatch(/shop\/redact/);
    expect(page.querySelector('a[href^="mailto:"]')).not.toBeNull();
  });
});

describe('hero tagline', () => {
  it('reads: N apps, one subscription, others charge X, you pay Meta’s Y for the same message', () => {
    const h1 = render(<HeroSection />).container.querySelector('h1');
    expect(h1.textContent).toMatch(new RegExp(`^${LIVE_APPS.length} Shopify apps\\.One subscription\\.`));
    expect(h1.querySelector('s').textContent).toBe('₹0.60');
    expect(h1.textContent).toContain('₹0.115');
  });

  it('phase 189: says the free OTP SMS in the headline, with the SMS the shopper really gets', () => {
    const hero = render(<HeroSection />).container;
    expect(hero.querySelector('h1').textContent).toContain('500 free OTP SMS / month');
    expect(hero.textContent).toContain('482913 is your ShopiReachBoost code to verify your mobile number for Cash on Delivery.');
  });

  it('compares like with like: the top of other apps’ order update price against Meta’s order update rate', () => {
    expect(THEIR_UPDATE).toBe(`₹${TYPICAL_RATE.utility[1].toFixed(2)}`);
    expect(OUR_UPDATE).toBe(`₹${META_RATE.utility}`);
  });
});

describe('hero figures', () => {
  it('one WhatsApp price in the hero: the order update, never the cart reminder', () => {
    const hero = render(<HeroSection />).container.textContent;
    expect(hero).not.toContain('₹0.86');
    expect(hero).not.toContain('₹547');
    expect(hero).toContain('1,000 order updates');
    expect(hero).toContain(`To Meta${'₹115'}`);
  });

  it('the line under the headline is short and says what the struck price is', () => {
    const p = render(<HeroSection />).container.querySelector('h1 + p').textContent.replace(/\s+/g, ' ');
    expect(p).toBe(`Others charge up to ${THEIR_UPDATE} per WhatsApp order update. Here you pay Meta’s own price, and all ${LIVE_APPS.length} apps cost ₹2,000 a month.`);
  });
});

describe('WhatsApp section', () => {
  it('compares "You pay" with a typical app, without our product name', () => {
    const wa = render(<WhatsAppSection />).container.textContent;
    expect(wa).not.toContain('ShopiReachBoost');
    expect(wa).toContain('You pay');
    expect(wa).toContain('You pay Meta');
  });
});

describe('stacked cards', () => {
  const page = () =>
    render(
      <>
        <a href="#third">to third</a>
        <a href="https://example.com/#third">other site</a>
        <Stack>
          <section id="first">one</section>
          <section id="second">two</section>
          <section id="third">three</section>
        </Stack>
      </>,
    );

  beforeEach(() => {
    window.scrollTo = jest.fn();
  });
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('puts each section in its own inset card with rounded corners, later cards on top', () => {
    const { container } = page();
    const slots = [...container.querySelectorAll('[data-slot]')];
    expect(slots).toHaveLength(3);
    expect(slots.map((s) => s.style.zIndex)).toEqual(['1', '2', '3']);
    slots.forEach((s) => expect(s.querySelector('[data-card]').className).toMatch(/rounded-\[24px\].*lg:rounded-\[36px\]/));
    expect(container.querySelector('main').className).toMatch(/px-2 .*lg:px-5/);
  });

  it('pins every card but the last below room for two card edges, and gives back the room it adds', () => {
    const tall = jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(1200);
    const { container } = page();
    tall.mockRestore();
    // jsdom: 1024 wide (desktop sizes: 14 px edges, 16 px gap), 768 high, no navbar
    const T = 0 + 16 + 2 * 14;
    expect(container.querySelector('main').style.paddingTop).toBe(`${T}px`);
    const cards = [...container.querySelectorAll('[data-card]')];
    expect(cards.map((c) => c.style.position)).toEqual(['sticky', 'sticky', '']);
    // every card at least a screen tall: from the pin line down to 16 px above the bottom of the screen
    cards.forEach((c) => expect(c.style.minHeight).toBe(`${768 - 16 - T}px`));
    // taller than the screen: pins by its bottom edge, 16 px above the bottom of the screen
    expect(cards[0].style.top).toBe(`${768 - 16 - 1200}px`);
    // pinned while the next card covers it and while the one after covers that one;
    // the card before the last lets go as soon as the last one covers it
    const cover = 768 - T;
    // a spacer under the card, not padding: a sticky card only moves inside its slot's content box
    const slots = [...container.querySelectorAll('[data-slot]')];
    const spacers = slots.map((sl) => sl.querySelector('[data-hold]'));
    expect(spacers[2]).toBeNull();
    expect(spacers.slice(0, 2).map((sp) => sp.style.height)).toEqual([`${2 * cover}px`, `${cover}px`]);
    slots.slice(0, 2).forEach((sl, i) => expect(sl.style.marginBottom).toBe(`-${spacers[i].style.height}`));
  });

  it('caps a card at 820 px on a tall screen, and pins tall cards with their bottom there', () => {
    const was = window.innerHeight;
    window.innerHeight = 2000;
    const tall = jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(1200);
    const { container } = page();
    tall.mockRestore();
    window.innerHeight = was;
    const cards = [...container.querySelectorAll('[data-card]')];
    cards.forEach((c) => expect(c.style.minHeight).toBe('820px'));
    // pin line 44 (no navbar here), every card's bottom edge at 44 + 820
    expect(cards[0].style.top).toBe(`${44 + 820 - 1200}px`);
  });

  it('draws the deck top over the cards: the front card and up to two behind it, never in the way', () => {
    const { container } = page();
    const deck = container.querySelector('[data-deck]');
    expect(deck.getAttribute('aria-hidden')).toBe('true');
    expect(deck.className).toMatch(/pointer-events-none/);
    expect(deck.className).toMatch(/fixed/);
    expect(deck.style.display).toBe('block');
    // between the navbar and the pin line, plus one corner's height
    expect(deck.style.height).toBe(`${44 + 2 * (36 + 24)}px`);
    const shown = [...deck.querySelectorAll('[data-band]')].filter((b) => b.style.display === 'block');
    expect(shown.length).toBeGreaterThanOrEqual(1);
    expect(shown.length).toBeLessThanOrEqual(3);
    // each edge's colour fills inside a clear glass rim, as on the card itself (12px on a wide screen)
    shown.forEach((band) => {
      const fill = band.querySelector('[data-fill]');
      expect(fill.style.left).toBe('12px');
      expect(fill.style.right).toBe('12px');
      expect(fill.style.top).toBe('12px');
      expect(fill.style.borderTopLeftRadius).toBe('24px');
      expect(fill.style.backgroundColor).not.toBe('');
    });
  });

  it('never keeps a card pinned past the end of the stack', () => {
    // a short last card: the card before it may only stay pinned until the stack ends
    const sizes = jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function h() {
      return this.querySelector('#third') ? 100 : 1200;
    });
    const { container } = page();
    sizes.mockRestore();
    const spacers = [...container.querySelectorAll('[data-hold]')];
    // the second card ends 16 + 100 px before the stack does
    expect(spacers[1].style.height).toBe(`${16 + 100}px`);
  });

  it('fades a card out once it lets go and scrolls up past where it pinned', () => {
    const far = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: -5000, bottom: -4000, height: 1000 });
    const { container } = page();
    far.mockRestore();
    const cards = [...container.querySelectorAll('[data-card]')];
    expect(cards.map((c) => c.style.opacity)).toEqual(['0', '0', '']);
  });

  it('sends a link to a section to where its card pins, and leaves other links alone', () => {
    const { getByText } = page();
    const toThird = new MouseEvent('click', { bubbles: true, cancelable: true });
    getByText('to third').dispatchEvent(toThird);
    expect(toThird.defaultPrevented).toBe(true);
    expect(window.location.hash).toBe('#third');
    // smooth scrolling goes through Lenis
    expect(Lenis.mock.results[Lenis.mock.results.length - 1].value.scrollTo).toHaveBeenCalledTimes(1);
    const away = new MouseEvent('click', { bubbles: true, cancelable: true });
    getByText('other site').dispatchEvent(away);
    expect(away.defaultPrevented).toBe(false);
  });

  it('draws the liquid behind the cards and in the deck strip, the glass edges over them, never in the way, and leaves them out without WebGL', () => {
    const { container } = page();
    const canvases = [...container.querySelectorAll('canvas[data-liquid]')];
    expect(canvases).toHaveLength(3);
    const [back, strip, front] = canvases;
    expect(back.getAttribute('aria-hidden')).toBe('true');
    expect(back.className).toMatch(/pointer-events-none fixed inset-0 z-0/);
    // the glass edges: over the cards and the deck (z-30), under the navbar (z-40), and never caught by a tap
    expect(front.getAttribute('aria-hidden')).toBe('true');
    expect(front.className).toMatch(/pointer-events-none fixed inset-0 z-\[35\]/);
    expect(front.closest('[data-deck]')).toBeNull();
    // the strip's copy sits inside the deck, under the drawn card edges
    expect(strip.closest('[data-deck]')).not.toBeNull();
    expect(strip.compareDocumentPosition(container.querySelector('[data-band]')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // jsdom has no WebGL: both stay hidden and the plain dark shows
    canvases.forEach((c) => {
      expect(c.className).toMatch(/\bhidden\b/);
      expect(c.style.display).toBe('');
    });
    expect(createLiquid(document.createElement('canvas'), null, document.createElement('canvas'))).toBeNull();
    // without the liquid, moving the pointer or a finger does nothing and throws nothing
    expect(() => {
      fireEvent.pointerMove(window, { clientX: 10, clientY: 10, pointerType: 'mouse' });
      fireEvent.pointerDown(window, { clientX: 10, clientY: 10, pointerType: 'touch' });
    }).not.toThrow();
  });

  it('arriving with a section in the address lands where its card pins, until the visitor scrolls', () => {
    window.history.replaceState(null, '', '/#third');
    const at = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 2044, bottom: 3044, height: 1000, left: 8, width: 1008 });
    const { unmount } = page();
    at.mockRestore();
    // the third card's slot top (2044) minus the pin line (16 + 2 * 14)
    expect(window.scrollTo).toHaveBeenCalledWith(0, 2000);
    unmount();
    window.scrollTo.mockClear();
    page();
    window.dispatchEvent(new Event('wheel'));
    window.dispatchEvent(new Event('load'));
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it('the navbar shows its button once the card holding the page button is covered', () => {
    let seen;
    window.IntersectionObserver = class {
      constructor(fn) { seen = fn; }
      observe() {}
      disconnect() {}
    };
    const { container } = render(
      <>
        <Navbar watch={['hero-cta']} />
        <div data-card="">
          <a id="hero-cta" href="#x">page button</a>
        </div>
      </>,
    );
    const navCta = () => container.querySelector('header [aria-hidden]');
    const pageCta = document.getElementById('hero-cta');
    act(() => seen([{ isIntersecting: true, target: pageCta }]));
    expect(navCta().getAttribute('aria-hidden')).toBe('true');
    // the next card slides over the button: the point at its centre now hits something else
    document.elementFromPoint = () => document.body;
    act(() => window.dispatchEvent(new Event('stack:change')));
    expect(navCta().getAttribute('aria-hidden')).toBe('false');
    document.elementFromPoint = () => pageCta;
    act(() => window.dispatchEvent(new Event('stack:change')));
    expect(navCta().getAttribute('aria-hidden')).toBe('true');
    delete document.elementFromPoint;
    act(() => {
      container.querySelector('[data-card]').setAttribute('data-covered', '');
      window.dispatchEvent(new Event('stack:change'));
    });
    expect(navCta().getAttribute('aria-hidden')).toBe('false');
    delete window.IntersectionObserver;
  });

  it('the landing page uses it for every section from the hero to the FAQ, with Lenis for smooth scrolling', () => {
    const pg = read('frontend/app/page.js');
    // the last card ends the page: the questions, then the footer, so nothing sits below the stack
    expect(pg).toMatch(/<Stack>\s*<HeroSection \/>[\s\S]*<FaqSection \/>\s*<Footer \/>\s*<\/div>\s*<\/Stack>\s*<\/div>/);
    expect(read('frontend/app/components/landing/Stack.jsx')).toMatch(/import Lenis from 'lenis'/);
    expect(JSON.parse(read('frontend/package.json')).dependencies.lenis).toBeTruthy();
    expect(exists('frontend/app/components/landing/Fade.jsx')).toBe(false);
  });
});

describe('shopper timeline plays like a live feed', () => {
  afterEach(() => {
    delete window.IntersectionObserver;
    jest.useRealTimers();
  });

  it('shows the whole timeline until it plays, then adds events oldest first, newest on top', () => {
    jest.useFakeTimers();
    let seen;
    window.IntersectionObserver = class {
      constructor(fn) { seen = fn; }
      observe() {}
      disconnect() {}
    };
    const { container } = render(<LiveProfile />);
    const live = () => [...container.querySelectorAll('ol:not([aria-hidden]) li .font-medium')].map((n) => n.textContent);
    const newestFirst = TIMELINE.map((e) => e.what);
    expect(live()).toEqual(newestFirst);

    act(() => seen([{ isIntersecting: true }]));
    expect(live()).toEqual([]);
    expect(container.textContent).toContain('No orders yet');

    act(() => jest.advanceTimersByTime(500));
    expect(live()).toEqual(['Visited website']);
    act(() => jest.advanceTimersByTime(1100));
    expect(live()).toEqual(['Viewed product', 'Visited website']);
    for (let k = 0; k < TIMELINE.length - 2; k += 1) act(() => jest.advanceTimersByTime(1100));
    expect(live()).toEqual(newestFirst);
    expect(container.textContent).toContain('Bought once');
  });

  it('keeps the card the same height while events arrive: a hidden full list sets it', () => {
    const { container } = render(<LiveProfile compact />);
    const ghost = container.querySelector('ol[aria-hidden="true"]');
    expect(ghost.className).toContain('invisible');
    expect(ghost.querySelectorAll('li')).toHaveLength(4);
  });
});

describe('apps in one', () => {
  it('every live app on the page has its code on main', () => {
    expect(LIVE_APPS.map((a) => a.name).sort()).toEqual(Object.keys(EVIDENCE).sort());
    for (const [name, files] of Object.entries(EVIDENCE)) {
      for (const f of files) expect([name, f, exists(f)]).toEqual([name, f, true]);
    }
  });

  it('every app is live and counted: no "Soon" badge', () => {
    expect(SOON_APPS).toEqual([]);
    expect(ALL_APPS).toHaveLength(LIVE_APPS.length);
    const hero = render(<HeroSection />).container.textContent;
    expect(hero).toContain(`${LIVE_APPS.length} Shopify apps.`);
    expect(render(<AppsSection />).container.textContent).not.toContain('Soon');
  });

  it('each app says which separate app it replaces', () => {
    ALL_APPS.forEach((a) => expect(a.replaces).toMatch(/^an? .+ app$/));
    const grid = render(<AppsSection />).container;
    const tiles = [...grid.querySelectorAll('[data-apps-grid] > li')];
    expect(tiles).toHaveLength(ALL_APPS.length);
    // no empty cell: as many across as the grid says, on desktop and on tablet (phase 146)
    const across = (size) => Number(grid.querySelector('[data-apps-grid]').className.match(new RegExp(`${size}:grid-cols-(\\d+)`))[1]);
    expect(tiles.length % across('lg')).toBe(0);
    expect(tiles.length % across('sm')).toBe(0);
    tiles.forEach((t, i) => {
      expect(t.textContent).toContain(ALL_APPS[i].name);
      expect(t.textContent).toContain('Replaces');
    });
    expect(grid.textContent).toContain(`${LIVE_APPS.length} apps you’d install one by one.`);
    GROUPS.forEach((g) => expect(grid.textContent).toContain(g.name));
  });

  it('order tracking promises only what it does today: no shipping updates by push, email or WhatsApp', () => {
    const app = ALL_APPS.find((a) => a.name === 'Order tracking');
    expect(app.group).toBe('cod');
    expect(app.line).not.toMatch(/push|email|whatsapp|messag|alert|updates|notif/i);
  });

  it('the tiles leave out what each app does, so the card fits one screen; the sheet has it', () => {
    const { container, getAllByText } = render(<AppsSection />);
    const tiles = container.querySelector('[data-apps-grid]');
    const sheet = container.querySelector('dialog');
    ALL_APPS.forEach((a) => {
      expect(tiles.textContent).not.toContain(a.line);
      expect(sheet.textContent).toContain(a.line);
    });
    // the sheet scrolls itself: Lenis leaves it alone
    expect(sheet.hasAttribute('data-lenis-prevent')).toBe(true);
    expect(sheet.hasAttribute('open')).toBe(false);
    act(() => getAllByText('See what each app does')[0].click());
    expect(sheet.hasAttribute('open')).toBe(true);
    act(() => sheet.querySelector('[aria-label="Close"]').click());
    expect(sheet.hasAttribute('open')).toBe(false);
  });

  it('tapping an app opens the sheet at that app', () => {
    const { container } = render(<AppsSection />);
    const sheet = container.querySelector('dialog');
    act(() => container.querySelector('[data-apps-grid] button').click());
    expect(sheet.hasAttribute('open')).toBe(true);
    expect(sheet.querySelector(`#app-cod-order-form`).textContent).toContain(ALL_APPS[0].line);
  });
});

describe('early access, not the App Store', () => {
  it('every early access button opens an email to support with the access request', () => {
    const box = renderAll();
    const ctas = [...box.querySelectorAll('a')].filter((a) => a.textContent.includes('Request early access'));
    expect(ctas.length).toBeGreaterThanOrEqual(2);
    ctas.forEach((a) => {
      expect(a.getAttribute('href')).toMatch(new RegExp(`^mailto:${SUPPORT_EMAIL}\\?subject=Early%20access`));
      expect(a.getAttribute('target')).toBeNull();
    });
  });

  it('shows ₹2,000 a month and never offers an App Store install or a Shopify badge', () => {
    expect(PRICE_MONTHLY).toBe(2000);
    const text = renderAll().textContent;
    expect(render(<PricingSection />).container.textContent).toContain('₹2,000');
    expect(render(<PricingSection />).container.textContent).toContain('₹2,547');
    expect(text).not.toMatch(/Install (from|on) (the )?(Shopify )?App Store|Add app|Built for Shopify|[Cc]ertified/);
    // Shopify allows "Shopify Partner" as plain text (no badge): the hero line and the footer line only
    expect(text.match(/Shopify Partner/g)).toEqual(['Shopify Partner', 'Shopify Partner']);
    expect(text).toContain('Made by a Shopify Partner in Surat.');
    expect(text).toContain('Can I install it from the Shopify App Store?Not yet.');
    expect(text).toContain('not made or endorsed by Shopify');
  });

  it('phase 160: the price card names the email limit the app really has', () => {
    const { EARLY_ACCESS } = require('../../backend/utils/plans');
    const text = render(<PricingSection />).container.textContent;
    expect(text).toContain(`${EARLY_ACCESS.emailsPerMonth.toLocaleString('en-IN')} emails a month`);
    expect(text).toContain('Meta bills WhatsApp, no markup');
    expect(renderAll().textContent).toContain('for one store, with 10,000 emails and 500 OTP SMS a month.');
  });

  it('phase 188: the SMS codes in the price are the ones the app gives, and the price of an extra one is the app’s', () => {
    const { PLANS, ALL_IN_ONE } = require('../../backend/utils/plans');
    expect(SMS_PER_MONTH).toBe(PLANS[ALL_IN_ONE].otpPerMonth);
    expect(read('backend/utils/smsExtra.js')).toContain(`const PAISE = ${EXTRA_SMS * 100};`);
    expect(render(<PricingSection />).container.textContent).toContain('500 free OTP SMS a month, then\u00a0₹0.60\u00a0each');
    expect(render(<FaqSection />).container.textContent).toContain('OTP SMS after that cost ₹0.60 each.');
  });

  it('names no competitor app', () => {
    const text = renderAll().textContent;
    const names = ['COD King', 'Interakt', 'AiSensy', 'Wati', 'Gallabox', 'QuickReply', 'Gupshup', 'Zoko', 'DelightChat',
      'BiteSpeed', 'GoKwik', 'KwikEngage', 'Shopflo', 'SuperLemon', 'CODSaver', 'Confirmify', 'OrderNudge', 'OrderPing'];
    names.forEach((n) => expect([n, text.includes(n)]).toEqual([n, false]));
  });
});

describe('Shopify fit claims', () => {
  it('Sidekick and Canvas: only the ready prompt the admin really gives', () => {
    const text = render(<ShopifySection />).container.textContent;
    expect(text).toContain('Works with Sidekick and Canvas');
    expect(text).toContain('ready prompt');
    const setup = read('frontend/app/admin/components/CodButtonSetup.jsx');
    expect(setup).toContain('export const CANVAS_PROMPT');
    expect(setup).toContain('Canvas (Sidekick)');
    expect(renderAll().textContent).not.toMatch(/agentic|Sidekick (app|extension|integration)|design mode/i);
  });

  it('theme editor claim matches the extension: one app embed and ten app blocks', () => {
    const blocks = fs.readdirSync(path.join(ROOT, 'extensions/cartncodform-embed/blocks')).filter((f) => f.endsWith('.liquid'));
    expect(blocks).toHaveLength(11);
    expect(render(<ShopifySection />).container.textContent).toContain('One app embed and ten app blocks');
  });
});

describe('tracking', () => {
  it('uses event names the admin timeline really shows, and never promises a recording', () => {
    const detail = read('frontend/app/admin/screens/CustomerDetail.jsx');
    TIMELINE.forEach((e) => expect([e.what, detail.includes(`'${e.what}'`)]).toEqual([e.what, true]));
    const text = render(<TrackingSection />).container.textContent;
    expect(text).toContain('Example shopper');
    expect(text).not.toMatch(/replay|session recording|screen recording|journey insights/i);
  });
});

describe('copy', () => {
  it('speaks to the seller: no she / her', () => {
    expect(renderAll().textContent).not.toMatch(/\b(she|her|hers|herself)\b/i);
  });

  it('the OTP claim matches the code: it goes by SMS', () => {
    expect(read('backend/utils/sms.js')).toMatch(/async function sendOtpSms/);
    expect(renderAll().textContent).not.toMatch(/OTP on WhatsApp|code on WhatsApp/i);
    const faq = render(<FaqSection />).container.textContent;
    expect(faq).toContain('The COD form can also check the shopper’s phone with a code by SMS before the order is placed.');
    expect(faq).not.toMatch(/coming soon/i);
  });
});

describe('company phone', () => {
  const PAGES = { landing: renderAll, support: () => render(<SupportPage />).container, privacy: () => render(<PrivacyPage />).container, terms: () => render(<TermsPage />).container };

  it('is +91 98988 16322 as a call link on the landing page, support, privacy and terms', () => {
    expect(PHONE).toBe('+919898816322');
    expect(PHONE_DISPLAY).toBe('+91 98988 16322');
    for (const [name, page] of Object.entries(PAGES)) {
      const tel = [...page().querySelectorAll('a[href="tel:+919898816322"]')];
      expect([name, tel.some((a) => a.textContent.includes('+91 98988 16322'))]).toEqual([name, true]);
    }
  });

  it('is never a WhatsApp chat link, and the old number is gone', () => {
    for (const [name, page] of Object.entries(PAGES)) {
      const box = page();
      const wa = [...box.querySelectorAll('a')].filter((a) => /wa\.me|whatsapp\.com\/send|api\.whatsapp/.test(a.getAttribute('href') || ''));
      expect([name, wa.length]).toEqual([name, 0]);
      expect([name, /25976|9898825976/.test(box.innerHTML)]).toEqual([name, false]);
    }
  });
});

describe('sections fill their stacked card', () => {
  it('every Shopify point has a drawn icon', () => {
    const { container } = render(<ShopifySection />);
    const paths = [...container.querySelectorAll('li svg path')];
    expect(paths).toHaveLength(6);
    paths.forEach((p) => expect(p.getAttribute('d')).toMatch(/^M/));
  });

  it('the desktop timeline uses the roomy rows and the phone one the compact rows', () => {
    const { container: desk } = render(<LiveProfile />);
    const { container: phone } = render(<LiveProfile compact />);
    expect(desk.querySelector('ol li > div').className).toMatch(/py-\[22px\]/);
    expect(phone.querySelector('ol li > div').className).toMatch(/py-3/);
  });
});
