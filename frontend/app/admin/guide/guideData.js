// Phase 180: what the setup guide asks and shows. The server decides what is on and saves it
// (backend/services/setupGuide.js); the ids here are its ids.

const ORANGE = '#E8590C';
const GREEN = '#16A34A';
const INDIGO = '#4F46E5';
const BRICK = '#C2410C';
const SKY = '#0EA5E9';

/** What a seller can want, in the order the steps come. h: the step's headline, in two tones. */
export const GOALS = [
  { id: 'cod', name: 'Take COD orders', icon: 'cod', color: ORANGE, h: ['Cash on delivery,', 'on your product page.'] },
  { id: 'fake', name: 'Stop fake orders', icon: 'shield', color: ORANGE, h: ['Stop fake orders', 'before you ship.'] },
  { id: 'back', name: 'Bring shoppers back', icon: 'push', color: GREEN, h: ['Bring back shoppers', 'who left.'] },
  { id: 'prepaid', name: 'Get prepaid orders', icon: 'offer', color: ORANGE, h: ['More orders', 'paid online.'] },
  { id: 'more', name: 'Sell more per order', icon: 'tiers', color: INDIGO, h: ['Sell more', 'in each order.'] },
  { id: 'wa', name: 'WhatsApp messages', icon: 'whatsapp', color: GREEN, h: ['Order messages', 'on WhatsApp.'] },
  { id: 'trust', name: 'Build trust', icon: 'review', color: BRICK, h: ['Product pages', 'shoppers trust.'] },
];
export const goalById = Object.fromEntries(GOALS.map((g) => [g.id, g]));
export const THEME_STEP = { id: 'theme', name: 'App switched on', icon: 'apps', color: INDIGO, h: ['Switch the app on', 'in your theme.'] };
export const stepById = { theme: THEME_STEP, ...goalById };

/** The switches in a step. can: shown only when the server says the store can use it. */
export const SWITCHES = {
  fake: [
    { key: 'flag', name: 'Flag refused phones', icon: 'shield', color: ORANGE },
    { key: 'otp', name: 'Check phones by code', icon: 'lock', color: ORANGE, can: 'otp' },
    { key: 'adv', name: 'Ask a small advance', icon: 'prepaid', color: ORANGE, can: 'adv' },
  ],
  back: [
    { key: 'note', name: 'Remind about the cart', icon: 'push', color: GREEN },
    { key: 'join', name: 'Offer for new visitors', icon: 'popup', color: INDIGO },
  ],
  wa: [
    { key: 'order', name: 'Order confirmation', icon: 'whatsapp', color: GREEN },
    { key: 'cart', name: 'Cart reminder', icon: 'whatsapp', color: GREEN },
  ],
  trust: [
    { key: 'stars', name: 'Reviews with photos', icon: 'review', color: BRICK, block: 'product-reviews', add: 'Add reviews' },
    { key: 'pin', name: 'Delivery date', icon: 'pin', color: BRICK, can: 'pin', block: 'pincode-checker', add: 'Add delivery date' },
    { key: 'size', name: 'Find my size', icon: 'size', color: BRICK, block: 'size-finder', add: 'Add Find my size' },
  ],
};

/** The slider rows of a step. */
export const SLIDERS = {
  prepaid: [{ key: 'pct', name: 'Discount for paying online', unit: '%' }, { key: 'max', name: 'Never more than', unit: 'money' }],
  more: [{ key: 'two', name: 'Buy 2, save', unit: '%' }, { key: 'three', name: 'Buy 3, save', unit: '%' }],
  fake: [{ key: 'advance', name: 'Advance', unit: 'money' }],
};

/** What each step saves (PUT …/guide/steps/:id). */
export const STEP_VALUES = {
  cod: [], fake: ['flag', 'otp', 'adv', 'advance'], back: ['note', 'join'], prepaid: ['pct', 'max'], more: ['two', 'three'],
  wa: ['order', 'cart'], trust: ['stars', 'pin', 'size', 'sizeType'],
};

export const SIZE_TYPE_NAMES = { clothing: 'Clothing', baby: 'Baby clothes', shoes: 'Shoes', rings: 'Rings', bangles: 'Bangles' };

/** The 21 apps under their own names (components/featureCatalog.js); the ids are the ids of the on/off status. */
export const APPS = [
  ['cod', 'Cash on delivery', 'cod', ORANGE], ['otp', 'Phone OTP', 'lock', ORANGE], ['prepaid', 'Prepaid offer', 'offer', ORANGE],
  ['partial', 'Partial COD', 'prepaid', ORANGE], ['fake', 'Fake order check', 'shield', ORANGE], ['tracking', 'Order tracking', 'truck', SKY],
  ['whatsapp', 'WhatsApp', 'whatsapp', GREEN], ['automation', 'Automation', 'push', GREEN],
  ['upsell', 'Upsell offers', 'tiers', INDIGO], ['popupoffer', 'Popup offer', 'ticket', INDIGO], ['birthday', 'Birthday gift', 'gift', INDIGO],
  ['priceeditor', 'Price editor', 'pencil', INDIGO], ['popup', 'Popup', 'popup', INDIGO], ['playwin', 'Play & win', 'game', INDIGO],
  ['sticky', 'Sticky add to cart', 'sticky', INDIGO], ['reels', 'Shoppable reels', 'reels', BRICK], ['size', 'Find my size', 'size', BRICK],
  ['pincode', 'Pincode checker', 'pin', BRICK], ['bis', 'Back in stock', 'stock', BRICK], ['pricedrop', 'Price drop', 'price', BRICK],
  ['reviews', 'Product reviews', 'review', BRICK],
];

/** Ids of the apps that work for this store now. Nothing works before the app is on in the theme. */
export function appsOn(guide) {
  if (!guide || !guide.done.includes('theme')) return [];
  return APPS.map(([id]) => id).filter((id) => guide.status && guide.status[id] === true);
}

/** Goals to offer on Home: not picked, and not running already from another page. */
export function goalsLeft(guide) {
  const st = guide.status || {};
  const running = {
    cod: st.cod, fake: st.otp || st.partial, back: st.automation && st.popupoffer, prepaid: st.prepaid, more: st.upsell,
    wa: guide.whatsapp.connected, trust: st.pincode || st.size,
  };
  return GOALS.filter((g) => !guide.goals.includes(g.id) && !guide.done.includes(g.id) && !running[g.id]);
}

/**
 * The steps for these goals. The app has to be on in the theme first, and "Stop fake orders" and "Get prepaid
 * orders" work inside the COD form, so they bring its step along when the form is not on the store.
 */
export function stepsFor(goals, { themeOn, codOn }) {
  const need = new Set(goals);
  if (!codOn && (need.has('fake') || need.has('prepaid'))) need.add('cod');
  return [...(themeOn ? [] : ['theme']), ...GOALS.filter((g) => need.has(g.id)).map((g) => g.id)];
}

/** The walkthrough: real pages, and the part marked data-tour on each. Only pages the seller has a use for. */
export function tourStops(guide) {
  const has = (...ids) => !!guide && ids.some((id) => guide.goals.includes(id));
  return [
    { path: '/admin/dashboard', mark: 'results', h: ['What you earn', 'shows here.'] },
    has('cod', 'fake', 'prepaid') && { path: '/admin/cod', mark: 'cod', h: ['Every COD order,', 'also in Shopify.'] },
    has('back', 'wa') && { path: '/admin/automation', mark: 'auto', h: ['Cart left behind?', 'We remind them for you.'] },
    has('more') && { path: '/admin/discounts?tab=tiers', mark: 'offers', h: ['Your offers,', 'on or off any time.'] },
    has('trust') && { path: '/admin/reviews', mark: 'reviews', h: ['New reviews', 'land here.'] },
    { path: '/admin/features', mark: 'features', h: [`All ${APPS.length} apps,`, 'in one place.'] },
    has(...GOALS.map((g) => g.id)) && { path: '/admin/dashboard', mark: 'setup', h: ['Your setup', 'stays on Home.'] },
  ].filter(Boolean);
}
