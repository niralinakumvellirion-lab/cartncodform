// The Automation page's words and sums (phase 184). The data comes from GET /api/automation/:shop/page
// (backend/services/automationPage.js); nothing here calls the server.

// In the order a seller reads them. `many` names the tab, `send` the switch on a phone.
export const WAYS = {
  whatsapp: { name: 'WhatsApp', many: 'WhatsApp', send: 'Send on WhatsApp', icon: 'wa', tone: 'c-done' },
  push: { name: 'Notification', many: 'Notifications', send: 'Send as notification', icon: 'push', tone: 'c-look' },
  email: { name: 'Email', many: 'Emails', send: 'Send by email', icon: 'mail', tone: 'c-cart' },
};
export const ORDER = ['whatsapp', 'push', 'email'];

export const GROUPS = [['look', 'Just looking', 'look'], ['cart', 'Left the cart', 'cart'], ['done', 'After they order', 'done'], ['back', 'Bring them back', 'back']];
// Phase 186: offers after an order have a tab of their own (Offers.jsx).
export const OFFERS = ['offer', 'Offers', 'gift'];

// The icon of each message, and whether it carries the product's photo.
const LOOKS = {
  browse_abandon: ['look', true], high_intent: ['again', true], price_hesitation: ['price', true], email_capture: ['mail', false],
  cart_abandon: ['cart', true], checkout_abandon: ['checkout', true], order_placed: ['done', true],
  order_shipped: ['truck', true], order_arriving: ['near', true], order_delivered: ['home', true], cod_to_prepaid: ['cod', false],
  post_purchase_d3: ['days', false], price_drop: ['drop', true], back_in_stock: ['stock', true], lapsing: ['clock', false], winback: ['moon', false], offer: ['gift', true],
};
export const iconOf = (m) => (LOOKS[m.id] || ['push'])[0];
export const hasPhoto = (m) => !!(LOOKS[m.id] || [])[1];
/** News about an order the customer placed: its email links to the order's tracking page. */
export const isShipping = (m) => ['order_shipped', 'order_arriving', 'order_delivered'].includes(m.id);
export const isAlert = (m) => m.id === 'price_drop' || m.id === 'back_in_stock';

/** The message a tab opens on: the first one that goes out. */
export const firstRow = (rows, by, tab) => rows.find((m) => (by === 'event' ? ORDER : [tab]).some((w) => m.ways[w] && m.ways[w].on)) || rows[0];
export const waysOf = (m) => ORDER.filter((w) => m.ways[w]);
export const firstWay = (m) => waysOf(m).find((w) => m.ways[w].on) || waysOf(m)[0];
/** Is this message meant to bring an order, and can we trace one to it? WhatsApp only tells us sent and read. */
export const sells = (m, ways) => m.id !== 'email_capture' && !isShipping(m) && ways.some((w) => w !== 'whatsapp');

const ZERO = { sent: 0, tapped: 0, orders: 0, earned: 0 };
export function sumOf(numbers, ways) {
  return ways.reduce((s, w) => {
    const n = (numbers && numbers[w]) || ZERO;
    return { sent: s.sent + n.sent, tapped: s.tapped + (w === 'whatsapp' ? 0 : n.tapped), orders: s.orders + n.orders, earned: s.earned + n.earned };
  }, ZERO);
}

/** Without WhatsApp for this store, the page is about notifications and emails only. */
export const withoutWhatsApp = (messages) => messages
  .map((m) => { const { whatsapp, ...ways } = m.ways; return { ...m, ways }; })
  .filter((m) => Object.keys(m.ways).length);

export const tabsOf = (by, whatsapp) => (by === 'event'
  ? [...GROUPS, OFFERS].map(([id, name, icon]) => ({ id, name, icon, tone: `c-${id}` }))
  : ORDER.filter((w) => whatsapp || w !== 'whatsapp').map((w) => ({ id: w, name: WAYS[w].many, icon: WAYS[w].icon, tone: WAYS[w].tone })));
export const inTab = (messages, by, tab) => messages.filter((m) => (by === 'event' ? m.group === tab : m.ways[tab]));

const TIMES = [[5, '5 minutes later'], [30, '30 minutes later'], [60, '1 hour later'], [180, '3 hours later'], [1440, '1 day later']];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function laterText(min) {
  if (min % 1440 === 0) return `${plural(min / 1440, 'day')} later`;
  if (min % 60 === 0) return `${plural(min / 60, 'hour')} later`;
  return `${plural(min, 'minute')} later`;
}
// Without a wait of its own WhatsApp reminds after 5 minutes: "best time" is for notifications and emails.
export const WHATSAPP_WAIT = 5;
/** Choices for "when it goes out"; a wait the seller saved before stays in the list. */
export function timeChoices(timing, way) {
  const own = timing.when === 'after' && !TIMES.some(([v]) => v === timing.minutes) ? [[timing.minutes, laterText(timing.minutes)]] : [];
  const waits = [...TIMES, ...own].sort((a, b) => a[0] - b[0]);
  return (way === 'whatsapp' ? waits : [['best', 'Best time for them'], ...waits]).map(([v, t]) => [String(v), t]);
}

const hour = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
export const quietKey = (q) => (q.start === q.end ? '0-0' : `${q.start}-${q.end}`);
export function quietChoices(q) {
  const list = [['22-8', '10 pm to 8 am'], ['21-9', '9 pm to 9 am'], ['0-0', 'None']];
  if (!list.some(([v]) => v === quietKey(q))) list.unshift([quietKey(q), `${hour(q.start)} to ${hour(q.end)}`]);
  return list;
}
export const perChoices = (n, what) => [...new Set([1, 2, 3, n])].sort((a, b) => a - b).map((v) => [String(v), `${v} a ${what}`]);

/** {Customer name} -> Priya. A name we have no sample for stays as it is. */
export function fill(text, samples) {
  return String(text || '').replace(/\{([^{}]+)\}/g, (all, name) => samples[name.trim().toLowerCase()] || all);
}

/** An arrival date for the preview, as the message writes it: "Monday, 28 December". */
function inTwoDays() {
  const d = new Date(Date.now() + 2 * 86400000);
  const part = (o) => d.toLocaleDateString('en-GB', o);
  return `${part({ weekday: 'long' })}, ${part({ day: 'numeric' })} ${part({ month: 'long' })}`;
}

/** What the fields in a message stand for in the preview, with the store's own name and one of its products. */
export function samplesFor(m, way, { store, product, money, shop }) {
  const price = Number(product && product.price) || 0;
  if (isAlert(m)) {
    return { product: product ? product.title : 'Blue Cotton Kurta', size: 'M', oldprice: money(price || 1299), price: money(price ? Math.round(price * 0.8) : 999) };
  }
  if (way !== 'whatsapp') return {};
  const out = Object.fromEntries(Object.entries(m.ways.whatsapp.examples || {}).map(([k, v]) => [k.toLowerCase(), v]));
  if (store.name) out['store name'] = store.name;
  if (out['cart link']) out['cart link'] = `https://${shop}/cart`;
  if (product) out.items = product.title;
  if (price) out.total = m.group === 'done' ? `${money(price)} (cash on delivery)` : money(price);
  if (out['arrival date']) out['arrival date'] = inTwoDays();
  return out;
}

/** One bar per day of the month: money, or messages on WhatsApp (it can't tell us about orders). */
export function chartOf({ days, dayCount, monthStart }, messages, by, tab) {
  const count = by === 'platform' && tab === 'whatsapp';
  const ids = new Set(messages.map((m) => m.id));
  const values = Array.from({ length: dayCount }, () => 0);
  for (const d of days) {
    if (!ids.has(d.id) || (by === 'platform' && d.way !== tab) || !(d.day >= 1 && d.day <= dayCount)) continue;
    values[d.day - 1] += count ? d.sent : d.earned;
  }
  const top = Math.max(...values, 0);
  return {
    count, top, values,
    bars: values.map((v) => (v ? Math.max(6, Math.round((v / top) * 88)) : 0)),
    month: new Date(monthStart).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }),
  };
}

const PATHS = {
  push: 'M6 15V10a6 6 0 1112 0v5l1.500 2h-15L6 15zM10 19.500a2 2 0 004 0',
  mail: 'M3.500 6h17v12h-17zM3.500 6.500l8.500 6.500 8.500-6.500',
  look: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 14.800a2.800 2.800 0 100-5.600 2.800 2.800 0 000 5.600z',
  again: 'M19.500 12.500a7.500 7.500 0 11-2-5.600L19.500 9M19.500 4.500V9H15',
  price: 'M3.500 12.300V4.500h7.800l9 9-7.800 7.800zM8 9h.01',
  cart: 'M3 4h2.400l2.200 11h10.200l2-8H6.200M9.200 19.600h.01M16.200 19.600h.01',
  checkout: 'M3.500 6h17v12h-17zM3.500 10.200h17M7 14.600h3.500',
  done: 'M5.500 8h13l1 12.500h-15zM9 10.500V7a3 3 0 016 0v3.500M9.300 15.200l2 2 3.600-3.800',
  cod: 'M3 7h18v10H3zM12 14.500a2.500 2.500 0 100-5 2.500 2.500 0 000 5zM6 10.500v3M18 10.500v3',
  truck: 'M2.500 6.500h11v10h-11zM13.500 10h4l3.500 3.500v3h-7.500M7 19a1.800 1.800 0 100-3.600A1.800 1.800 0 007 19zM17 19a1.800 1.800 0 100-3.600 1.800 1.800 0 000 3.600z',
  near: 'M12 21s6.500-6 6.500-11a6.500 6.500 0 10-13 0c0 5 6.500 11 6.500 11zM12 12.300a2.300 2.300 0 100-4.600 2.300 2.300 0 000 4.600z',
  home: 'M4 11l8-7 8 7v9.500H4zM9 14.800l2.200 2.200 4-4.200',
  days: 'M4.500 6h15v14h-15zM4.500 10.500h15M8.500 3.500v4M15.500 3.500v4',
  back: 'M4.500 9.500h10a5 5 0 010 10H9M8.500 5l-4.500 4.500L8.500 14',
  drop: 'M4 7l6 6 3.500-3.500L20 16M20 11.500V16h-4.500',
  stock: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  clock: 'M12 20.500a8.500 8.500 0 100-17 8.500 8.500 0 000 17zM12 7.500V12l3 2',
  moon: 'M19.500 14.500A8 8 0 019.500 4.500a8 8 0 1010 10z',
  out: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5',
  left: 'M20 12H4M10 6l-6 6 6 6',
  more: 'M12 5h.01M12 12h.01M12 19h.01',
  bin: 'M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13',
  close: 'M6 6l12 12M18 6L6 18',
  gift: 'M4 11h16v9.500H4zM3 7h18v4H3zM12 7v13.500M12 7C10 3.500 6.500 3.500 7 6c.2 1 2.500 1 5 1zM12 7c2-3.500 5.500-3.500 5-1-.2 1-2.500 1-5 1z',
  sand: 'M6.500 3.500h11M6.500 20.500h11M8 3.500c0 5 8 6 8 10.500 0 3-1 5-1 6.500M16 3.500c0 5-8 6-8 10.500 0 3 1 5 1 6.500',
  lock: 'M5.500 11h13v9.500h-13zM8.500 11V7.500a3.500 3.500 0 017 0V11',
  next: 'M9 5.500l6.500 6.500L9 18.500',
  star: 'M12 3.500l2.600 5.300 5.900.9-4.300 4.100 1 5.800L12 16.900l-5.200 2.700 1-5.800-4.300-4.100 5.900-.9z',
  people: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3.500 19c0-3 2.600-5 5.500-5s5.500 2 5.500 5M16 5.200a3 3 0 010 5.600M17.500 14.200c1.900.6 3 2.400 3 4.800',
  sliders: 'M4 7.500h9M17 7.500h3M4 16.500h3M11 16.500h9M15 9.500a2 2 0 100-4 2 2 0 000 4zM9 18.500a2 2 0 100-4 2 2 0 000 4z',
};
const FILLED = { wa: 'M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.7.25-1.29.17-1.42-.07-.12-.27-.2-.57-.35zM12.05 21.5h-.01a9.4 9.4 0 01-4.79-1.31l-.34-.2-3.56.93.95-3.47-.22-.36a9.4 9.4 0 01-1.44-5.01c0-5.19 4.23-9.42 9.43-9.42 2.52 0 4.88.98 6.66 2.76a9.36 9.36 0 012.76 6.67c0 5.2-4.23 9.42-9.43 9.42zm8.02-17.44A11.27 11.27 0 0012.05.75C5.8.75.72 5.83.72 12.08c0 2 .52 3.95 1.52 5.66L.62 23.25l5.64-1.48a11.3 11.3 0 005.79 1.47h.01c6.25 0 11.33-5.08 11.33-11.33 0-3.03-1.18-5.87-3.32-8.01z' };
export const iconPath = (name) => (FILLED[name] ? { d: FILLED[name], filled: true } : { d: PATHS[name] || PATHS.push, filled: false });
