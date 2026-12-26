'use strict';
/**
 * Real react-dom/server renderToStaticMarkup tests for the Discounts wording
 * panel. useState is mocked via a jest.mock factory so we can control the
 * initial state without a running server or browser; useEffect is a no-op
 * (it never fires in SSR anyway). All other behaviour is real React.
 *
 * The states are given by name (discountsStates.helper.js). Since phase 191 every setting is one line (a Fold) with its
 * fields under it, in the page also while closed, and the preview stands on the dark side:
 *   tab             'popup' | 'birthday'
 *   popRow, bdRow   the setting that is open ('words' shows the step picked in wordingTab, 'colours' the colours)
 *   wordingTab      0 Discount box, 1 Subscribed, 2 Offer unlocked, 3 Birthday step
 *   poView, ppView  0 Words, 1 Colours
 *   poPreviewState  0 the ask, 1 missing date, 2 after saving
 *   ppPreviewState  -1 closed, 0 ask, 1 email error, 2 date error, 3 after saving
 */

// --- useState / useEffect control (must appear before any require) ----------
// The factory runs when 'react' is first required; state control variables
// are declared as plain properties on a shared object to avoid TDZ issues
// with jest.mock hoisting.
const _ctrl = { states: null, idx: 0, tab: 'popup' };
// The screen's WhatsApp status hook has its own state; a fixed value keeps the call order the screen's own.
// Phase 158: the screen reads the store currency; the stubbed React here has no context.
jest.mock('../../frontend/app/admin/components/money', () => ({
  useMoney: () => (n) => `₹${n}`, useCurrency: () => 'INR', currencySymbol: () => '₹', money: (n) => `₹${n}`,
}));
jest.mock('../../frontend/app/admin/screens/WhatsAppSettings', () => ({
  ...jest.requireActual('../../frontend/app/admin/screens/WhatsAppSettings'),
  useWhatsAppStatus: () => ({ loading: false, connected: false }),
}));

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useState: function (init) {
      if (_ctrl.states !== null && _ctrl.idx < _ctrl.states.length) {
        const v = _ctrl.states[_ctrl.idx++];
        return [v === undefined ? init : v, function () {}]; // undefined = the screen's own start value
      }
      _ctrl.idx++;
      return [init, function () {}];
    },
    useEffect: function () {},   // no-op: effects never fire in SSR
  };
});

// ---------------------------------------------------------------------------

const { JSDOM }           = require('jsdom');
const React               = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const fs                  = require('fs');
const path                = require('path');

const Discounts = require('../../frontend/app/admin/screens/Discounts').default;
const { discountsStates } = require('./discountsStates.helper');
const DISCOUNTS_SRC = fs.readFileSync(
  path.resolve(__dirname, '../../frontend/app/admin/screens/Discounts.jsx'),
  'utf8',
);

// Default preview colours (indigo accent, white bg → light card)
const DEFAULT_COLORS = { accentColor: '#4f46e5', bgColor: '#ffffff', textColor: '', buttonTextColor: 'auto', textMode: 'custom', styleId: 'classic' };

function makeStates({ config = {}, loading = false, previewColors = DEFAULT_COLORS, wordingTab = 0, popRow = 'words', poView = 0, poPreviewState = 0, ppView = 0, ppPreviewState = 0 } = {}) {
  // Phase 80: the birthday main switch is birthdayDiscount.enabled — on unless a test turns it off.
  config = { ...config, birthdayDiscount: { enabled: true, ...(config.birthdayDiscount || {}) } };
  // Phase 82: the Popup offer settings show when a popup discount is on — push on unless a test sets it.
  if (config.pushDiscount === undefined && config.emailDiscount === undefined) config = { ...config, pushDiscount: { enabled: true } };
  // By name (discountsStates.helper.js), so a new state in the screen doesn't shift these.
  // tab: the popup wording tests open "Popup offer", the birthday ones "Birthday gift" (_ctrl.tab).
  return discountsStates({
    config, loading, saving: false, success: false, error: '',
    previewColors, wordingTab, popRow, poView, poPreviewState, coloursPatch: {}, ppView, ppPreviewState,
    tab: _ctrl.tab || 'popup',
  });
}

// Renders the Discounts component with controlled initial state.
function renderWith(opts) {
  _ctrl.states = makeStates(opts);
  _ctrl.idx    = 0;
  try {
    return renderToStaticMarkup(
      React.createElement(Discounts, { shop: 'test.myshopify.com' }),
    );
  } finally {
    _ctrl.states = null;
    _ctrl.idx    = 0;
  }
}

// How the tests find things: the page's own names, not its styles.
const page = (html) => new JSDOM(`<body>${html}</body>`).window.document;
/** One of the page's tabs: 'popup' or 'birthday'. */
const panel = (html, key) => page(html).getElementById(`disc-panel-${key}`);
/** One setting (its line and the fields under it) by its name, or null. */
const line = (html, name) => [...page(html).querySelectorAll('li')].find((li) => li.querySelector('.lo-nm')?.textContent === name) || null;
const setting = (html, name) => (line(html, name) ? line(html, name).outerHTML : '');
/** What the shopper sees, on the dark side. */
const seen = (html) => page(html).querySelector('.lo-dk').innerHTML;
/** The names of the text fields in a setting, in order. */
const fields = (html, name) => [...line(html, name).querySelectorAll('label.lo-f')].filter((l) => l.querySelector('input')).map((l) => l.firstChild.textContent);
/** The chosen one of a row of choices ("Button text" -> "Auto"). */
const chosen = (html, name, label) => [...line(html, name).querySelectorAll(`[role="group"][aria-label="${label}"] [aria-pressed="true"]`)].map((b) => b.textContent);
const mainSwitch = (html, id) => page(html).querySelector(`[data-testid="${id}"]`);

const WORDS = 'Popup words';
const AFTER_ORDER = 'After the first COD order';
const BOX = 'Product page box';

// ---------------------------------------------------------------------------

describe('Discounts wording panel — renderToStaticMarkup', () => {

  // ── Placement ──────────────────────────────────────────────────────────────

  test('Entry popup OFF: the popup words can still be edited (Phase 33: no cover)', () => {
    const words = line(renderWith({ config: {} }), WORDS);
    expect(words).not.toBeNull();
    expect(words.querySelectorAll('input:disabled')).toHaveLength(0);
    expect(words.querySelectorAll('input').length).toBeGreaterThan(0);
  });

  test('Entry popup ON: the popup words are there', () => {
    expect(line(renderWith({ config: { birthdayCapture: { popup: { enabled: true } } } }), WORDS)).not.toBeNull();
  });

  test('Phase 33: the popup words are in the Popup offer tab, the ways of asking for a birthday in Birthday gift', () => {
    const html = renderWith({ config: { birthdayCapture: { popup: { enabled: true } } } });
    const names = (key) => [...panel(html, key).querySelectorAll('.lo-nm')].map((n) => n.textContent);
    expect(names('popup')).toContain(WORDS);
    expect(names('birthday')).not.toContain(WORDS);
    expect(names('birthday')).toContain('Entry popup');
    expect(panel(html, 'popup').hasAttribute('hidden')).toBe(false);
    expect(panel(html, 'birthday').hasAttribute('hidden')).toBe(true);
  });

  // Phase 82: Popup offer has one main switch (any popup discount on); its settings show only when on.
  test('Popup offer off: no discounts and no popup words; on: both discounts, the heading box and the words', () => {
    const off = renderWith({ config: { pushDiscount: { enabled: false }, emailDiscount: { enabled: false } } });
    expect(mainSwitch(off, 'pop-switch').getAttribute('role')).toBe('switch');
    expect(mainSwitch(off, 'pop-switch').getAttribute('aria-checked')).toBe('false');
    expect(off).not.toContain('data-testid="pop-ways"');
    expect(off).not.toContain('data-testid="pop-way-');
    expect(line(off, WORDS)).toBeNull();
    expect(line(off, 'Popup colours')).toBeNull();
    const on = renderWith({ config: { pushDiscount: { enabled: true }, emailDiscount: { enabled: false } } });
    expect(mainSwitch(on, 'pop-switch').getAttribute('aria-checked')).toBe('true');
    expect(on).toContain('data-testid="pop-way-pushDiscount"');
    expect(on).toContain('data-testid="pop-way-emailDiscount"');
    expect(fields(on, WORDS)).toContain('Heading');
  });

  // ── Tab count ──────────────────────────────────────────────────────────────

  test('ON: the 4 steps, the first one picked', () => {
    const html = renderWith({ config: { birthdayCapture: { popup: { enabled: true } } } });
    const steps = [...line(html, WORDS).querySelectorAll('[aria-label="Popup step"] button')];
    expect(steps.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false']);
  });

  test('ON: all four step names, in order', () => {
    const html = renderWith({ config: { birthdayCapture: { popup: { enabled: true } } } });
    const steps = [...line(html, WORDS).querySelectorAll('[aria-label="Popup step"] button')];
    expect(steps.map((b) => b.textContent)).toEqual(['Discount box', 'Subscribed', 'Offer unlocked', 'Birthday step']);
  });

  test('a step with the seller\'s own words has a mark, so they can find it again', () => {
    const html = renderWith({ config: { popupCopy: { subscribedTitle: 'Welcome in!' } } });
    const marked = [...line(html, WORDS).querySelectorAll('[aria-label="Popup step"] button')].filter((b) => b.querySelector('[role="img"]'));
    expect(marked.map((b) => b.textContent)).toEqual(['Subscribed']);
  });

  // ── Input counts ───────────────────────────────────────────────────────────

  test('Discount box step (wordingTab=0): the heading and exactly 2 fields of its own', () => {
    const html = renderWith({
      config: { birthdayCapture: { popup: { enabled: true } } },
      wordingTab: 0,
    });
    expect(fields(html, WORDS)).toEqual(['Heading', 'Email field', 'Button for an email only']);
  });

  test('Birthday step (wordingTab=3): exactly 5 fields', () => {
    const html = renderWith({
      config: { birthdayCapture: { popup: { enabled: true } } },
      wordingTab: 3,
    });
    expect(fields(html, WORDS)).toEqual(['Text', 'Button', 'Skip link', 'Title after saving', 'Text after saving']);
  });

  // ── Custom popupCopy values appear in rendered inputs ─────────────────────

  test('Custom emailPlaceholder value appears in its field and in the preview', () => {
    const html = renderWith({
      config: {
        birthdayCapture: { popup: { enabled: true } },
        popupCopy: { emailPlaceholder: 'Drop your e-mail here' },
      },
      wordingTab: 0,
    });
    expect(setting(html, WORDS)).toContain('value="Drop your e-mail here"');
    expect(seen(html)).toContain('Drop your e-mail here');
  });

  test('Custom bdButton value appears in its field and in the preview of the birthday step', () => {
    const html = renderWith({
      config: {
        birthdayCapture: { popup: { enabled: true } },
        popupCopy: { bdButton: 'Claim my birthday gift' },
      },
      wordingTab: 3,
    });
    expect(setting(html, WORDS)).toContain('value="Claim my birthday gift"');
    expect(seen(html)).toContain('>Claim my birthday gift<');
  });

  // ── buildPayload keeps popupCopy when switch is OFF ────────────────────────

  test('buildPayload sends popupCopy unconditionally (source check)', () => {
    const bpStart = DISCOUNTS_SRC.indexOf('function buildPayload(config)');
    expect(bpStart).toBeGreaterThan(0);
    const retIdx  = DISCOUNTS_SRC.indexOf('return out;', bpStart);
    const bpEnd   = DISCOUNTS_SRC.indexOf('}', retIdx) + 1;
    const bpBody  = DISCOUNTS_SRC.slice(bpStart, bpEnd);
    const pcIdx   = bpBody.indexOf('out.popupCopy = {}');
    const gateIdx = bpBody.indexOf('popup?.enabled');
    // popupCopy must be set; if a popup.enabled gate exists it must come after
    expect(pcIdx).toBeGreaterThan(0);
    expect(gateIdx < 0 || pcIdx < gateIdx).toBe(true);
  });

  // ── Preview captureButton: transparent background (regression for Item 1) ──

  test('captureButton preview has transparent background (not accent-tinted)', () => {
    const html = renderWith({
      config: { birthdayCapture: { popup: { enabled: true } } },
      wordingTab: 0,
    });
    const previewSlice = seen(html);
    expect(previewSlice).toContain('Get my offer');

    // Fix applied: background must be 'transparent'
    expect(previewSlice).toContain('background:transparent');
    // Old tint (accent + '22' = 8-char hex like #4f46e522) must not appear
    expect(previewSlice).not.toMatch(/background:#[0-9a-f]{6}22/i);
  });

  test('captureButton preview has 2px solid accent border (not 1px opacity border)', () => {
    const html = renderWith({
      config: { birthdayCapture: { popup: { enabled: true } } },
      wordingTab: 0,
    });
    expect(seen(html)).toMatch(/border:2px solid #4f46e5[^>]*>Get my offer</);
  });

  // Offer unlocked preview uses fgText (not accent) for title — Item 1 fix
  test('Offer unlocked title uses fgText colour (not accent)', () => {
    const html = renderWith({
      config: { birthdayCapture: { popup: { enabled: true } } },
      wordingTab: 2,
    });
    // On light bg (default), fgText = #111827; accent = #4f46e5
    const title = seen(html).match(/<div style="([^"]*)">15% OFF Unlocked!</);
    expect(title).not.toBeNull();
    expect(title[1]).toContain('color:#111827');
    expect(title[1]).not.toContain('color:#4f46e5');
  });

  test('{pct} and {days} are filled in on the Offer unlocked step', () => {
    const html = renderWith({
      config: { emailDiscount: { enabled: true, percentage: 12, expiryDays: 4 }, popupCopy: { unlockedTitle: '{pct}% for you', unlockedSub: 'Only {days} days' } },
      wordingTab: 2,
    });
    expect(seen(html)).toContain('12% for you');
    expect(seen(html)).toContain('Only 4 days');
    expect(seen(html)).not.toMatch(/\{pct\}|\{days\}/);
  });
});

// ── OFF-state panel tests ─────────────────────────────────────────────────────
// The popup words stay editable whatever popup.enabled is.

describe('Discounts wording panel — birthday step off (Phase 33: real look, a small note)', () => {

  test('the popup words have the same name whether the birthday step is on or off', () => {
    expect(line(renderWith({ config: {} }), WORDS)).not.toBeNull();
    expect(line(renderWith({ config: { birthdayCapture: { popup: { enabled: true } } } }), WORDS)).not.toBeNull();
  });

  test('off: the birthday step says it is off and where to turn it on; no cover note or pill', () => {
    const html = renderWith({ config: {}, wordingTab: 3 });
    expect(setting(html, WORDS)).toContain('This step is off.');
    expect(setting(html, WORDS)).toContain('Turn it on in Birthday gift');
    expect(html).not.toContain('The Entry popup is off');
    expect(html).not.toContain('Entry popup is off');
    expect(html).not.toContain('Always visible, so you can see how it looks.');
  });

  test('on: no such note', () => {
    const html = renderWith({ config: { birthdayCapture: { popup: { enabled: true } } }, wordingTab: 3 });
    expect(setting(html, WORDS)).toContain('Skip link');
    expect(html).not.toContain('This step is off.');
  });

  test('off: preview is not dimmed', () => {
    const html = renderWith({ config: {} });
    expect(html).not.toContain('opacity:0.55');
    expect(seen(html)).toContain('linear-gradient(90deg,#4f46e5,#4f46e588,transparent)');
  });

  test('off: the words and the colours can both be opened, and nothing in them is locked', () => {
    const html = renderWith({ config: {} });
    for (const name of [WORDS, 'Popup colours']) {
      expect(line(html, name).querySelector('button.lo-nm').getAttribute('aria-expanded')).toBe(String(name === WORDS));
      expect(line(html, name).querySelectorAll('input:disabled, button:disabled, fieldset:disabled')).toHaveLength(0);
    }
    expect(fields(html, WORDS)).toHaveLength(3);
  });

  test('off: popupCopy in config reaches the inputs', () => {
    const html = renderWith({ config: { popupCopy: { captureButton: 'My custom capture text' } } });
    expect(setting(html, WORDS)).toContain('value="My custom capture text"');
  });
});

// ── Method 3 (post-order birthday ask) tests ──────────────────────────────────

describe('Discounts — Method 3 (post-order birthday ask)', () => {
  beforeAll(() => { _ctrl.tab = 'birthday'; });
  afterAll(() => { _ctrl.tab = 'popup'; });

  // ── Row always present ───────────────────────────────────────────────────────

  test('main switch off → no ways and no gift; on → the 5 ways', () => {
    const off = renderWith({ config: { birthdayDiscount: { enabled: false } } });
    expect(mainSwitch(off, 'bd-collect-switch').getAttribute('role')).toBe('switch');
    expect(mainSwitch(off, 'bd-collect-switch').getAttribute('aria-checked')).toBe('false');
    expect(panel(off, 'birthday').textContent).toContain('Birthday gift is off');
    expect(off).not.toContain(AFTER_ORDER);
    const on = renderWith({ config: { birthdayCapture: { banner: { enabled: true } } } });
    expect(mainSwitch(on, 'bd-collect-switch').getAttribute('aria-checked')).toBe('true');
    for (const way of ['Sign-in and registration form', 'Entry popup', AFTER_ORDER, BOX, 'Top announcement banner']) {
      expect(line(on, way)).not.toBeNull();
    }
  });

  test('the switch is off when the way is off', () => {
    const html = renderWith({ config: { birthdayCapture: { banner: { enabled: true } } } });
    const sw = line(html, AFTER_ORDER).querySelector('[role="switch"]');
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(sw.className).toBe('lo-sw');
  });

  // Phase 69: every switch in the admin is the same green when on.
  test('the switch is on, and green (#29845A), when the way is on', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
    });
    const sw = line(html, AFTER_ORDER).querySelector('[role="switch"]');
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(sw.className).toBe('lo-sw on');
    const look = fs.readFileSync(path.resolve(__dirname, '../../frontend/app/admin/look/styles.js'), 'utf8');
    expect(look).toMatch(/\.lo-sw\.on\{background:#29845A/);
  });

  // ── OFF state panel ──────────────────────────────────────────────────────────

  // Phase 79: the switch shows on/off (no "Off" chip) and the details open only when the way is on.
  test('OFF: no "Off" chip and no details; the row still shows when the main switch is on', () => {
    const html = renderWith({ config: { birthdayCapture: { banner: { enabled: true } } } });
    const row = line(html, AFTER_ORDER);
    expect(row.textContent).toBe(AFTER_ORDER);
    expect(row.querySelectorAll('input')).toHaveLength(0);
  });

  test('ON: no chip on the row', () => {
    const html = renderWith({ config: { birthdayCapture: { postOrder: { enabled: true } } } });
    expect(setting(html, AFTER_ORDER)).not.toContain('Off on your store');
    expect(line(html, AFTER_ORDER).querySelector('.lo-ch')).toBeNull();
  });

  // ── ON state — Wording view ──────────────────────────────────────────────────

  test('ON (poView=0): Words is picked and the 5 copy fields are there', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 0,
    });
    expect(chosen(html, AFTER_ORDER, 'What to change')).toEqual(['Words']);
    // pitch, button, skip, saved, error
    expect(fields(html, AFTER_ORDER)).toEqual(['Question', 'Save button', 'Skip link', 'After saving', 'Date missing']);
  });

  test('ON (poView=0): "{pct}" helper text is present', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 0,
    });
    expect(setting(html, AFTER_ORDER)).toContain('{pct} is the discount');
  });

  test('ON (poView=0): "Reset wording" is there once something is written', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true, copy: { button: 'Save it' } } } },
      poView: 0,
    });
    expect(setting(html, AFTER_ORDER)).toContain('>Reset wording<');
  });

  test('ON (poView=0): custom pitch value appears in input', () => {
    const html = renderWith({
      config: {
        birthdayCapture: {
          postOrder: {
            enabled: true,
            copy: { pitch: 'Get {pct}% off on your big day!' },
          },
        },
      },
      poView: 0,
    });
    expect(setting(html, AFTER_ORDER)).toContain('value="Get {pct}% off on your big day!"');
  });

  test('ON (poView=0): pitch text substitutes {pct} with birthdayDiscount.percentage in preview', () => {
    const html = renderWith({
      config: {
        birthdayCapture: { postOrder: { enabled: true, copy: { pitch: 'Take {pct}% off on the day' } } },
        birthdayDiscount: { percentage: 20 },
      },
      poView: 0,
    });
    // Preview renders pitch with {pct} → 20
    expect(seen(html)).toContain('Take 20% off on the day');
    expect(seen(html)).not.toContain('{pct}');
  });

  // ── ON state — Colours view ──────────────────────────────────────────────────

  test('ON (poView=1): Colours view shows "Accent colour" label', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 1,
    });
    expect(setting(html, AFTER_ORDER)).toContain('Accent colour');
  });

  test('ON (poView=1): Colours view shows "Button text" mode row', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 1,
    });
    expect(setting(html, AFTER_ORDER)).toContain('Button text');
  });

  test('ON (poView=1): Colours view shows "Block background" label', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 1,
    });
    expect(setting(html, AFTER_ORDER)).toContain('Block background');
  });

  test('ON (poView=1): custom accentColor is reflected in preview', () => {
    const html = renderWith({
      config: {
        birthdayCapture: {
          postOrder: {
            enabled: true,
            accentColor: '#E11D48',
          },
        },
      },
      poView: 1,
    });
    // Preview button background uses the custom accent
    expect(seen(html)).toContain('background:#E11D48');
  });

  // ── Colours view: active mode button marked ──────────────────────────────────

  test('ON (poView=1): buttonTextMode=auto → Auto is the chosen one', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 1,
    });
    expect(chosen(html, AFTER_ORDER, 'Button text')).toContain('Auto');
    expect(chosen(html, AFTER_ORDER, 'Button text')).not.toContain('White');
  });

  test('ON (poView=1): buttonTextMode=white → White is the chosen one, Auto is not', () => {
    const html = renderWith({
      config: {
        birthdayCapture: {
          postOrder: { enabled: true, buttonTextMode: 'white' },
        },
      },
      poView: 1,
    });
    expect(chosen(html, AFTER_ORDER, 'Button text')).toContain('White');
    expect(chosen(html, AFTER_ORDER, 'Button text')).not.toContain('Auto');
  });

  test('ON (poView=1): textMode=auto → Auto is the chosen text colour', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 1,
    });
    expect(chosen(html, AFTER_ORDER, 'Text colour')).toContain('Auto');
    expect(chosen(html, AFTER_ORDER, 'Text colour')).not.toContain('Dark');
  });

  // ── Colours view: background presets ────────────────────────────────────────

  test('ON (poView=1): background presets include None + 4 colour swatches', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 1,
    });
    const slice = setting(html, AFTER_ORDER);
    // PO_BG_PRESETS: Cream, Pale blue, Smoke, Navy — plus the None button
    expect(slice).toContain('>None<');
    expect(slice).toContain('#FFF7ED'); // Cream
    expect(slice).toContain('#EEF2FF'); // Pale blue
    expect(slice).toContain('#F3F4F6'); // Smoke
    expect(slice).toContain('#0F172A'); // Navy
  });

  // ── Colours view: contrast warning ──────────────────────────────────────────

  test('ON (poView=1): Low contrast warning shown for gold accent + white text', () => {
    const html = renderWith({
      config: {
        birthdayCapture: {
          postOrder: {
            enabled: true,
            accentColor: '#F5C542',
            buttonTextMode: 'white',
          },
        },
      },
      poView: 1,
    });
    expect(setting(html, AFTER_ORDER)).toContain('Low contrast: the button text is hard to read on this colour.');
  });

  test('ON (poView=1): no contrast warning for default colours', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 1,
    });
    expect(setting(html, AFTER_ORDER)).toContain('Accent colour');
    expect(setting(html, AFTER_ORDER)).not.toContain('Low contrast');
  });

  // ── Wording view: counter format and Reset button ───────────────────────────

  test('ON (poView=0): the pitch takes 120 characters; the count shows when it gets near', () => {
    const withPitch = (n) => renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true, copy: { pitch: 'x'.repeat(n) } } } },
      poView: 0,
    });
    expect(line(withPitch(0), AFTER_ORDER).querySelector('input').getAttribute('maxlength')).toBe('120');
    expect(setting(withPitch(0), AFTER_ORDER)).not.toContain('of 120');
    expect(setting(withPitch(100), AFTER_ORDER)).toContain('100 of 120');
  });

  test('ON (poView=0): nothing to reset while the copy is empty', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true, copy: { button: '  ' } } } },
      poView: 0,
    });
    expect(setting(html, AFTER_ORDER)).toContain('Save button');
    expect(html).not.toContain('Reset wording');
  });

  // ── Default preview: #4f46e5 button with white text ─────────────────────────

  test('ON (poPreviewState=0): default preview shows #4f46e5 button with #FFFFFF text', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 0,
      poPreviewState: 0,
    });
    const slice = seen(html);
    // Default poColors is null (all defaults) → previewAccent=#4f46e5, previewBtnFg=#FFFFFF
    expect(slice).toContain('background:#4f46e5');
    expect(slice).toContain('color:#FFFFFF');
  });

  // ── Preview state 1: Missing date (red border + error text) ─────────────────

  test('ON (poPreviewState=1): month/day inputs have red border #dc2626', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 0,
      poPreviewState: 1,
    });
    const slice = seen(html);
    // PreviewBlock for state=1 renders Month/Day divs with border:1.5px solid #dc2626
    expect(slice).toContain('#dc2626');
  });

  test('ON (poPreviewState=1): default error text is shown', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 0,
      poPreviewState: 1,
    });
    const slice = seen(html);
    expect(slice).toContain('Please pick a month and day.');
  });

  // ── Preview state 2: After saving (green text + saved message) ──────────────

  test('ON (poPreviewState=2): saved message uses green (#16a34a)', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 0,
      poPreviewState: 2,
    });
    const slice = seen(html);
    expect(slice).toContain('#16a34a');
  });

  test('ON (poPreviewState=2): default saved text contains "Birthday saved!"', () => {
    const html = renderWith({
      config: { birthdayCapture: { postOrder: { enabled: true } } },
      poView: 0,
      poPreviewState: 2,
    });
    const slice = seen(html);
    expect(slice).toContain('Birthday saved!');
  });
});

// ── Discounts — Method 4 (product-page birthday box) ────────────────────────
// State slots 11-13 added for this panel (see makeStates update above).

describe('Discounts — Method 4 (product-page birthday box)', () => {
  beforeAll(() => { _ctrl.tab = 'birthday'; });
  afterAll(() => { _ctrl.tab = 'popup'; });
  // The box's line with its fields; what the shopper sees is seen(html).
  const ppSlice = (html) => setting(html, BOX);

  test('product page box row is rendered in the birthday section', () => {
    const html = renderWith({ config: { birthdayCapture: { banner: { enabled: true } } } });
    expect(panel(html, 'birthday').textContent).toContain(BOX);
  });

  test('product page box row has a New badge', () => {
    const html = renderWith({ config: { birthdayCapture: { banner: { enabled: true } } } });
    expect(line(html, BOX).querySelector('.lo-ch').textContent).toBe('New');
  });

  test('ON: setup heading "Add the box to your product page" shown (the box still has to be placed in the theme)', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
    });
    const slice = ppSlice(html);
    expect(slice).toContain('Add the box to your product page');
    expect(slice).not.toContain('Product page box is off');
  });

  test('ON: setup steps shown; OFF: no details', () => {
    const html = renderWith({ config: { birthdayCapture: { productPage: { enabled: true } } } });
    const slice = ppSlice(html);
    expect(ppSlice(renderWith({ config: { birthdayCapture: { banner: { enabled: true } } } }))).not.toContain('Add the box to your product page');
    expect(slice).toContain('Add to product page');
    expect(slice).toContain('Birthday box');
  });

  test('ON: Horizon note shown with the setup card', () => {
    const html = renderWith({ config: { birthdayCapture: { productPage: { enabled: true } } } });
    const slice = ppSlice(html);
    expect(slice).toContain('Horizon');
  });

  test('ON: preview tabs include Closed, Ask, Email error, Date error, After saving', () => {
    const html = renderWith({ config: { birthdayCapture: { productPage: { enabled: true } } } });
    const slice = seen(html);
    expect(slice).toContain('Closed');
    expect(slice).toContain('Ask');
    expect(slice).toContain('Email error');
    expect(slice).toContain('Date error');
    expect(slice).toContain('After saving');
  });

  test('ON (ppView=0): 11 wording fields rendered', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 0,
    });
    // unlockTitle, openButton, heading, sub, emailPlaceholder, consent, button, skip, saved, error, emailError
    expect(fields(html, BOX)).toEqual([
      'Title while closed', 'Open button', 'Heading', 'Text', 'Email field', 'Tick box', 'Save button', 'Skip link', 'After saving', 'Date missing', 'Email wrong',
    ]);
  });

  test('ON (ppView=0): "Reset wording" is there once something is written, not before', () => {
    const withCopy = (copy) => ppSlice(renderWith({ config: { birthdayCapture: { productPage: { enabled: true, copy } } }, ppView: 0 }));
    expect(withCopy({ heading: 'Your day!' })).toContain('>Reset wording<');
    expect(withCopy({})).toContain('Title while closed');
    expect(withCopy({})).not.toContain('Reset wording');
  });

  test('ON (ppView=0): token note shown', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 0,
    });
    const slice = ppSlice(html);
    expect(slice).toContain('{pct} is the discount');
    expect(slice).toContain('{days} is how many days before');
  });

  test('ON (ppView=0): the heading takes 60 characters; the count shows when it gets near', () => {
    const withHeading = (n) => renderWith({ config: { birthdayCapture: { productPage: { enabled: true, copy: { heading: 'x'.repeat(n) } } } }, ppView: 0 });
    expect(line(withHeading(0), BOX).querySelectorAll('input')[2].getAttribute('maxlength')).toBe('60');
    expect(ppSlice(withHeading(0))).not.toContain('of 60');
    expect(ppSlice(withHeading(55))).toContain('55 of 60');
  });

  test('ON (ppView=1): accent colour row present', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 1,
    });
    const slice = ppSlice(html);
    expect(slice).toContain('Accent colour');
  });

  test('ON (ppView=1): button text mode row with Auto/White/Dark', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 1,
    });
    const slice = ppSlice(html);
    expect(slice).toContain('Button text');
    expect(slice).toContain('Auto');
    expect(slice).toContain('White');
    expect(slice).toContain('Dark');
  });

  test('ON (ppView=1): box background row with White empty option', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 1,
    });
    const none = line(html, BOX).querySelector('[role="group"][aria-label="Box background"] button');
    expect(none.textContent).toBe('White');
    expect(none.getAttribute('aria-pressed')).toBe('true');
  });

  test('ON (ppView=1): text colour row present', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 1,
    });
    expect(ppSlice(html)).toContain('Text colour');
  });

  // g. Component test: config with productPage toggled on → buildPayload produces enabled:true
  test('g. buildPayload called with productPage.enabled=true state → payload.birthdayCapture.productPage.enabled is true', () => {
    const { buildPayload } = require('../../frontend/app/admin/screens/Discounts');
    const states = makeStates({ config: { birthdayCapture: { productPage: { enabled: true } } } });
    const config = states[0];
    const payload = buildPayload(config);
    expect(payload.birthdayCapture.productPage.enabled).toBe(true);
  });

  // f. Parity test: every productPage copy field is serialised by buildPayload
  test('f. buildPayload serialises all 11 productPage copy fields', () => {
    const { buildPayload } = require('../../frontend/app/admin/screens/Discounts');
    const allFields = ['heading','sub','emailPlaceholder','consent','button','skip','saved','error','emailError','unlockTitle','openButton'];
    const copy = Object.fromEntries(allFields.map(k => [k, 'val_' + k]));
    const config = { birthdayCapture: { productPage: { enabled: true, copy } } };
    const payload = buildPayload(config);
    const pc = payload.birthdayCapture.productPage.copy;
    for (const k of allFields) {
      expect(pc[k]).toBeDefined();
    }
  });

  test('ON (ppView=1): low button contrast warning for gold accent + white text', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true, accentColor: '#F5C542', buttonTextMode: 'white' } } },
      ppView: 1,
    });
    expect(ppSlice(html)).toContain('Low contrast: the button text is hard to read on this colour.');
  });

  test('ON (ppView=1): low text contrast warning for white text on light bg', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true, bgColor: '#ffffff', textMode: 'white' } } },
      ppView: 1,
    });
    expect(ppSlice(html)).toContain('Low contrast: the text is hard to read on this background.');
  });

  test('ON (ppView=1): no contrast warnings for default colours', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 1,
    });
    const slice = ppSlice(html);
    expect(slice).toContain('Accent colour');
    expect(slice).not.toContain('Low contrast');
  });

  test('ON (ppPreviewState=-1): Closed teaser shows unlock title default in preview', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 0,
      ppPreviewState: -1,
    });
    const slice = seen(html);
    expect(slice).toContain('Unlock 15% off your birthday gift');
    expect(slice).toContain('Open my gift');
  });

  test('ON (ppPreviewState=0): default heading shown in preview', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 0,
      ppPreviewState: 0,
    });
    const slice = seen(html);
    expect(slice).toContain('off on your birthday');
  });

  test('ON (ppPreviewState=1): email error shown in preview', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 0,
      ppPreviewState: 1,
    });
    const slice = seen(html);
    expect(slice).toContain('valid email');
  });

  test('ON (ppPreviewState=2): date error shown in preview', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 0,
      ppPreviewState: 2,
    });
    const slice = seen(html);
    expect(slice).toContain('month and day');
  });

  test('ON (ppPreviewState=3): saved message shown in preview', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 0,
      ppPreviewState: 3,
    });
    const slice = seen(html);
    expect(slice).toContain('Your gift will arrive');
  });

  test('ON (ppPreviewState=3): stub notch mask absent in saved state', () => {
    const html = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true } } },
      ppView: 0,
      ppPreviewState: 3,
    });
    const slice = seen(html);
    // In states 0-2, stubStyle has border-radius:16px 16px 0 0 (top-rounded ticket stub).
    // In state 3 we return a flat success card — no ticket stub, so that specific value is absent.
    expect(slice).toContain('Your gift will arrive');
    expect(slice).not.toContain('border-radius:16px 16px 0 0');
  });

  test('board-10 defaults: preview fallbacks match exact strings (bdPct=15, bdLead=3)', () => {
    // Render with enabled productPage, empty copy, bdPct=15 bdLead=3 (config defaults)
    const html = renderWith({
      config: {
        birthdayCapture: { productPage: { enabled: true, copy: {} } },
        birthdayDiscount: { percentage: 15, leadDays: 3 },
      },
      ppView: 0,
      ppPreviewState: 0,
    });
    const slice = seen(html);
    // These must stay in sync with backend/routes/proxy.js tok() defaults and
    // extensions/cartncodform-embed/assets/ccf-bday-product.js fallbacks.
    expect(slice).toContain('Get 15% off on your birthday');
    expect(slice).toContain('email you a gift 3 days before.');
    expect(slice).toContain('Your email');
    expect(slice).toContain('Email me my birthday offer');
    expect(slice).toContain('Save my birthday');
    expect(slice).toContain('No thanks');
  });

  test('board-10 defaults: saved/error/emailError preview fallbacks match exact strings', () => {
    const html3 = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true, copy: {} } } },
      ppView: 0, ppPreviewState: 3,
    });
    expect(seen(html3)).toContain('Thanks! Your gift will arrive before your birthday.');

    const html2 = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true, copy: {} } } },
      ppView: 0, ppPreviewState: 2,
    });
    expect(seen(html2)).toContain('Please select a month and day.');

    const html1 = renderWith({
      config: { birthdayCapture: { productPage: { enabled: true, copy: {} } } },
      ppView: 0, ppPreviewState: 1,
    });
    expect(seen(html1)).toContain('Enter a valid email and tick the box.');
  });

  test('Method 3 (post-order) still renders when product-page is also enabled', () => {
    const html = renderWith({
      config: {
        birthdayCapture: {
          postOrder: { enabled: true },
          productPage: { enabled: true },
        },
      },
    });
    expect(fields(html, AFTER_ORDER)).toHaveLength(5);
    expect(fields(html, BOX)).toHaveLength(11);
  });
});
