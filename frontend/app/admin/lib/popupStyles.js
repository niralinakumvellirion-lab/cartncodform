// Popup style registry — the single source of truth for what each style
// IS (id, name, description, which existing layout it wraps, which base
// fields it uses, its own extra fields and their defaults). Settings.jsx's
// Popup Style section and live preview both read this file; the storefront
// (push-notifications.liquid) has its own mirrored render implementation
// per style (no shared runtime between a Next.js admin and a vanilla-JS
// theme app embed — see audits/popup-style-audit-before.txt item 8), kept
// in sync by convention/checklist rather than shared code, same as the
// pre-existing `layout` field already is today.
//
// Round 1: classic, flash_sale, gift_reveal.
// Round 2 (mobile-specific styles, see audits/mobile-popup-styles-
// proposal.txt and -after.txt): bottom_sheet, top_bar, story_card —
// (full_takeover was removed; an old saved id resolves to classic) — each carries `mobileOnly: true` (see resolveStyleId below).
//
// To ADD a style: append one entry below with a unique `id`, then add a
// matching case to renderStylePreview()/buildStyleCardThumbnail() in
// Settings.jsx and a matching render branch in ccf-push.js, plus the same
// id in backend/utils/popupStyles.js's STYLE_IDS/STYLE_EXTRA_FIELDS and in
// Store.js's popup.styleId/mobilePopup.styleId enum arrays. If the style is
// device-restricted, set `mobileOnly: true` here AND mirror the same
// restriction in ccf-push.js's ccfResolveStyle() — there is no shared
// runtime between the two, so this is a manual-parity requirement like
// every other per-style value.
// To REMOVE a style: delete its entry here, its two render branches, and
// its backend id — do NOT delete the id from the Store.js enum retroactively
// for shops that already saved it (that would break their save until they
// re-pick a style); instead have the renderers fall back to Classic for an
// id no longer in this registry, exactly like an unrecognized/legacy id.

export const STYLE_ORDER = [
  'classic', 'flash_sale', 'gift_reveal',
  'bottom_sheet', 'top_bar', 'story_card',
  'spotlight', 'noir', 'color_block',
  // Phase 107
  'gift_box', 'reward_card', 'coupon_sheet',
  // Phase 108
  'offer_clean', 'offer_gift', 'offer_sheet', 'offer_coupon', 'offer_header', 'offer_editorial', 'offer_mint', 'offer_side',
];

// Style ids that only ever render on mobile — desktop's gallery hides
// these cards entirely (see Settings.jsx's GALLERY_CARDS filter), and
// resolveStyleId() below is the defensive fallback for every other path
// (a stale desktop styleId from before this style existed, a direct API
// write, admin preview, etc.) so one is never rendered with device:
// 'desktop'. ccf-push.js's ccfResolveStyle() mirrors this same list.
export const MOBILE_ONLY_STYLE_IDS = ['bottom_sheet', 'top_bar', 'story_card', 'coupon_sheet', 'offer_sheet'];

// Phase 108h: one "Button effect" choice shared by every "Unlock offer" style.
// Phase 108o: corner radius of the card (empty = the style's own).
const CORNER_RADIUS_FIELD = { key: 'cornerRadius', type: 'radius', label: 'Corner radius', default: null };
const BUTTON_EFFECT_FIELD = {
  key: 'buttonEffect',
  type: 'select',
  label: 'Button effect',
  options: [
    { value: 'style', label: "Style's own" },
    { value: 'none', label: 'None' },
    // Phase 108q: no separate "Shine" — it is the style's own effect.
    { value: 'ring', label: 'Pulse ring' },
    { value: 'bounce', label: 'Bounce' },
    { value: 'wiggle', label: 'Wiggle' },
  ],
  default: 'style',
};
// Phase 108p: every "Unlock offer" detail is the seller's. Shared rows
// first come after each style's own rows (see offerExtra below).
const OFFER_SHARED_FIELDS = [
  // Phase 108s: the seller's discount moving round the border.
  { key: 'ofBorder', type: 'select', label: 'Discount on border', default: 'text',
    options: [{ value: 'text', label: 'Moving offer text' }, { value: 'ticker', label: 'Ticker bands' },
      { value: 'runner', label: 'Light runner + badge' }, { value: 'off', label: 'Off' }] },
  { key: 'ofBorderText', type: 'text', label: 'Border words (empty = your offer)', default: '', maxLength: 80 },
  // Phase 108w: border band colour + the moving words' colour (empty = automatic).
  { key: 'ofBorderColor', type: 'color', label: 'Border colour', default: '' },
  { key: 'ofBorderTextColor', type: 'color', label: 'Border text colour', default: '', autoInk: 'ofBorderColor' },
  // Phase 108x: slowly turning sunburst rays behind the popup (seller's choice).
  { key: 'ofBgEffect', type: 'select', label: 'Background behind popup', default: 'off',
    options: [{ value: 'off', label: 'Plain dark' }, { value: 'rays', label: 'Sunburst rays' }] },
  // Phase 108z3: the seller controls the sunburst (shown only with rays on).
  { key: 'ofRaysColor', type: 'color', label: 'Ray colour', default: '#ffffff', showWhen: { ofBgEffect: 'rays' } },
  // Phase 108z6: the other rays (the ones between) — seller picks both.
  { key: 'ofRaysColor2', type: 'color', label: 'Second ray colour', default: '#000000', showWhen: { ofBgEffect: 'rays' } },
  { key: 'ofRaysStrength', type: 'select', label: 'Ray strength', default: 'auto', showWhen: { ofBgEffect: 'rays' },
    options: [{ value: 'auto', label: 'Automatic (softer on phones)' }, { value: 'soft', label: 'Soft' },
      { value: 'medium', label: 'Medium' }, { value: 'strong', label: 'Strong' }] },
  { key: 'ofRaysCount', type: 'select', label: 'Number of rays', default: '18', showWhen: { ofBgEffect: 'rays' },
    options: [{ value: '12', label: 'Few (12)' }, { value: '18', label: 'Normal (18)' }, { value: '24', label: 'Many (24)' }] },
  { key: 'ofRaysSpeed', type: 'select', label: 'Ray turning speed', default: 'medium', showWhen: { ofBgEffect: 'rays' },
    options: [{ value: 'off', label: 'Still' }, { value: 'slow', label: 'Slow' },
      { value: 'medium', label: 'Medium' }, { value: 'fast', label: 'Fast' }] },
  { key: 'ofButtonText', type: 'text', label: 'Button text', default: 'Get my offer', maxLength: 30 },
  // Phase 108z: button text colour (empty = white or dark, whichever reads on the button).
  { key: 'ofButtonTextColor', type: 'color', label: 'Button text colour', default: '', autoInk: '_buttonColour' },
  { key: 'ofButtonShape', type: 'select', label: 'Button shape', default: 'rounded',
    options: [{ value: 'square', label: 'Square' }, { value: 'rounded', label: 'Rounded' }, { value: 'pill', label: 'Pill' }] },
  BUTTON_EFFECT_FIELD,
  CORNER_RADIUS_FIELD,
  { key: 'ofEmailLabel', type: 'text', label: 'Email box text', default: 'Email', maxLength: 30 },
  { key: 'ofPhoneLabel', type: 'text', label: 'Phone box text', default: 'Contact no', maxLength: 30 },
  { key: 'ofWaLabel', type: 'text', label: 'WhatsApp line', default: 'This is my WhatsApp no', maxLength: 40 },
  { key: 'ofFieldIcons', type: 'boolean', label: 'Icons in boxes', default: true },
];
const TITLE_BAR_FIELD = { key: 'ofTitleBar', type: 'boolean', label: 'Line under title', default: true };
// Phase 109e: the shared rows, so the editor can show a style's own rows apart.
export const OFFER_SHARED_KEYS = [...OFFER_SHARED_FIELDS, TITLE_BAR_FIELD].map((f) => f.key);
export function offerFieldGroup(key) {
  if (OFFER_SHARED_KEYS.indexOf(key) === -1) return 'own';
  if (/^ofBorder/.test(key)) return 'border';
  if (/^ofBgEffect$|^ofRays/.test(key)) return 'background';
  if (/^ofButton/.test(key) || key === 'buttonEffect') return 'button';
  return 'form';
}
const offerExtra = (own, noTitleBar) => [...own, ...OFFER_SHARED_FIELDS, ...(noTitleBar ? [] : [TITLE_BAR_FIELD])];
const OFFER_DEFAULTS = { ofBorder: 'text', buttonEffect: 'style', ofButtonShape: 'rounded', ofFieldIcons: true, ofTitleBar: true };
const COLOR_FIELD = (key, label, def) => ({ key, type: 'color', label, default: def });
const ONOFF = (key, label) => ({ key, type: 'boolean', label, default: true });
export const POPUP_STYLES = {
  classic: {
    id: 'classic',
    name: 'Classic',
    shortDescription: "Today's default look. Full control over layout.",
    bestFor: 'Any shop — pick Split or Card yourself.',
    // null = not forced; Classic keeps using popup.layout / mobilePopup.layout
    // exactly as the existing Layout picker already sets it.
    layoutType: null,
    supportedFields: [
      'layout', 'headline', 'subtext', 'brandName', 'imageUrl',
      'imagePosition', 'accentColor', 'bgColor', 'textColor', 'fontFamily',
      'borderRadius', 'allowText', 'denyText', 'ctaStyle', 'position',
      'showOverlay',
    ],
    extraFields: [],
    defaultValues: {},
  },

  flash_sale: {
    id: 'flash_sale',
    name: 'Flash Sale',
    shortDescription: 'Dark, high-contrast card built for a time-boxed offer.',
    bestFor: 'Limited-time promotions, restock drops, seasonal sales.',
    layoutType: 'card',
    supportedFields: [
      'headline', 'subtext', 'brandName', 'imageUrl', 'imagePosition',
      'accentColor', 'fontFamily', 'borderRadius',
      'allowText', 'denyText', 'ctaStyle',
    ],
    extraFields: [
      {
        key: 'countdownSource',
        type: 'select',
        label: 'Countdown counts down to',
        helper: 'Never a fake per-visitor timer — only a real deadline.',
        options: [
          { value: 'discount_expiry', label: "The discount code's real expiry (shown after unlocking)" },
          { value: 'fixed_date', label: 'A specific end date & time' },
        ],
        default: 'discount_expiry',
      },
      {
        key: 'countdownEndsAt',
        type: 'datetime',
        label: 'Ends at',
        default: '',
        showWhen: { countdownSource: 'fixed_date' },
      },
      {
        key: 'badgeText',
        type: 'text',
        label: 'Badge text (optional)',
        maxLength: 24,
        default: '',
      },
    ],
    defaultValues: {
      countdownSource: 'discount_expiry',
      countdownEndsAt: '',
      badgeText: '',
    },
  },

  gift_reveal: {
    id: 'gift_reveal',
    name: 'Gift Reveal',
    shortDescription: 'Playful card with a bold, gift-styled code reveal.',
    bestFor: 'Casual/DTC brands that want a fun, low-pressure ask.',
    layoutType: 'card',
    defaultColors: { bgColor: '#fff7ed', textColor: '#111827' },
    supportedFields: [
      'headline', 'subtext', 'brandName', 'imageUrl', 'imagePosition',
      'accentColor', 'bgColor', 'textColor', 'fontFamily', 'borderRadius',
      'allowText', 'denyText', 'ctaStyle',
    ],
    extraFields: [
      {
        key: 'giftIconEnabled',
        type: 'boolean',
        label: 'Show a gift icon when no image is set',
        default: true,
      },
      {
        key: 'secondaryButtonStyle',
        type: 'select',
        label: 'Decline style',
        options: [
          { value: 'text-link', label: 'Text link (e.g. "No thanks")' },
          { value: 'pill', label: 'Full-width button' },
        ],
        default: 'text-link',
      },
      {
        key: 'codeChipEmphasis',
        type: 'boolean',
        label: 'Bigger, bolder code chip after unlocking',
        default: true,
      },
    ],
    defaultValues: {
      giftIconEnabled: true,
      secondaryButtonStyle: 'text-link',
      codeChipEmphasis: true,
    },
  },

  // --- Round 2: mobile-only styles (audits/mobile-popup-styles-
  // proposal.txt) — each is genuinely mobile-native geometry, not a
  // shrunk desktop layout, and is hidden from the Desktop tab's gallery.

  bottom_sheet: {
    id: 'bottom_sheet',
    name: 'Bottom Sheet',
    shortDescription: 'Slides up from the bottom edge, like a native app sheet.',
    bestFor: 'A familiar, one-thumb mobile interaction instead of a floating card.',
    mobileOnly: true,
    layoutType: 'card',
    supportedFields: [
      'headline', 'subtext', 'brandName', 'imageUrl', 'imagePosition',
      'accentColor', 'bgColor', 'textColor', 'fontFamily', 'borderRadius',
      'allowText', 'denyText', 'ctaStyle',
    ],
    extraFields: [
      {
        key: 'iconArtEnabled',
        type: 'boolean',
        label: 'Show an offer icon when no image is set',
        default: true,
      },
      {
        key: 'dragHandleEnabled',
        type: 'boolean',
        label: 'Show a drag handle bar',
        default: true,
      },
    ],
    defaultValues: {
      iconArtEnabled: true,
      dragHandleEnabled: true,
    },
  },

  top_bar: {
    id: 'top_bar',
    name: 'Top Bar',
    shortDescription: 'A slim bar pinned to the top of the screen.',
    bestFor: 'Low-friction, always-visible nudges that do not interrupt browsing.',
    mobileOnly: true,
    layoutType: 'bar',
    supportedFields: [
      'headline', 'accentColor', 'textColor', 'fontFamily',
      'allowText', 'ctaStyle',
    ],
    fieldLabels: { accentColor: 'Bar colour' },
    extraFields: [
      {
        key: 'arrowCta',
        type: 'boolean',
        label: 'Add a trailing arrow to the button text',
        default: false,
      },
    ],
    defaultValues: {
      arrowCta: false,
    },
  },

  story_card: {
    id: 'story_card',
    name: 'Story Card',
    shortDescription: 'A tall, full-bleed photo card — headline overlaid on the image.',
    bestFor: 'Shops with strong lifestyle/product photography who want an immersive ask.',
    mobileOnly: true,
    layoutType: 'card',
    supportedFields: [
      'headline', 'subtext', 'imageUrl', 'imagePosition',
      'accentColor', 'fontFamily',
      'allowText', 'denyText', 'ctaStyle',
    ],
    extraFields: [
      {
        key: 'scrimEnabled',
        type: 'boolean',
        label: 'Darken the bottom of the photo so text stays readable',
        default: true,
      },
    ],
    defaultValues: {
      scrimEnabled: true,
    },
  },

  // --- Round 3: professional styles (audits/pro-popup-styles-proposal.txt).
  // Both devices; mobile gets its own geometry in each builder. bgColor/
  // textColor/fontFamily stay merchant controls; `defaultColors` is the
  // style's own fallback when neither the mobile nor the desktop value is
  // set, and each tone/fieldTone select carries `presets` that WRITE
  // bgColor+textColor when picked (a shortcut, not a replacement).

  spotlight: {
    id: 'spotlight',
    name: 'Spotlight',
    shortDescription: 'A soft round shape floats over your page. No box, no hard edges.',
    bestFor: 'Brands with a lifestyle look who want the offer to feel like part of the page.',
    layoutType: 'card',
    defaultColors: { bgColor: '#fbf4e8', textColor: '#1c1917', accentColor: '#c2410c' },
    supportedFields: [
      'headline', 'subtext', 'brandName', 'imageUrl', 'imagePosition',
      'accentColor', 'bgColor', 'textColor', 'fontFamily',
      'allowText', 'denyText', 'ctaStyle',
    ],
    extraFields: [
      {
        key: 'spotlightTone', type: 'select', label: 'Colour preset',
        helper: 'Sets the background and text colours. You can still fine-tune them below.',
        options: [
          { value: 'cream', label: 'Cream' }, { value: 'blush', label: 'Blush' },
          { value: 'sage', label: 'Sage' }, { value: 'ink', label: 'Ink' },
        ],
        default: 'cream',
        presets: {
          cream: { bgColor: '#fbf4e8', textColor: '#1c1917' },
          blush: { bgColor: '#fbe4e6', textColor: '#3b1d22' },
          sage: { bgColor: '#e4eddc', textColor: '#1f2a1a' },
          ink: { bgColor: '#15171c', textColor: '#f4f4f5' },
        },
      },
      {
        key: 'shape', type: 'select', label: 'Shape (desktop)',
        options: [{ value: 'circle', label: 'Circle' }, { value: 'oval', label: 'Oval' }],
        default: 'circle',
      },
      { key: 'showSquiggle', type: 'boolean', label: 'Show a decorative squiggle', default: true },
      { key: 'badgeText', type: 'text', label: 'Eyebrow text (optional)', maxLength: 24, default: '' },
    ],
    defaultValues: { spotlightTone: 'cream', shape: 'circle', showSquiggle: true, badgeText: '' },
  },

  noir: {
    id: 'noir',
    name: 'Noir Split',
    shortDescription: 'Photo on one side, a dark calm panel on the other. Premium and quiet.',
    bestFor: 'Higher-priced or design-led shops that want a restrained, editorial ask.',
    layoutType: 'card',
    defaultColors: { bgColor: '#0f1115', textColor: '#f4f4f5', accentColor: '#9a6b1f' },
    supportedFields: [
      'headline', 'subtext', 'brandName', 'imageUrl', 'imagePosition',
      'accentColor', 'bgColor', 'textColor', 'fontFamily',
      'allowText', 'denyText', 'ctaStyle',
    ],
    extraFields: [
      {
        key: 'noirTone', type: 'select', label: 'Colour preset',
        helper: 'Sets the background and text colours. You can still fine-tune them below.',
        options: [
          { value: 'noir', label: 'Noir' }, { value: 'slate', label: 'Slate' },
          { value: 'plum', label: 'Plum' }, { value: 'forest', label: 'Forest' },
        ],
        default: 'noir',
        presets: {
          noir: { bgColor: '#0f1115', textColor: '#f4f4f5' },
          slate: { bgColor: '#1e293b', textColor: '#f1f5f9' },
          plum: { bgColor: '#2a1a2e', textColor: '#f5eef7' },
          forest: { bgColor: '#14261c', textColor: '#eef5f0' },
        },
      },
      {
        key: 'imageSide', type: 'select', label: 'Photo side (desktop)',
        options: [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }],
        default: 'left',
      },
      { key: 'badgeText', type: 'text', label: 'Eyebrow text (optional)', maxLength: 24, default: '' },
    ],
    defaultValues: { noirTone: 'noir', imageSide: 'left', badgeText: '' },
  },

  color_block: {
    id: 'color_block',
    name: 'Colour Block',
    shortDescription: 'A warm colour panel with a big offer number and a friendly decline link.',
    bestFor: 'Playful, food, beauty and gifting shops that want the discount to be the hero.',
    layoutType: 'card',
    defaultColors: { bgColor: '#f6e3c4', textColor: '#1c1917', accentColor: '#0f766e' },
    supportedFields: [
      'headline', 'subtext', 'brandName', 'imageUrl', 'imagePosition',
      'accentColor', 'bgColor', 'textColor', 'fontFamily',
      'allowText', 'denyText', 'ctaStyle',
    ],
    extraFields: [
      {
        key: 'fieldTone', type: 'select', label: 'Colour preset',
        helper: 'Sets the background and text colours. You can still fine-tune them below.',
        options: [
          { value: 'sand', label: 'Sand' }, { value: 'apricot', label: 'Apricot' },
          { value: 'blush', label: 'Blush' }, { value: 'mint', label: 'Mint' },
        ],
        default: 'sand',
        presets: {
          sand: { bgColor: '#f6e3c4', textColor: '#1c1917' },
          apricot: { bgColor: '#fbd5b0', textColor: '#2a1608' },
          blush: { bgColor: '#f9d3d8', textColor: '#2e1418' },
          mint: { bgColor: '#d5ecdd', textColor: '#0f2a1c' },
        },
      },
      {
        key: 'offerFigure', type: 'text', label: 'Offer figure (blank = your real discount %)',
        helper: 'Shown only while a discount is turned on. Never invented.',
        maxLength: 12, default: '',
      },
      { key: 'badgeText', type: 'text', label: 'Eyebrow text (optional)', maxLength: 24, default: '' },
      {
        key: 'countdownSource', type: 'select', label: 'Countdown (optional) counts down to',
        helper: 'Never a fake per-visitor timer, only a real deadline.',
        options: [
          { value: 'discount_expiry', label: 'No countdown before unlocking' },
          { value: 'fixed_date', label: 'A specific end date and time' },
        ],
        default: 'discount_expiry',
      },
      {
        key: 'countdownEndsAt', type: 'datetime', label: 'Ends at', default: '',
        showWhen: { countdownSource: 'fixed_date' },
      },
    ],
    defaultValues: {
      fieldTone: 'sand', offerFigure: '', badgeText: '',
      countdownSource: 'discount_expiry', countdownEndsAt: '',
    },
  },

  // --- Phase 107: offer-first styles ------------------------------------
  // Phase 108: the "Unlock offer" family — same details, eight looks.
  offer_clean: {
    id: 'offer_clean',
    name: 'Clean',
    family: 'offer',
    shortDescription: 'A crisp white card. Pops in, the button shines.',
    bestFor: 'Any shop. Simple and trusted.',
    layoutType: 'card',
    defaultColors: { bgColor: '#ffffff', textColor: '#111827', accentColor: '#111827' },
    supportedFields: ['headline', 'subtext', 'accentColor', 'bgColor', 'textColor', 'fontFamily'],
    extraFields: offerExtra([{ key: 'cleanShadow', type: 'select', label: 'Shadow', default: 'soft',
      options: [{ value: 'none', label: 'None' }, { value: 'soft', label: 'Soft' }, { value: 'strong', label: 'Strong' }] }]),
    defaultValues: { ...OFFER_DEFAULTS },
  },

  offer_gift: {
    id: 'offer_gift',
    name: 'Gift Box',
    family: 'offer',
    shortDescription: 'A navy band with confetti and a floating gift box.',
    bestFor: 'Gifting, festive sales, first-order offers.',
    layoutType: 'card',
    defaultColors: { bgColor: '#ffffff', textColor: '#111827', accentColor: '#e11d48' },
    supportedFields: ['headline', 'subtext', 'accentColor', 'bgColor', 'textColor', 'fontFamily'],
    extraFields: offerExtra([
      { key: 'giftIcon', type: 'icon', label: 'Gift icon', default: 'gift',
        options: [{ value: 'gift', label: 'Gift' }, { value: 'star', label: 'Star' }, { value: 'heart', label: 'Heart' },
          { value: 'tag', label: 'Tag' }, { value: 'percent', label: 'Percent' }, { value: 'crown', label: 'Crown' }] },
      COLOR_FIELD('giftBand', 'Banner colour', '#2e2873'),
      ONOFF('giftConfetti', 'Falling confetti'),
    ]),
    defaultValues: { ...OFFER_DEFAULTS },
  },

  offer_sheet: {
    id: 'offer_sheet',
    name: 'Bottom Sheet',
    mobileOnly: true,
    family: 'offer',
    shortDescription: 'Slides up from the bottom of the phone screen.',
    bestFor: 'Phones. Feels like part of the shop.',
    layoutType: 'sheet',
    defaultColors: { bgColor: '#ffffff', textColor: '#111827', accentColor: '#2563eb' },
    supportedFields: ['headline', 'subtext', 'accentColor', 'bgColor', 'textColor', 'fontFamily'],
    extraFields: offerExtra([ONOFF('sheetHandle', 'Drag handle')]),
    defaultValues: { ...OFFER_DEFAULTS },
  },

  offer_coupon: {
    id: 'offer_coupon',
    name: 'Coupon',
    family: 'offer',
    shortDescription: 'A warm ticket with cut-outs and a moving dashed edge.',
    bestFor: 'Deals and discount-led shops.',
    layoutType: 'card',
    defaultColors: { bgColor: '#fff7ed', textColor: '#1c1917', accentColor: '#ea580c' },
    supportedFields: ['headline', 'subtext', 'accentColor', 'bgColor', 'textColor', 'fontFamily'],
    // Phase 108g: seller controls the moving dashed border.
    extraFields: offerExtra([
      {
        key: 'borderSpeed',
        type: 'select',
        label: 'Dashed border speed',
        options: [
          { value: 'off', label: 'Off (still)' },
          { value: 'slow', label: 'Slow' },
          { value: 'medium', label: 'Medium' },
          { value: 'fast', label: 'Fast' },
        ],
        default: 'medium',
      },
      COLOR_FIELD('couponDash', 'Dashed border colour', '#fdba74'),
      ONOFF('couponCutouts', 'Side cut-outs'),
    ]),
    defaultValues: { ...OFFER_DEFAULTS, borderSpeed: 'medium' },
  },

  offer_header: {
    id: 'offer_header',
    name: 'Colour Header',
    family: 'offer',
    shortDescription: 'Your colour as a flowing header, form below.',
    bestFor: 'Brands with a strong colour.',
    layoutType: 'card',
    defaultColors: { bgColor: '#ffffff', textColor: '#0f172a', accentColor: '#0284c7' },
    supportedFields: ['headline', 'subtext', 'accentColor', 'bgColor', 'textColor', 'fontFamily'],
    extraFields: offerExtra([
      COLOR_FIELD('headerColor', 'Header colour', null),
      { key: 'headerTag', type: 'text', label: 'Small text above title', default: 'EXCLUSIVE', maxLength: 24 },
      ONOFF('headerFlow', 'Moving header colour'),
    ], true),
    defaultValues: { ...OFFER_DEFAULTS },
  },

  offer_editorial: {
    id: 'offer_editorial',
    name: 'Editorial',
    family: 'offer',
    shortDescription: 'Black border with a bold shadow. Rises in.',
    bestFor: 'Fashion, design and premium shops.',
    layoutType: 'card',
    defaultColors: { bgColor: '#fffdf5', textColor: '#0a0a0a', accentColor: '#0a0a0a' },
    supportedFields: ['headline', 'subtext', 'accentColor', 'bgColor', 'textColor', 'fontFamily'],
    extraFields: offerExtra([
      COLOR_FIELD('editShadow', 'Card shadow colour', '#0a0a0a'),
      COLOR_FIELD('editBtnShadow', 'Button shadow colour', '#facc15'),
    ]),
    defaultValues: { ...OFFER_DEFAULTS },
  },

  offer_mint: {
    id: 'offer_mint',
    name: 'Mint Fresh',
    family: 'offer',
    shortDescription: 'Soft mint card. A ring pulses round the button.',
    bestFor: 'Beauty, wellness and food.',
    layoutType: 'card',
    defaultColors: { bgColor: '#f0fdf4', textColor: '#052e16', accentColor: '#16a34a' },
    supportedFields: ['headline', 'subtext', 'accentColor', 'bgColor', 'textColor', 'fontFamily'],
    extraFields: offerExtra([COLOR_FIELD('mintBorder', 'Border colour', '#bbf7d0'), ONOFF('mintFade', 'Fade to white')]),
    defaultValues: { ...OFFER_DEFAULTS },
  },

  offer_side: {
    id: 'offer_side',
    name: 'Side Slide',
    family: 'offer',
    shortDescription: 'Slides in from the side with a glowing colour edge.',
    bestFor: 'Any shop that wants a modern feel.',
    layoutType: 'card',
    defaultColors: { bgColor: '#ffffff', textColor: '#1e1b4b', accentColor: '#4f46e5' },
    supportedFields: ['headline', 'subtext', 'accentColor', 'bgColor', 'textColor', 'fontFamily'],
    extraFields: offerExtra([
      COLOR_FIELD('sideEdge', 'Edge colour', null),
      COLOR_FIELD('sideEdge2', 'Edge second colour', '#06b6d4'),
      ONOFF('sideMove', 'Moving edge'),
    ]),
    defaultValues: { ...OFFER_DEFAULTS },
  },

  gift_box: {
    id: 'gift_box',
    name: 'Gift Box',
    shortDescription: 'A gift box and confetti over a white card, with your discount in big numbers.',
    bestFor: 'Any shop. The most eye-catching way to ask for an email.',
    layoutType: 'card',
    defaultColors: { bgColor: '#ffffff', textColor: '#1f2937', accentColor: '#f43f5e' },
    supportedFields: [
      'headline', 'subtext', 'accentColor', 'bgColor', 'textColor', 'fontFamily',
      'allowText', 'denyText', 'ctaStyle',
    ],
    extraFields: [
      { key: 'giftEyebrow', type: 'text', label: 'Small line above the number', maxLength: 24, default: 'Save up to' },
    ],
    defaultValues: { giftEyebrow: 'Save up to' },
  },

  reward_card: {
    id: 'reward_card',
    name: 'Reward Card',
    shortDescription: 'A festive red card with a coupon ticket and a gold claim button.',
    bestFor: 'Festive sales, first-order offers and gifting shops.',
    layoutType: 'card',
    defaultColors: { bgColor: '#e11d48', textColor: '#ffffff', accentColor: '#f59e0b' },
    supportedFields: [
      'headline', 'subtext', 'accentColor', 'bgColor', 'textColor', 'fontFamily',
      'allowText', 'denyText', 'ctaStyle',
    ],
    extraFields: [
      { key: 'rewardRibbon', type: 'text', label: 'Ribbon text', maxLength: 30, default: 'Your reward is ready' },
    ],
    defaultValues: { rewardRibbon: 'Your reward is ready' },
  },

  coupon_sheet: {
    id: 'coupon_sheet',
    name: 'Coupon Sheet',
    mobileOnly: true,
    shortDescription: 'Slides up from the bottom with a coupon ticket. Short, easy to fill with a thumb.',
    bestFor: 'Phones. Keeps the page visible behind it.',
    layoutType: 'card',
    defaultColors: { bgColor: '#ffffff', textColor: '#111827', accentColor: '#e11d48' },
    supportedFields: [
      'headline', 'subtext', 'accentColor', 'bgColor', 'textColor', 'fontFamily',
      'allowText', 'denyText', 'ctaStyle',
    ],
    extraFields: [
      { key: 'sheetRibbon', type: 'text', label: 'Ribbon text', maxLength: 30, default: 'Exclusive offer for you' },
    ],
    defaultValues: { sheetRibbon: 'Exclusive offer for you' },
  },
};

// Phase 107 — "Match my store": the popup's button colour and font follow
// the store's theme. An unset choice counts as "store" unless the seller had
// already picked their own accent colour.
// Phase 108c: 'style' = the style's own colours (default for the "Unlock
// offer" family, which each have a look of their own). Mirrors ccf-push.js
// ccfColorSource().
export function resolveColorSource(popup, styleId) {
  const v = popup && popup.colorSource;
  if (v === 'store' || v === 'custom' || v === 'style') return v;
  const sid = styleId || (popup && popup.styleId) || '';
  if (String(sid).indexOf('offer_') === 0) return 'style';
  return popup && popup.accentColor ? 'custom' : 'store';
}

// Phase 108z3: the sunburst look from the seller's choices. Kept in step
// with ccf-push.js ccfRaysLook (a test compares them).
const RAYS_STRENGTH = { soft: [0.12, 0.22], medium: [0.22, 0.18], strong: [0.36, 0.14] };
const RAYS_SECONDS = { off: 0, slow: 120, medium: 60, fast: 20 };
export function raysLook(fields, phone) {
  const F = fields || {};
  // Phase 108z7: picked colours are drawn strongly so dark shades really
  // show (seller's reference: dark grey and near-black rays). Same two
  // colours: the second becomes a shade of the first so rays never vanish.
  var hexOf = function (v, def) { return /^#[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : def; };
  var toRgb = function (hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); }); };
  var h1 = hexOf(F.ofRaysColor, '#ffffff');
  var h2 = hexOf(F.ofRaysColor2, '#000000');
  var c1 = toRgb(h1);
  var c2 = toRgb(h2);
  var custom = h1 !== '#ffffff' || h2 !== '#000000';
  var a1, a2;
  if (custom) {
    var PICKED = { soft: 0.35, medium: 0.6, strong: 0.85 };
    a1 = a2 = PICKED[F.ofRaysStrength] || (phone ? 0.5 : 0.6);
    if (h1 === h2) {
      var luma = 0.299 * c1[0] + 0.587 * c1[1] + 0.114 * c1[2];
      c2 = c1.map(function (c) { return Math.round(luma < 128 ? c + (255 - c) * 0.22 : c * 0.7); });
    }
  } else {
    var pick = RAYS_STRENGTH[F.ofRaysStrength] || (phone ? RAYS_STRENGTH.soft : [0.26, 0.18]);
    a1 = pick[0]; a2 = pick[1];
  }
  var n = ['12', '18', '24'].indexOf(String(F.ofRaysCount)) !== -1 ? Number(F.ofRaysCount) : 18;
  var deg = Math.round((360 / n / 2) * 100) / 100;
  var sec = Object.prototype.hasOwnProperty.call(RAYS_SECONDS, F.ofRaysSpeed) ? RAYS_SECONDS[F.ofRaysSpeed] : 60;
  return {
    background: 'repeating-conic-gradient(rgba(' + c1.join(',') + ',' + a1 + ') 0deg ' + deg + 'deg,rgba(' + c2.join(',') + ',' + a2 + ') ' + deg + 'deg ' + (deg * 2) + 'deg)',
    seconds: sec
  };
}

// Phase 108z4: one sunburst for both devices. When the Mobile tab has its own
// style but no sunburst of its own, phones use the computer's sunburst
// (same rule in ccf-push.js ccfResolveStyle).
export const RAYS_KEYS = ['ofBgEffect', 'ofRaysColor', 'ofRaysColor2', 'ofRaysStrength', 'ofRaysCount', 'ofRaysSpeed'];
export function withDesktopRays(mobileFields, desktopFields) {
  const m = mobileFields || {};
  if (Object.prototype.hasOwnProperty.call(m, 'ofBgEffect')) return m;
  const d = desktopFields || {};
  const out = { ...m };
  RAYS_KEYS.forEach((k) => { if (Object.prototype.hasOwnProperty.call(d, k)) out[k] = d[k]; });
  return out;
}

export function getStyle(styleId) {
  return POPUP_STYLES[styleId] || POPUP_STYLES.classic;
}

// Device-aware resolution — the one function every "which style is
// actually in force" computation should go through (Settings.jsx's
// activeStyleId, in particular). Falls back to Classic for BOTH an
// unrecognized id and a recognized-but-mobile-only id being resolved for
// 'desktop' — mirrors ccfResolveStyle() in ccf-push.js exactly, so a
// mobile-only style is never rendered anywhere for a desktop context, no
// matter how the id got there (stale save, direct API write, a style
// removed from the registry later, etc.).
export function resolveStyleId(styleId, device) {
  const style = getStyle(styleId);
  if (style.mobileOnly && device !== 'mobile') return style.id === 'offer_sheet' ? 'offer_clean' : 'classic';
  return style.id;
}

// Merge a style's extraFields defaults under whatever the shop already has
// saved in styleFields (styleFields is a flat bag shared across every
// style — see the comment on Store.js's styleFields field — so this only
// fills in defaults for fields this style needs that aren't set yet; it
// never touches another style's own fields).
export function getStyleFieldValue(style, styleFields, key) {
  if (styleFields && Object.prototype.hasOwnProperty.call(styleFields, key)) {
    return styleFields[key];
  }
  const def = style.extraFields.find((f) => f.key === key);
  return def ? def.default : undefined;
}
