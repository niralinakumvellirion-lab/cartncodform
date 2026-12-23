/* eslint-disable */
// Phase F1: the Features page pictures, ported as-is from the approved preview
// (docs/previews/features-gallery-preview.html). Static markup only: no shop data and no user input goes in.
// Every visual is a 360×220 canvas (.cv) that Features.jsx scales to its stage. CSS is scoped to .ccf-ft and
// keyframes are prefixed ccfft- so nothing leaks into the rest of the admin.
/* ── Icons ─────────────────────────────────────────────────────────────── */
const IC = {
  money:'<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5v.01M17.5 14.5v.01"/>',
  ads:'<path d="M4 10v4h3l6 4V6L7 10H4z"/><path d="M16.5 9a4 4 0 0 1 0 6"/>',
  people:'<circle cx="9" cy="8" r="3"/><path d="M3.5 19c0-3 2.6-5 5.5-5s5.5 2 5.5 5"/><path d="M16 5.2a3 3 0 0 1 0 5.6M17.5 14.2c1.9.6 3 2.4 3 4.8"/>',
  person:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/>',
  bolt:'<path d="M13 3L5 13h6l-1 8 8-10h-6l1-8z"/>',
  chat:'<path d="M4.5 19.5l1.2-3.6A7.8 7.8 0 1 1 8.7 18.6z"/><path d="M9.3 9.5c.3 1.9 1.6 3.4 3.6 4.1l1.2-1.1 1.6.8"/>',
  send:'<path d="M4 12l16-8-6 16-2-6-8-2z"/><path d="M12 14l8-10"/>',
  clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  cal:'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M4 7l8 6 8-6"/>',
  pulse:'<path d="M3 12h4l3-7 4 14 3-7h4"/>',
  popup:'<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="7" y="8" width="10" height="8" rx="1.5"/>',
  game:'<rect x="3" y="7" width="18" height="10" rx="5"/><path d="M8 10v4M6 12h4"/><path d="M15.5 11h.01M17.5 13h.01"/>',
  sticky:'<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><rect x="8.5" y="15" width="7" height="3" rx="1"/>',
  ruler:'<path d="M3.5 16.5L16.5 3.5l4 4L7.5 20.5z"/><path d="M7.5 12.5l2 2M10.5 9.5l2 2M13.5 6.5l2 2"/>',
  bell:'<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  tag:'<path d="M3.5 12.5V4h8.5l9 9-8.5 8.5z"/><circle cx="8" cy="8.5" r="1.3"/>',
  pin:'<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  truck:'<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  star:'<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  cod:'<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M8 12h8"/>',
  otp:'<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18h3"/><path d="M9.5 10.5l1.8 1.8 3.4-3.6"/>',
  card:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/>',
  partial:'<circle cx="12" cy="12" r="9"/><path d="M12 3v9l6.4 6.4"/>',
  shield:'<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6l8-3z"/><path d="M12 8v5"/><path d="M12 16.5v.01"/>',
  stack:'<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  ticket:'<path d="M3 6.5h18v3.5a2 2 0 0 0 0 4v3.5H3V14a2 2 0 0 0 0-4z"/><path d="M14.5 7v10" stroke-dasharray="2 2"/>',
  gift:'<rect x="3.5" y="9" width="17" height="11.5" rx="1.5"/><path d="M3.5 13h17M12 9v11.5"/><path d="M12 9c-1.5-3.5-5.5-4-5.5-1.5S10 9 12 9zm0 0c1.5-3.5 5.5-4 5.5-1.5S14 9 12 9z"/>',
  pencil:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
  voice:'<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
  moon:'<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z"/>',
  plan:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  search:'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  play:'<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l5.5-3.5z" fill="currentColor" stroke="none"/>',
  chevR:'<path d="M9 6l6 6-6 6"/>',
  chevD:'<path d="M6 9l6 6 6-6"/>',
  close:'<path d="M6 6l12 12M18 6L6 18"/>',
  dots:'<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  home:'<path d="M4 11l8-6.5 8 6.5V20h-5v-5h-6v5H4z"/>',
  inbox:'<path d="M4 13l2.5-8h11L20 13v6H4z"/><path d="M4 13h5l1 2h4l1-2h5"/>',
  box:'<path d="M12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>',
  chart:'<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  srb:'<path d="M4 19h16"/><path d="M5 15l4-5 3 3 6-7"/><path d="M15 6h3v3"/>'
};
const svg = (k, sw) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw || 1.7}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;

/* ── Visual helpers (360×220 canvas) ───────────────────────────────────── */
// Phase 139/143: the store's own products (setStoreProducts) replace the drawn items and their names in every picture.
let PRODS = [];
const escHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** list: [{ title, image }] from lib/storeProduct (https images only); empty or null for the drawn samples. */
export function setStoreProducts(list) {
  PRODS = (Array.isArray(list) ? list : [])
    .filter((p) => p && p.title && /^https:\/\//.test(p.image || ''))
    .map((p) => ({ title: String(p.title), image: String(p.image) }));
}
// The i-th product; a store with few products starts again from its first one.
const prodAt = (i) => PRODS[(i || 0) % PRODS.length];
const photoUrl = (i, width) => { const u = prodAt(i).image; return escHtml(`${u}${u.indexOf('?') === -1 ? '?' : '&'}width=${width}`); };
/** Short product name for the small boxes in the pictures. */
export function storeProductName(max = 22, i = 0) {
  if (!PRODS.length) return 'Linen kurta';
  const t = prodAt(i).title.trim();
  return t.length > max ? `${t.slice(0, max - 1).trim()}…` : t;
}
// Sample name in the pictures -> which product takes its place (same number as its photo).
const SAMPLE_AT = { 'Linen kurta': 0, 'Cotton kurta': 1, 'Embroidered juttis': 1, 'Silk dupatta': 2, 'Cotton dupatta': 2, 'Cotton saree': 3 };
const SAMPLE_RE = new RegExp(Object.keys(SAMPLE_AT).join('|'), 'g');
/** The picture's markup with the sample names swapped for the store's products (escaped). */
export function withStoreProducts(html) {
  return PRODS.length ? html.replace(SAMPLE_RE, (n) => escHtml(storeProductName(22, SAMPLE_AT[n]))) : html;
}
// A product photo that fills its (positioned) box; '' without products, so the drawn sample shows.
const FILL = (i) => (PRODS.length
  ? `<img src="${photoUrl(i, 480)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block" />` : '');
// The festival banner: the product under a red tint, so the white words stay readable.
const SALEPHOTO = () => (PRODS.length ? `${FILL(0)}<span style="position:absolute;inset:0;background:linear-gradient(135deg,rgba(185,28,28,.78),rgba(127,29,29,.7))"></span>` : '');
// A second small photo next to KURTA: the product, or the sample colour.
const THUMB = (i, bg, n) => `<span class="thumb" style="${n ? `width:${n}px;height:${n}px;` : ''}position:relative;background:${bg}">${FILL(i)}</span>`;
const KURTA = (w, h, r, i) => PRODS.length
  ? `<img class="img" src="${photoUrl(i, typeof w === 'number' && w < 60 ? 240 : 480)}" alt="" width="${w}" height="${h}" style="border-radius:${r == null ? 8 : r}px;display:block;object-fit:cover;width:${typeof w === 'number' ? w + 'px' : w};height:${h}px;background:#EFE6DA" />`
  : `<svg class="img" width="${w}" height="${h}" viewBox="0 0 60 60" preserveAspectRatio="xMidYMid slice" style="border-radius:${r == null ? 8 : r}px;display:block"><rect width="60" height="60" fill="#EFE6DA"/><path d="M23 13.5l7-3 7 3 8 6-4 6-4-3v26H23V22.5l-4 3-4-6z" fill="#CDB89A"/><path d="M30 10.5v11" stroke="#B59C7C" stroke-width="1"/></svg>`;
const PH = (inner, style) => `<div class="ph" style="${style}"><div class="scr">${inner}</div></div>`;
const WAH = `<div class="wah"><span class="wav">A</span><span>Aarna Studio</span></div>`;
const CUR = (x, y, fx, fy, d) => `<i class="cur" style="left:${x}px;top:${y}px;--fx:${fx}px;--fy:${fy}px;animation-delay:${d || 0}s"></i>`;
const STORE = (inner) => `<div class="pp">${inner}</div>`;
const orderConf = `Hi Priya, thank you for your order <b>#1042</b> from Aarna Studio. Your order total is <b>₹1,299.00</b>. We have received your order and are getting it ready.`;
const cartMsg = `Hi Priya, you left <b>Linen kurta</b> in your cart at Aarna Studio. You can finish your order here: <span style="color:#027EB5">aarna.in/cart</span> (your items are saved).`;
// Phone OTP (phase W6d): the shopper sends the code to the store. The form's button opens WhatsApp with this
// message typed in; they press send and the form shows Number verified (backend/utils/codOtp.js IN_TEXT).
const otpOut = 'Verify my number: 482913';
const WA_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.2A8.5 8.5 0 1 1 21 12z"/></svg>';
const outBub = (cls, time) => `<div class="bub out ${cls}">${otpOut}<span class="tm">${time}<b class="tk">✓✓</b></span></div>`;
const typeIn = (text, steps, delay) => `<span style="display:inline-block;white-space:nowrap;animation:ccfft-typein 10s steps(${steps}) infinite both;animation-delay:${delay}s">${text}</span>`;

const codForm = (extra, opts) => `
  <b class="t11">Delivery details</b>
  <div class="lbl">Full name</div><div class="fld">Priya Sharma</div>
  <div class="lbl">Phone number</div><div class="fld">98765 43210</div>
  ${extra || ''}
  ${opts && opts.noBtn ? '' : `<div class="mbtn">Place order · ₹1,299</div>`}`;

// Phase 119: the COD form as shoppers really see it (backend/routes/proxy.js /cod-form), drawn to fit the
// 360×220 canvas: header, order summary with quantity, delivery details, the dark button and the trust ticks.
const TRUCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>';
const codReal = (fields) => `
  <div class="cf-h"><span class="cf-ic">${TRUCK}</span><div><div class="cf-t">Cash on Delivery</div><div class="cf-s">Pay in cash when your order arrives.</div></div></div>
  <div class="cf-sum"><div class="r"><b class="t10">Linen kurta</b><span class="cf-q"><span>−</span><span>1</span><span>+</span></span></div><div class="cf-s" style="color:#3f3f46;margin-top:1px">Price: <b>₹1,299</b></div></div>
  <div class="cf-sec">Delivery details</div>
  ${fields}
  <div class="cf-b">Place order · Pay on delivery</div>
  <div class="cf-tr"><span><b>✓</b>No advance payment</span><span><b>✓</b>Pay when it arrives</span></div>`;
const cfField = (label, value, cls) => `<div class="cf-l">${label} <i>*</i></div><div class="cf-f ${cls || ''}">${value}</div>`;
const CF_NAME_PHONE = cfField('Full name', 'Priya Sharma') + cfField('Phone number', '98765 43210');
// The product page with the COD button (its default text and colour, cod-button.liquid).
const productCard = (style, btnCls) => `<div class="w" style="${style};padding:9px">${KURTA('100%', 66, 7)}
  <div class="t10 b" style="margin-top:6px">Linen kurta</div><div class="m t10">₹1,299</div>
  <div class="mbtn l" style="height:21px;margin-top:6px">Add to cart</div>
  <div class="cbtn ${btnCls || ''}">Order with Cash on Delivery</div></div>`;

// Phase 120: a WhatsApp chat as a card that fits the 360×220 canvas (no cut-off phone): green header with the
// store and its business tick, the beige chat, and template messages with their button, as WhatsApp shows them.
const waChat = (style, inner) => `<div class="w wa" style="${style}">
  <div class="wa-h"><span class="wav">A</span><div><div><b>Aarna Studio</b><span class="wa-v">✓</span></div><div class="wa-s">Business account</div></div></div>
  <div class="wa-b">${inner}</div>
  <div class="wa-f"><span class="wa-in">Message</span><span class="wa-mic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg></span></div></div>`;

const V = {};

V.money = () => `
<div class="w" style="left:28px;top:22px;width:304px;padding:14px 16px">
  <div class="row sb"><b class="t12">Money earned</b><span class="m t10">December</span></div>
  <div class="big q d0">₹48,250</div>
  <div class="m t10 q d0">37 orders · your plan $24.99</div>
  <div class="br q d1"><span>Automation</span><i style="--w:100%"></i><b>₹21,400</b></div>
  <div class="br q d2"><span>WhatsApp</span><i style="--w:74%"></i><b>₹15,900</b></div>
  <div class="br q d3"><span>Popup</span><i style="--w:51%"></i><b>₹10,950</b></div>
</div>`;

V.ads = () => `
<div class="w" style="left:24px;top:40px;width:312px;padding:14px 16px">
  <div class="row sb"><b class="t12">From ads</b><span class="m t10">Last 30 days</span></div>
  <div class="tiles3">
    <div class="tile qs d1"><div class="num">1,284</div><div class="m t10">came from an ad</div></div>
    <div class="tile qs d2"><div class="num">412</div><div class="m t10">you can reach again</div></div>
    <div class="tile qs d3"><div class="num">96</div><div class="m t10">unlocked a price</div></div>
  </div>
</div>`;

V.customers = () => `
<div class="w" style="left:22px;top:20px;width:316px;padding:9px 0 3px">
  <div class="row sb px" style="padding-bottom:5px"><b class="t12">Customers</b><span class="m t10">2,318</span></div>
  <div class="cr q d0"><span class="av" style="background:#E0F0FF;color:#00527C">P</span><span class="nm2">Priya Sharma</span><i class="ch on">Push</i><i class="ch on">Email</i><i class="ch on">WhatsApp</i></div>
  <div class="cr q d1"><span class="av" style="background:#F1E8FF;color:#5E2DB3">R</span><span class="nm2">Rahul Verma</span><i class="ch on">Push</i><i class="ch">Email</i><i class="ch on">WhatsApp</i></div>
  <div class="cr q d2"><span class="av" style="background:#CDFEE1;color:#0C5132">S</span><span class="nm2">Sneha Patel</span><i class="ch">Push</i><i class="ch on">Email</i><i class="ch on">WhatsApp</i></div>
  <div class="cr q d3"><span class="av" style="background:#F1F1F1;color:#616161">?</span><span class="nm2 m">Anonymous visitor</span><i class="ch on">Push</i><i class="ch">Email</i><i class="ch">WhatsApp</i></div>
  <div class="cr q d4"><span class="av" style="background:#FFF1E3;color:#5E4200">A</span><span class="nm2">Anil Mehta</span><i class="ch on">Push</i><i class="ch on">Email</i><i class="ch">WhatsApp</i></div>
</div>`;

V.profile = () => `
<div class="w" style="left:24px;top:14px;width:312px;padding:12px 14px">
  <div class="row g8"><span class="av lg">PS</span><div><b class="t12">Priya Sharma</b><div class="m t10">3 orders · Push, Email, WhatsApp</div></div></div>
  <div class="cap">What they want</div>
  <div class="row g8 q d0">${KURTA(30, 30, 5)}<div><div class="t11 b">Linen kurta</div><div class="m t10">Viewed 4 times this week</div></div></div>
  <div class="cap">What's happened</div>
  <div class="ti q d1"><i></i>Came from Instagram<span class="m">2 Dec</span></div>
  <div class="ti q d2"><i></i>Added to cart<span class="m">3 Dec</span></div>
  <div class="ti q d3"><i class="ok"></i>Ordered #1042<span class="m">5 Dec</span></div>
</div>`;

V.automation = () => `
<div class="w" style="left:24px;top:22px;width:312px">
  <div class="ar q d0"><div><b>Cart left behind</b><div class="m t10">After 30 min</div></div><i class="tg on"></i></div>
  <div class="ar q d1"><div><b>Checkout left behind</b><div class="m t10">After 1 hr</div></div><i class="tg on"></i></div>
  <div class="ar q d2"><div><b>Price dropped</b><div class="m t10">At the best time for each customer</div></div><i class="tg on"></i></div>
  <div class="ar q d3"><div><b>Going quiet</b><div class="m t10">A buyer who hasn't visited in 21 days</div></div><i class="tg anim"></i></div>
</div>${CUR(305, 167, 30, 40, 0)}`;

V.whatsapp = () => `
${waChat('left:16px;top:6px;width:176px;height:208px', `<div class="day q d0">Today</div>
  <div class="bub q d1">${orderConf}<span class="tm">10:12 am</span><span class="bt">View order</span></div>`)}
<div class="w wa-set" style="left:202px;top:36px;width:144px">
  <div class="wr"><span>Order confirmation</span><i class="tg on"></i></div>
  <div class="wr"><span>Abandoned cart</span><i class="tg on"></i></div>
  <div class="wr dim"><span>Back in stock</span><span class="soon">Soon</span></div>
</div>
<div class="w q d2" style="left:202px;top:136px;width:144px;padding:7px 10px;font-size:9.5px"><b>+91 98200 41177</b><div class="m t9">Your own number</div></div>`;

V.sent = () => `
<div class="w" style="left:22px;top:22px;width:316px;padding:6px 0 2px">
  <div class="row sb px" style="padding-bottom:4px"><b class="t12">Sent messages</b><span class="m t10">Today</span></div>
  <div class="sr q d0"><span class="ci">${svg('bell')}</span><div><b>Cart left behind</b> <span class="m">· Priya</span></div><span class="pill p-blue">clicked</span></div>
  <div class="sr q d1"><span class="ci">${svg('mail')}</span><div><b>Price dropped</b> <span class="m">· Rahul</span></div><span class="pill p-blue">opened</span></div>
  <div class="sr q d2"><span class="ci" style="background:#E7F8EE;color:#1F7A4D">${svg('chat')}</span><div><b>Abandoned cart</b> <span class="m">· Sneha</span></div><span class="pill p-green">converted · ₹1,299</span></div>
  <div class="sr q d3"><span class="ci">${svg('bell')}</span><div><b>Keeps coming back</b> <span class="m">· Anil</span></div><span class="pill p-grey">scheduled</span></div>
</div>`;

V.queue = () => `
<div class="w" style="left:22px;top:26px;width:316px;padding:6px 0 2px">
  <div class="row sb px" style="padding-bottom:4px"><b class="t12">Queue</b><span class="row g4 m t10"><span style="width:12px;height:12px;display:inline-flex;animation:ccfft-clock 4s linear infinite">${svg('clock', 2)}</span>3 waiting</span></div>
  <div class="sr q d0"><span class="ci">${svg('bell')}</span><div><b>Cart left behind</b><div class="m t10">Push · Priya</div></div><span class="pill p-amber">in 12 min</span></div>
  <div class="sr q d1"><span class="ci">${svg('mail')}</span><div><b>Christmas email</b><div class="m t10">Email · 1,940 people</div></div><span class="pill p-grey">24 Dec, 10:00</span></div>
  <div class="sr q d2"><span class="ci">${svg('mail')}</span><div><b>Three days after buying</b><div class="m t10">Email · Rahul</div></div><span class="pill p-grey">Tomorrow</span></div>
</div>`;

V.festival = () => `
<div class="w" style="left:20px;top:24px;width:150px;padding:10px 12px">
  <b class="t11">Coming up</b>
  <div class="ar q d0" style="padding:7px 0;border-top:0"><div><b>Christmas</b><div class="m t10">25 Dec · in 4 days</div></div></div>
  <div class="ar q d1" style="padding:7px 0"><div><b>New Year</b><div class="m t10">1 Jan · in 11 days</div></div></div>
  <div class="ar q d2" style="padding:7px 0"><div><b>Lohri</b><div class="m t10">13 Jan · in 23 days</div></div></div>
</div>
<div class="w" style="left:184px;top:16px;width:156px;padding:8px">
  <div class="t9 b" style="letter-spacing:.08em;text-align:center">AARNA</div>
  <div style="position:relative;height:70px;border-radius:6px;background:#F1F1F1;margin-top:6px;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#8A8A8A;font-size:9px">Offer photo
    <div class="qf d1" style="position:absolute;inset:0;background:linear-gradient(135deg,#B91C1C,#7F1D1D);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:12px;text-align:center;line-height:1.2">${SALEPHOTO()}<span style="position:relative">Christmas sale<br><span style="font-size:9px;font-weight:600">20% off</span></span></div>
  </div>
  <div class="t10 b" style="margin-top:7px">Merry Christmas, Priya</div><div class="sk" style="width:90%"></div><div class="sk" style="width:70%"></div>
  <div class="mbtn" style="background:#B91C1C">Shop the sale</div>
</div>`;

V.activity = () => `
<div class="w" style="left:24px;top:22px;width:312px;padding:12px 14px">
  <div class="row sb"><b class="t12">Activity</b><span class="m t10">Today</span></div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px">
    <div class="tile qs d0"><div class="m t10">Added to cart</div><div class="num">128</div></div>
    <div class="tile qs d1"><div class="m t10">Started checkout</div><div class="num">64</div></div>
    <div class="tile qs d2"><div class="m t10">Purchased</div><div class="num">31</div></div>
    <div class="tile qs d3"><div class="m t10">Revisited</div><div class="num">210</div></div>
  </div>
</div>`;

V.playwin = () => `
<div class="w" style="left:22px;top:20px;width:150px;padding:10px">
  ${KURTA(130, 72, 6)}
  <div class="t10 b" style="margin-top:6px">Linen kurta</div><div class="m t10">₹1,299</div>
  <div class="mbtn" style="margin-top:6px">Spin to win a discount</div>
</div>
<div style="position:absolute;left:210px;top:38px;width:120px;display:flex;flex-direction:column;align-items:center">
  <span class="wpin" style="top:-8px;left:53px;z-index:2"></span>
  <div class="wheel"></div>
</div>
<div class="w qs d6" style="left:192px;top:150px;width:156px;padding:8px 10px;text-align:center">
  <div class="t10 b">You won 10% off</div><div class="code" style="margin-top:2px">PLAY-8K2D</div>
</div>`;

V.size = () => `
<div class="w" style="left:22px;top:22px;width:146px;padding:10px">
  ${KURTA(126, 70, 6)}
  <div class="t10 b" style="margin-top:6px">Linen kurta</div>
  <div class="szc"><span>S</span><span class="sel">M</span><span>L</span><span>XL</span></div>
  <div class="t10 b" style="margin-top:7px;text-decoration:underline">Find my size</div>
</div>
<div class="w" style="left:180px;top:22px;width:158px;padding:10px">
  <div class="lbl" style="margin-top:0">Chest</div><div class="fld"><span class="typing" style="display:inline-block;animation:ccfft-typein 10s steps(6) infinite both">38 in</span></div>
  <div class="lbl">Waist</div><div class="fld"><span style="display:inline-block;animation:ccfft-typein 10s steps(6) infinite both;animation-delay:.6s">32 in</span></div>
  <div class="row sb qs d4" style="margin-top:8px"><span class="t10">Your size</span><span class="pill p-green" style="font-size:11px">M</span></div>
  <div class="row g6 q d5" style="margin-top:8px">
    ${['Slim', 'Average', 'Curvy'].map((t, i) => `<div style="flex:1;text-align:center;font-size:8px;${i === 1 ? 'font-weight:650' : 'color:#616161'}"><div style="height:30px;border-radius:5px;background:#F7F2EA;box-shadow:inset 0 0 0 1px ${i === 1 ? '#303030' : '#E3E3E3'};display:flex;align-items:flex-end;justify-content:center"><svg width="16" height="26" viewBox="0 0 16 26"><circle cx="8" cy="5" r="3.2" fill="#CDB89A"/><path d="M${4 - i} 10h${8 + 2 * i}l1 14H${3 - i}z" fill="#CDB89A"/></svg></div>${t}</div>`).join('')}
  </div>
</div>`;

V.bis = () => `
<div class="w" style="left:22px;top:22px;width:170px;padding:10px">
  ${KURTA(150, 70, 6)}
  <div class="t10 b" style="margin-top:6px">Linen kurta</div>
  <div class="szc"><span>S</span><span>M</span><span class="out">L</span><span>XL</span></div>
  <div class="mbtn l">Notify me when L is back</div>
</div>
<div class="w" style="left:204px;top:22px;width:134px;padding:10px">
  <b class="t10">Waiting</b>
  <div class="ti q d0" style="margin-top:5px"><i style="background:#1F7A4D"></i>Priya · WhatsApp</div>
  <div class="ti q d1"><i style="background:#303030"></i>Rahul · Push</div>
  <div class="ti q d2"><i style="background:#2C6ECB"></i>Sneha · Email</div>
</div>
<div class="toastv qs d5" style="left:192px;top:150px;width:156px"><span class="ai2">A</span><div><b>Back in stock</b><div class="m">Linen kurta, size L</div></div></div>`;

V.pricedrop = () => `
<div class="w" style="left:30px;top:22px;width:170px;padding:10px">
  ${KURTA(150, 82, 6)}
  <div class="t10 b" style="margin-top:6px">Linen kurta</div>
  <div class="row g6" style="margin-top:2px">
    <span class="t11 b" style="position:relative">₹1,499<i style="position:absolute;left:0;top:50%;height:1.5px;background:#C70A24;animation:ccfft-strike 10s infinite both;animation-delay:1.1s"></i></span>
    <span class="t11 b q d3" style="color:#C70A24">₹1,199</span>
  </div>
  <div class="mbtn l">Notify me if the price drops</div>
</div>
<div class="toastv qs d4" style="left:186px;top:120px;width:150px"><span class="ai2">A</span><div><b>Price dropped</b><div class="m">Linen kurta is now ₹1,199</div></div></div>`;

const PINROWS = (date, cod) => `<div class="row g6 q d2" style="margin-top:9px"><span style="width:14px;height:14px;color:#15803D">${TRUCK}</span><span class="t10">Estimated delivery by <b>${date}</b></span></div>
  <div class="row g6 q d3" style="margin-top:6px"><span style="width:14px;height:14px;color:#15803D">${svg('money', 1.9)}</span><span class="t10">${cod}</span></div>`;
const PINBOX = (pos, rows) => `<div class="w" style="${pos};padding:12px 14px">
  <b class="t11">Check delivery date</b>
  <div class="row g6" style="margin-top:7px;height:30px;border:1px solid #D4D4D4;border-radius:7px;padding:0 9px"><span style="width:14px;height:14px;color:#555">${svg('pin', 1.9)}</span><span class="t11">395010</span><span class="m t10 q d1" style="margin-left:auto">Surat, Gujarat</span></div>
  ${rows}</div>`;
V.pincode = () => PINBOX('left:55px;top:42px;width:250px', PINROWS('Thu, 24 Dec', 'Cash on Delivery available'));

// Order tracking: the shopper's page, one step lighting up after the other.
const TRKSTEPS = `${[['Order placed', '18 Dec', 1], ['Shipped', '19 Dec', 1], ['Out for delivery', 'Today', 1], ['Delivered', '', 0]].map(([t, d, on], i) => `<div class="row g8 q d${i}" style="height:23px"><span style="width:12px;height:12px;border-radius:50%;flex-shrink:0;${on ? 'background:#303030' : 'border:1.5px solid #B5B5B5'}"></span><span class="t10${on ? ' b' : ' m'}">${t}</span><span class="t10 m" style="margin-left:auto">${d}</span></div>`).join('')}`;
const TRKCASH = `<div class="row g8 q d4" style="margin-top:6px;border:1px solid #E3E3E3;border-radius:7px;padding:7px 9px"><span style="width:14px;height:14px">${svg('money', 1.9)}</span><span class="t10">Keep ready in cash</span><b class="t11" style="margin-left:auto">₹1,299</b></div>`;
V.tracking = () => `<div class="w" style="left:55px;top:18px;width:250px;padding:12px 14px">
  <div class="row" style="justify-content:space-between;margin-bottom:5px"><b class="t11">Out for delivery</b><span class="m t10">Order #1042</span></div>
  ${TRKSTEPS}${TRKCASH}</div>`;

V.reels = () => `
<div class="row g8" style="position:absolute;left:22px;top:22px">
  ${['#C26A4A', '#4A7BC2', '#7A4AC2', '#2E8B6A'].map((c, i) => `<span class="q d${i}" style="width:34px;height:34px;border-radius:50%;padding:2px;background:linear-gradient(135deg,#F59E0B,#DB2777)"><span style="display:block;width:100%;height:100%;border-radius:50%;border:2px solid #fff;background:${c};position:relative;overflow:hidden;box-sizing:border-box">${FILL(i)}</span></span>`).join('')}
</div>
<div class="w qs d3" style="left:196px;top:14px;width:126px;height:192px;padding:0;overflow:hidden;background:#1F2937">
  <div style="position:absolute;inset:0;background:linear-gradient(180deg,#4B5563,#111827)">${FILL(0)}</div>
  <div style="position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);color:#fff;opacity:.9">${'<svg width="34" height="34" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="rgba(255,255,255,.25)"/><path d="M10 8v8l6-4z" fill="#fff"/></svg>'}</div>
  <div style="position:absolute;left:8px;right:8px;bottom:8px;background:#fff;border-radius:8px;padding:6px;display:flex;gap:6px;align-items:center">
    ${KURTA(28, 28, 5)}<div style="flex:1;min-width:0"><div class="t10 b" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Linen kurta</div><div class="t10">₹1,499</div></div>
  </div>
</div>
<div class="toastv qs d5" style="left:28px;top:150px;width:150px"><span class="ai2">A</span><div><b>Added to cart</b><div class="m">From a reel</div></div></div>`;

V.reviews = () => `
<div class="w" style="left:22px;top:20px;width:316px;padding:12px 14px">
  <div class="row g8"><span style="font-size:22px;font-weight:700;letter-spacing:-.02em">4.8</span><div><div class="stars">★★★★★</div><div class="m t10">126 reviews</div></div></div>
  <div class="q d1" style="border-top:1px solid #F1F1F1;margin-top:9px;padding-top:9px">
    <div class="row g6"><b class="t10">Priya S.</b><span class="pill p-green">Verified owner</span><span class="stars" style="margin-left:auto">★★★★★</span></div>
    <div class="t10" style="margin-top:4px">Lovely fabric and true to size. Ordering another colour.</div>
    <div class="row g6" style="margin-top:6px"><span class="thumb">${KURTA(30, 30, 0)}</span>${THUMB(1, 'linear-gradient(135deg,#D6E6F5,#8FB3D9)')}<span class="m t10" style="margin-left:auto">Helpful · 12</span></div>
  </div>
  <div class="q d3" style="border-top:1px solid #F1F1F1;margin-top:8px;padding-top:8px">
    <div class="row g6"><b class="t10">Rahul V.</b><span class="pill p-green">Verified owner</span><span class="stars" style="margin-left:auto">★★★★☆</span></div>
    <div class="t10" style="margin-top:4px">Good quality. Delivery was quick.</div>
  </div>
</div>`;

V.cod = () => `
${productCard('left:16px;top:25px;width:146px')}
<div class="w cf qs d2" style="left:174px;top:6px;width:172px;padding:7px 9px">${codReal(CF_NAME_PHONE)}</div>
${CUR(80, 168, 30, 40, 0.2)}`;

V.otp = () => `
<div class="w cf" style="left:16px;top:8px;width:172px;padding:9px 10px">
  <div class="cf-sec" style="margin-top:0">Delivery details</div>
  ${cfField('Phone number', '98765 43210')}
  <div style="position:relative;height:22px;margin-top:6px">
    <div class="cf-b qx d3" style="position:absolute;inset:0;margin:0">${WA_IC}Verify on WhatsApp</div>
    <div class="cf-ok qf d3" style="position:absolute;inset:0">✓ Number verified</div>
  </div>
  <div class="cf-l">Full name <i>*</i></div><div class="cf-f">${typeIn('Priya Sharma', 12, 3.9)}</div>
  <div class="cf-l">Full address <i>*</i></div><div class="cf-f">${typeIn('12 MG Road, Pune', 16, 4.1)}</div>
  <div class="cf-b">Place order · Pay on delivery</div>
</div>
${waChat('left:196px;top:6px;width:152px;height:208px', `<div class="day q d0">Today</div>${outBub('qs d6', '10:14 am')}`)}
${CUR(70, 74, 40, 60, 0)}`;

V.prepaid = () => `
<div class="w" style="left:44px;top:18px;width:272px;padding:12px 14px">
  <b class="t11">Payment</b>
  <div class="opt sel q d0"><span class="rd"></span><div><b>Pay online and save ₹65</b><div class="m t9">UPI, cards, wallets</div></div><span class="r">₹1,234</span></div>
  <div class="opt q d1"><span class="rd"></span><div><b>Cash on delivery</b><div class="m t9">Pay when it arrives</div></div><span class="r">₹1,299</span></div>
  <div class="mbtn q d2" style="margin-top:10px">Pay ₹1,234 online</div>
</div>`;

V.partial = () => `
<div class="w" style="left:44px;top:24px;width:272px;padding:12px 14px">
  <b class="t11">Payment</b>
  <div class="opt sel"><span class="rd"></span><div><b>Pay ₹199 now, ₹1,100 on delivery</b></div></div>
  <div class="split"><i style="flex:0 0 22%;background:#303030;color:#fff;animation:ccfft-cdl 10s cubic-bezier(.2,.7,.2,1) infinite both">₹199 online</i><i style="flex:1;background:#F1F1F1;color:#616161">₹1,100 cash on delivery</i></div>
  <div class="mbtn q d3" style="margin-top:10px">Pay ₹199 at checkout</div>
</div>`;

V.fake = () => `
<div class="w" style="left:24px;top:16px;width:312px;padding:10px 12px">
  <div class="row g8"><b class="t11">#1043</b><span class="m t10">Rahul V. · ₹2,450 · COD</span><span class="pill p-red qs d1" style="margin-left:auto">Refused before</span></div>
  <div class="t10 b" style="margin-top:10px">When a risky phone or address orders again</div>
  <div class="opt sel"><span class="rd"></span>Only warn me</div>
  <div class="opt"><span class="rd"></span>Ask them to pay online</div>
  <div class="opt"><span class="rd"></span>Block cash on delivery</div>
</div>`;

V.upsell = () => `
<div class="w" style="left:44px;top:14px;width:272px;padding:10px 12px">
  <div class="row g8">${KURTA(34, 34, 5)}<div><div class="t10 b">Linen kurta</div><div class="m t10">₹999</div></div></div>
  <div class="opt"><span class="rd"></span><b>Buy 1</b><span class="r">₹999</span></div>
  <div class="opt sel"><span class="rd"></span><div><b>Buy 2</b> <span class="pill p-green">Save 10%</span></div><span class="r">₹1,798</span></div>
  <div class="opt"><span class="rd"></span><div><b>Buy 3</b> <span class="pill p-green">Save 15%</span> <span class="pill p-grey">Best value</span></div><span class="r">₹2,547</span></div>
  <div class="mbtn q d2" style="margin-top:8px">Add 2 to cart · you save ₹200</div>
</div>`;

V.popupoffer = () => `
<div class="tix qs d0" style="left:40px;top:30px;transform:rotate(-6deg);--hole:#FCFAF6"><span class="t9 m">10% off for subscribing</span><span class="code">PUSH-A1B2C3</span></div>
<div class="tix qs d1" style="left:110px;top:80px;transform:rotate(2deg);--hole:#FCFAF6"><span class="t9 m">10% off for subscribing</span><span class="code">EMAIL-K7M2Q9</span></div>
<div class="tix qs d2" style="left:180px;top:128px;transform:rotate(-2deg);--hole:#FCFAF6"><span class="t9 m">10% off for subscribing</span><span class="code">PUSH-R4T8W1</span></div>`;

V.birthday = () => `
<div class="w" style="left:24px;top:30px;width:140px;padding:10px">
  <b class="t10">Your birthday</b>
  <div class="row g4" style="margin-top:6px"><div class="fld" style="flex:1;margin:0">14</div><div class="fld" style="flex:1.4;margin:0">March</div></div>
  <div class="mbtn">Save</div>
</div>
<div class="w qs d3" style="left:178px;top:20px;width:160px;padding:10px">
  <div class="t9 m">12 Mar · Email</div>
  <div class="t11 b" style="margin-top:3px">Happy birthday, Priya 🎂</div>
  <div class="t10" style="margin-top:3px">A gift from Aarna Studio: 15% off.</div>
  <div class="tix" style="position:relative;width:auto;height:auto;margin-top:8px;padding:7px 10px;box-shadow:inset 0 0 0 1px #E3E3E3;--hole:#fff"><span class="code" style="font-size:10px">BDAY-7K2M</span></div>
</div>`;

V.priceeditor = () => `
<div class="w" style="left:24px;top:14px;width:312px;padding:10px 12px">
  <b class="t11">Price editor</b>
  ${[['Linen kurta', '₹1,199'], ['Cotton kurta', '₹1,299'], ['Silk dupatta', '₹1,099']].map(([n, p], i) => `
  <div class="ar" style="padding:6px 0;${i === 0 ? 'border-top:0;margin-top:4px' : ''}"><span class="ck">✓</span>${KURTA(22, 22, 4, i)}<div class="t10 b">${n}</div>
    <span style="position:relative;width:46px;text-align:right" class="t10 b"><span class="qx d4" style="position:absolute;right:0">${p}</span><span class="qf d4">₹999</span></span></div>`).join('')}
  <div class="row g8" style="margin-top:6px"><div class="fld" style="margin:0;flex:1"><span class="m">New price</span><b style="margin-left:auto">₹999</b></div><span class="mbtn" style="margin:0;padding:0 10px">Apply to 3 products</span></div>
</div>${CUR(270, 178, -40, -30, 1.2)}`;

const langs = [
  ['English', 'Your Linen kurta is still in your cart.'],
  ['Hinglish', 'Aapka Linen kurta abhi bhi cart mein hai.'],
  ['Hindi', 'आपका लिनन कुर्ता अभी भी कार्ट में है।'],
  ['Gujarati', 'તમારો લિનન કુર્તો હજી કાર્ટમાં છે.']
];
V.voice = () => `
<div class="w" style="left:24px;top:16px;width:312px;padding:12px 14px">
  <div class="t10 b">Tone</div>
  <div class="row g8" style="margin-top:5px;font-size:10px"><span class="row g4"><span class="rd sel"></span>Friendly</span><span class="row g4"><span class="rd"></span>Direct</span><span class="row g4"><span class="rd"></span>Playful</span></div>
  <div class="t10 b" style="margin-top:10px">Language</div>
  <div class="row g8" style="margin-top:5px;font-size:10px">${langs.map(([l], i) => `<span class="row g4" style="position:relative"><span class="rd"></span><span class="rd sel lsel l${i}" style="position:absolute;left:0"></span>${l}</span>`).join('')}</div>
  <div class="lang" style="margin-top:10px">${langs.map(([, t], i) => `<div class="l${i}"><div class="bub" style="box-shadow:inset 0 0 0 1px #E3E3E3;font-size:10.5px;padding:8px 10px;border-radius:2px 10px 10px 10px">${t}</div></div>`).join('')}</div>
</div>`;

V.often = () => `
<div class="w" style="left:24px;top:26px;width:312px;padding:12px 14px">
  <div class="row sb"><b class="t11">Most messages per customer</b><span class="t10 b">1 a day · 3 a week</span></div>
  <div class="row g6" style="margin-top:8px">${[1, 1, 1, 0, 0, 0, 0].map((on, i) => `<span class="q d${i}" style="flex:1;height:16px;border-radius:4px;background:${on ? '#303030' : '#F1F1F1'}"></span>`).join('')}</div>
  <div class="row sb" style="margin-top:14px"><b class="t11 row g4"><span style="width:12px;height:12px;display:inline-flex">${svg('moon', 2)}</span>Quiet hours</b><span class="t10 b">10 pm – 8 am</span></div>
  <div style="position:relative;height:16px;border-radius:4px;background:#F7F7F7;margin-top:8px;box-shadow:inset 0 0 0 1px #EBEBEB">
    <span class="night" style="left:0;width:33.3%"></span><span class="night" style="left:91.6%;width:8.4%"></span>
    <span class="dial" style="left:33%;animation:ccfft-cdl 10s infinite both"></span>
  </div>
  <div class="row sb m t9" style="margin-top:3px"><span>12 am</span><span>8 am</span><span>12 pm</span><span>10 pm</span></div>
</div>`;

V.plans = () => `
<div class="w" style="left:24px;top:22px;width:312px;padding:12px 14px">
  <div class="row sb"><b class="t12">Plans and usage</b><span class="pill p-grey" style="font-size:10px">Growth · $24.99</span></div>
  <div class="usage"><div class="row sb"><span>COD orders</span><span class="m">212 · unlimited</span></div><div class="tr"><i style="--w:100%;background:#29845A"></i></div></div>
  <div class="usage"><div class="row sb"><span>Messages</span><span class="m">3,410 of 25,000</span></div><div class="tr"><i style="--w:14%"></i></div></div>
  <div class="usage"><div class="row sb"><span>Subscribers</span><span class="m">8,920 of 25,000</span></div><div class="tr"><i style="--w:36%"></i></div></div>
</div>`;

/* Walkthrough scenes (step-specific) */
const S = {};
// Phase 121: Prepaid offer, Fake order check and Upsell offers get their own picture for every tour step.
S.prepaid = [
  () => `<div class="w" style="left:50px;top:22px;width:260px;padding:12px 14px">
    <div class="row sb"><b class="t11">Pay online and save</b><i class="tg on"></i></div>
    <div class="m t9" style="margin-top:2px">Show the offer on the COD form</div>
    <div class="lbl" style="margin-top:10px">Discount type</div>
    <div class="seg"><span class="on">Percentage</span><span>Fixed amount (₹)</span></div>
    <div class="lbl" style="margin-top:8px">Discount (%)</div>
    <div class="fld hlb qs d2" style="justify-content:space-between"><span>5</span><span class="m">%</span></div>
  </div>${CUR(200, 150, -40, -16, 0.6)}`,
  () => `<div class="w" style="left:50px;top:24px;width:260px;padding:12px 14px">
    <b class="t11">Limits</b>
    <div class="lbl" style="margin-top:8px">Maximum discount (₹, 0 = no limit)</div>
    <div class="fld q d1"><span class="m" style="margin-right:6px">₹</span>100</div>
    <div class="lbl">Minimum order (₹, 0 = every order)</div>
    <div class="fld q d2"><span class="m" style="margin-right:6px">₹</span>499</div>
    <div class="t9 m qs d4" style="margin-top:8px">A ₹1,299 order saves <b style="color:#29845A">₹65</b>.</div>
  </div>`,
  () => `<div class="w cf" style="left:76px;top:22px;width:208px;padding:9px 10px">
    <div class="cf-h"><span class="cf-ic">${TRUCK}</span><div><div class="cf-t">Cash on Delivery</div><div class="cf-s">Pay in cash when your order arrives.</div></div></div>
    <div class="cf-sec">Payment · Linen kurta</div>
    <div class="opt sel qs d1"><span class="rd"></span><div><b>Pay online and save ₹65</b><div class="m t9">UPI, cards, wallets</div></div><span class="r">₹1,234</span></div>
    <div class="opt q d1"><span class="rd"></span><div><b>Cash on delivery</b><div class="m t9">Pay when it arrives</div></div><span class="r">₹1,299</span></div>
    <div class="cf-b q d3">Pay online · ₹1,234</div>
  </div>`,
  () => `<div class="w" style="left:40px;top:26px;width:280px;padding:12px 14px">
    <div class="row sb"><b class="t11">Results</b><span class="m t9">Last 30 days</span></div>
    <div class="stg">
      <div class="st q d0"><div class="m t9">Chose to pay online</div><b>42</b></div>
      <div class="st q d1"><div class="m t9">Prepaid orders</div><b>38</b></div>
      <div class="st q d2"><div class="m t9">Prepaid sales</div><b>₹49,362</b></div>
      <div class="st q d3"><div class="m t9">Discount given</div><b>₹2,470</b></div>
    </div>
  </div>`
];

S.fake = [
  () => `<div class="w" style="left:36px;top:30px;width:288px;padding:12px 14px">
    <div class="row g8"><b class="t11">#1038</b><span class="m t10">Rahul V. · ₹2,450 · COD</span><span class="pill p-grey" style="margin-left:auto">Returned</span></div>
    <div class="m t9" style="margin-top:4px">12 Station Road, Indore · 98••• ••847</div>
    <div class="row g8" style="margin-top:12px">
      <div class="mbtn l hlb" style="margin:0;flex:1">Parcel refused</div>
      <div class="mbtn l" style="margin:0;flex:1">Fake order</div>
    </div>
    <div class="t10 qs d3" style="margin-top:10px"><span class="pill p-red">Parcel refused</span> <span class="m t9">Marked just now</span></div>
  </div>${CUR(110, 150, -20, -40, 0.5)}`,
  () => `<div class="w" style="left:28px;top:20px;width:304px;padding:6px 0 4px">
    <div class="row sb px" style="padding-bottom:4px"><b class="t11">COD orders</b><span class="m t9">Today</span></div>
    <div class="fo flg qs d1"><div><b>#1043</b> <span class="m">Rahul V.</span><div class="t9" style="color:#C70A24;margin-top:2px">Same phone as a refused order</div></div><span class="pill p-red">Refused before</span></div>
    <div class="fo q d0"><div><b>#1042</b> <span class="m">Priya S.</span></div><span class="m">₹1,299</span></div>
    <div class="fo q d0"><div><b>#1041</b> <span class="m">Anita K.</span></div><span class="m">₹899</span></div>
  </div>`,
  () => `<div class="w" style="left:12px;top:34px;width:186px;padding:10px 12px">
    <div class="t10 b">When a risky phone or address orders again</div>
    <div class="opt"><span class="rd"></span>Only warn me</div>
    <div class="opt sel qs d1"><span class="rd"></span>Ask them to pay online</div>
    <div class="opt"><span class="rd"></span>Block cash on delivery</div>
  </div>
  <div class="w q d3" style="left:210px;top:52px;width:138px;padding:10px 11px">
    <div class="m t9">On the COD form</div>
    <div class="t10" style="margin-top:4px;line-height:1.35">Please pay online to place this order.</div>
    <div class="cf-b" style="margin-top:8px">Pay online</div>
  </div>`
];

S.upsell = [
  () => `<div class="w" style="left:44px;top:14px;width:272px;padding:10px 12px">
    <b class="t11">Start from a template</b>
    <div class="opt sel hlb qs d1"><span class="rd"></span><div><b>Volume discount</b><div class="m t9">Buy 2 save 5% · 3 save 10% · 5 save 15%</div></div></div>
    <div class="opt"><span class="rd"></span><div><b>Buy X, get Y free</b><div class="m t9">Pay for 1, get 2</div></div></div>
    <div class="opt"><span class="rd"></span><div><b>Mix &amp; match set price</b><div class="m t9">Any 2 for ₹999</div></div></div>
  </div>${CUR(150, 150, -30, -80, 0.4)}`,
  () => `<div class="w" style="left:14px;top:10px;width:332px;height:200px;padding:10px;display:flex;gap:10px">
    <div style="width:118px;flex-shrink:0">${KURTA('100%', 180, 8)}</div>
    <div style="flex:1;min-width:0">
      <div class="t11 b">Linen kurta</div><div class="m t10">₹999</div>
      <div class="opt q d0"><span class="rd"></span><b>Buy 1</b><span class="r">₹999</span></div>
      <div class="opt sel qs d1"><span class="rd"></span><div><b>Buy 2</b> <span class="pill p-green">Save 10%</span></div><span class="r">₹1,798</span></div>
      <div class="opt q d0"><span class="rd"></span><div><b>Buy 3</b> <span class="pill p-green">Save 15%</span></div><span class="r">₹2,547</span></div>
      <div class="mbtn q d3" style="margin-top:7px">Add 2 to cart · save ₹200</div>
    </div>
  </div>`,
  () => `<div class="w" style="left:50px;top:18px;width:260px;padding:12px 14px">
    <b class="t11">Order summary</b>
    <div class="row g8" style="margin-top:8px">${KURTA(30, 30, 5)}<div style="flex:1"><div class="t10 b">Linen kurta</div><div class="m t9">Qty 2</div></div><span class="t10">₹1,998</span></div>
    <div class="sumr"><span class="m">Subtotal</span><span>₹1,998</span></div>
    <div class="sumr qs d2"><span style="color:#29845A">Volume discount (10%)</span><span style="color:#29845A">−₹200</span></div>
    <div class="sumr tot"><b>Total</b><b>₹1,798</b></div>
    <div class="mbtn q d3" style="margin-top:8px">Pay now</div>
  </div>`
];

// Phase 122: every other feature gets its own picture for each tour step, and the cut-off phones become cards.
const NOTE = (style, cls, ic, title, sub, bg) => `<div class="toastv ${cls}" style="${style}"><span class="ai2"${bg ? ` style="background:${bg}"` : ''}>${ic}</span><div><b>${title}</b><div class="m">${sub}</div></div></div>`;
const PCARD = (style, extra) => `<div class="w" style="${style};padding:10px">${KURTA('100%', 70, 6)}<div class="t10 b" style="margin-top:6px">Linen kurta</div>${extra}</div>`;
const AV = (l, bg, fg) => `<span class="av" style="background:${bg};color:${fg}">${l}</span>`;
const PEOPLE = [['P', 'Priya Sharma', '#F1E8FF', '#5E2DB3'], ['R', 'Rahul Verma', '#EAF4FF', '#00527C'], ['S', 'Sneha Patel', '#CDFEE1', '#0C5132'], ['A', 'Anil Mehta', '#FFF1E3', '#5E4200']];
const CHIPS = (p, e, w) => `<i class="ch${p ? ' on' : ''}">Push</i><i class="ch${e ? ' on' : ''}">Email</i><i class="ch${w ? ' on' : ''}">WhatsApp</i>`;
const SW = (c, on) => `<span class="sw" style="background:${c}${on ? ';box-shadow:0 0 0 1px #fff,0 0 0 2px #303030' : ''}"></span>`;
// The cart email, sized to fit the canvas.
const EMAILCARD = (style) => `<div class="w" style="${style};padding:10px">
  <div class="t9 b" style="letter-spacing:.08em;text-align:center">AARNA</div>
  <div class="hero" style="margin-top:6px;height:42px;position:relative;overflow:hidden">${FILL(1)}</div>
  <div class="t11 b" style="margin-top:7px">Still thinking about it?</div>
  <div class="sk" style="width:94%"></div><div class="sk" style="width:76%"></div>
  <div class="row g8" style="margin-top:7px">${KURTA(30, 30, 5)}<div style="flex:1"><div class="t10 b">Linen kurta</div><div class="m t10">₹1,299</div></div></div>
  <div class="mbtn">Complete your order</div>
</div>`;
// A store page as a card (no phone frame), with an optional popup on top.
const PAGE = (style, modal) => `<div class="w" style="${style};overflow:hidden;padding:10px">
  <div class="row g8" style="align-items:flex-start">
    <div style="width:46%;flex-shrink:0">${KURTA('100%', 110, 6)}</div>
    <div style="flex:1"><div class="t10 b">Linen kurta</div><div class="m t10">₹1,299</div><div class="szc"><span>S</span><span class="sel">M</span><span>L</span></div><div class="mbtn">Add to cart</div><div class="sk" style="margin-top:8px"></div><div class="sk" style="width:70%"></div></div>
  </div>
  <div class="sk" style="margin-top:12px"></div><div class="sk" style="width:85%"></div><div class="sk" style="width:60%"></div>
  ${modal ? `<div class="ov qf d0" style="border-radius:10px"></div>${modal}` : ''}
</div>`;
const POPBOX = (inner, w) => `<div class="popw"><div class="pop qs d2" style="width:${w || 150}px">${inner}</div></div>`;
const OFFERPOP = POPBOX(`<div class="t12 b">Get 10% off your first order</div>
  <div class="fld ph2" style="margin-top:8px">Email or WhatsApp number</div>
  <div class="mbtn">Get my code</div><div class="t9 m" style="margin-top:5px">Not now</div>`, 172);
// Sticky add to cart on a page that scrolls.
const STICKYBAR = () => `<div class="stk"><span style="width:22px;flex-shrink:0">${KURTA(22, 22, 4)}</span><div style="flex:1;min-width:0;font-size:8.5px"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Linen kurta</b><div class="m">₹1,299</div></div><span class="mbtn" style="margin:0;padding:0 9px;height:22px;white-space:nowrap">Add to cart</span></div>`;
const STICKYPAGE = (style) => `<div class="w" style="${style};overflow:hidden;padding:0">
  <div style="padding:10px;animation:ccfft-scrollpg 10s cubic-bezier(.4,0,.2,1) infinite">
    ${KURTA('100%', 110, 6)}
    <div class="t10 b" style="margin-top:7px">Linen kurta</div><div class="m t10">₹1,299</div>
    <div class="szc"><span>S</span><span class="sel">M</span><span>L</span><span>XL</span></div>
    <div class="sk" style="margin-top:9px"></div><div class="sk"></div><div class="sk" style="width:80%"></div><div class="sk"></div><div class="sk" style="width:60%"></div>
    <div class="sk" style="margin-top:9px"></div><div class="sk"></div><div class="sk" style="width:80%"></div><div class="sk"></div>
  </div>${STICKYBAR()}</div>`;

V.email = () => `${EMAILCARD('left:40px;top:10px;width:200px')}
<div class="w" style="left:254px;top:40px;width:72px;padding:10px;display:flex;flex-direction:column;gap:9px;align-items:center">
  <span class="t9 b m">Colours</span>${SW('#C9B79C', 1)}${SW('#8FB3D9')}${SW('#D98FA3')}
</div>`;
V.popup = () => PAGE('left:60px;top:8px;width:240px;height:204px', OFFERPOP);
V.sticky = () => STICKYPAGE('left:95px;top:8px;width:170px;height:204px');

S.money = [
  () => `${NOTE('left:36px;top:44px;width:200px', 'q d0', 'A', 'Your cart is waiting', 'Linen kurta · tap to finish')}
    ${NOTE('left:124px;top:112px;width:208px', 'qs d3', '✓', 'Order #1042 · ₹1,299', 'Came from Cart left behind', '#29845A')}`,
  () => V.money(),
  () => `<div class="w" style="left:50px;top:34px;width:260px;padding:14px 16px">
    <div class="row sb"><b class="t11">This month</b><span class="m t9">December</span></div>
    <div class="stg"><div class="st q d0"><div class="m t9">Money earned</div><b>₹48,250</b></div><div class="st q d1"><div class="m t9">Your plan</div><b>$24.99</b></div></div>
    <div class="pill p-green qs d3" style="margin-top:12px;font-size:10px;padding:3px 8px">About 23 times what the app costs</div>
  </div>`
];

S.ads = [
  () => `<div class="w" style="left:40px;top:24px;width:280px;padding:8px 0 4px">
    <div class="row sb px" style="padding-bottom:6px"><b class="t11">Visitors</b><span class="m t9">Today</span></div>
    ${PEOPLE.map(([l, n, bg, fg], i) => `<div class="cr q d${i}">${AV(l, bg, fg)}<span class="nm2">${n}</span>${i === 2 ? '<span class="pill p-grey">Direct</span>' : `<span class="pill p-blue">${['Instagram ad', 'Google ad', '', 'Facebook ad'][i]}</span>`}</div>`).join('')}
  </div>`,
  () => `<div class="w" style="left:50px;top:24px;width:260px;padding:14px 16px">
    <div class="m t10">Came from an ad: 1,284</div><div class="big">412</div><div class="m t10">you can reach again</div>
    <div class="br d1"><span>Push</span><i style="--w:63%"></i><b>260</b></div>
    <div class="br d2"><span>Email</span><i style="--w:29%"></i><b>118</b></div>
    <div class="br d3"><span>WhatsApp</span><i style="--w:8%"></i><b>34</b></div>
  </div>`,
  () => `${PCARD('left:34px;top:24px;width:150px', `<div class="m t10" style="text-decoration:line-through">₹1,299</div><div class="mbtn g qs d1">Unlock ₹1,099</div>`)}
    <div class="w q d3" style="left:198px;top:62px;width:132px;padding:12px 14px"><div class="m t9">Unlocked a price</div><div class="num" style="margin-top:4px">96</div><div class="m t9">ad visitors</div></div>`
];

S.customers = [
  () => V.customers(),
  () => `<div class="w" style="left:30px;top:34px;width:300px;padding:6px 0">
    <div class="cr" style="border-top:0">${AV('P', '#F1E8FF', '#5E2DB3')}<span class="nm2">Priya Sharma</span>${CHIPS(1, 1, 1)}</div>
    <div class="cr">${AV('R', '#EAF4FF', '#00527C')}<span class="nm2">Rahul Verma</span>${CHIPS(1, 0, 1)}</div>
    <div class="cr">${AV('?', '#F1F1F1', '#616161')}<span class="nm2">Anonymous visitor</span>${CHIPS(1, 0, 0)}</div>
    <div class="row g8 px qs d2" style="margin-top:8px;font-size:9px"><i class="ch on">Blue</i><span class="m">you can reach them this way</span><i class="ch">Grey</i><span class="m">not yet</span></div>
  </div>`,
  () => `<div class="w" style="left:30px;top:20px;width:300px;padding:10px 0 6px">
    <div class="row g6 px" style="padding-bottom:8px"><span class="pill p-grey" style="padding:3px 8px">Last 30 days ▾</span><span class="pill p-grey" style="padding:3px 8px">Bought</span><span class="mbtn l hlb" style="margin:0 0 0 auto;padding:0 12px;height:22px">Export</span></div>
    ${PEOPLE.slice(0, 3).map(([l, n, bg, fg]) => `<div class="cr">${AV(l, bg, fg)}<span class="nm2">${n}</span><span class="m t9">3 orders</span></div>`).join('')}
    <div class="m t9 px" style="padding-top:6px">412 customers</div>
  </div>${NOTE('left:190px;top:168px;width:150px', 'qs d4', '↓', 'customers.csv', 'Downloaded')}`
];

S.profile = [
  () => `<div class="w" style="left:40px;top:28px;width:280px;padding:8px 0 4px">
    <div class="row sb px" style="padding-bottom:6px"><b class="t11">Customers</b><span class="m t9">2,318</span></div>
    ${PEOPLE.slice(0, 3).map(([l, n, bg, fg], i) => `<div class="cr"${i === 0 ? ' style="background:#F4F9FF"' : ''}>${AV(l, bg, fg)}<span class="nm2">${n}</span><span class="m t9">›</span></div>`).join('')}
  </div>${CUR(150, 66, 60, 70, 0.3)}`,
  () => `<div class="w" style="left:40px;top:24px;width:280px;padding:12px 14px">
    <div class="row g8"><span class="av lg">PS</span><div><b class="t11">Priya Sharma</b><div class="m t9">3 orders · Push, Email, WhatsApp</div></div></div>
    <div class="cap">What they want</div>
    <div class="row g8 q d1">${KURTA(30, 30, 5)}<div style="flex:1"><b class="t10">Linen kurta</b><div class="m t9">Viewed 4 times this week</div></div></div>
    <div class="row g8 q d2" style="margin-top:7px">${KURTA(30, 30, 5, 2)}<div style="flex:1"><b class="t10">Cotton dupatta</b><div class="m t9">Viewed 2 times</div></div></div>
  </div>`,
  () => `<div class="w" style="left:40px;top:20px;width:280px;padding:12px 14px">
    <b class="t11">What’s happened</b>
    <div class="ti q d0" style="margin-top:6px"><i></i>Came from Instagram<span class="m">2 Dec</span></div>
    <div class="ti q d1"><i></i>Viewed Linen kurta<span class="m">2 Dec</span></div>
    <div class="ti q d2"><i></i>Added to cart<span class="m">3 Dec</span></div>
    <div class="ti q d3"><i></i>Got a push: Cart left behind<span class="m">3 Dec</span></div>
    <div class="ti q d4"><i class="ok"></i>Ordered #1042 · ₹1,299<span class="m">5 Dec</span></div>
    <div class="ti q d5"><i></i>Visited again<span class="m">9 Dec</span></div>
  </div>`
];

S.automation = [
  () => V.automation(),
  () => `<div class="w" style="left:50px;top:30px;width:260px">
    <div class="wr"><span>Cart left behind</span><i class="tg on"></i></div>
    <div class="wr"><span>Checkout left behind</span><i class="tg on"></i></div>
    <div class="wr"><span>Price dropped</span><i class="tg anim"></i></div>
    <div class="wr"><span>Going quiet</span><i class="tg"></i></div>
  </div>${CUR(276, 138, 40, 50, 0.4)}`,
  () => `<div class="w" style="left:50px;top:28px;width:260px;padding:12px 14px">
    <b class="t11">Cart left behind · when to send</b>
    <div class="opt"><span class="rd"></span><div><b>Soon after</b><div class="m t9">30 minutes after they leave</div></div></div>
    <div class="opt sel qs d1"><span class="rd"></span><div><b>Best time for each customer</b><div class="m t9">When they usually shop</div></div></div>
  </div>`,
  () => V.sent()
];

S.sent = [
  () => V.sent(),
  () => `<div class="w" style="left:50px;top:26px;width:260px;padding:12px 14px">
    <div class="row g8"><b class="t11">Cart left behind</b><span class="m t10">· Priya · Push</span></div>
    <div class="ti q d0" style="margin-top:8px"><i class="ok"></i>Sent<span class="m">7:07 pm</span></div>
    <div class="ti q d1"><i class="ok"></i>Opened<span class="m">7:12 pm</span></div>
    <div class="ti q d2"><i class="ok"></i>Clicked<span class="m">7:13 pm</span></div>
    <div class="ti q d3"><i class="ok"></i>Converted<span class="pill p-green">₹1,299</span></div>
  </div>`
];

S.queue = [
  () => V.queue(),
  () => `<div class="w" style="left:60px;top:34px;width:240px;padding:12px 14px">
    <div class="row sb"><b class="t11">Cart left behind</b><span class="pill p-amber">in 12 min</span></div>
    <div class="sumr q d1"><span class="m">Due</span><span>Today, 7:40 pm</span></div>
    <div class="sumr q d2"><span class="m">To</span><span>Priya Sharma</span></div>
    <div class="sumr q d3"><span class="m">Sent by</span><span>Push</span></div>
  </div>`,
  () => `<div class="w" style="left:14px;top:56px;width:158px;padding:9px 11px"><b class="t10">Queue</b>
      <div class="ti qx d1" style="margin-top:6px"><i></i>Cart left behind<span class="m">7:40</span></div>
      <div class="ti"><i></i>Christmas email<span class="m">24 Dec</span></div></div>
    <div class="w" style="left:188px;top:56px;width:158px;padding:9px 11px"><b class="t10">Sent messages</b>
      <div class="ti qs d3" style="margin-top:6px"><i class="ok"></i>Cart left behind<span class="m">7:40</span></div>
      <div class="ti"><i class="ok"></i>Price dropped<span class="m">6:02</span></div></div>`
];

S.festival = [
  () => `<div class="w" style="left:60px;top:22px;width:240px;padding:12px 14px">
    <div class="row sb"><b class="t11">Coming up</b><span class="m t9">Next 60 days</span></div>
    ${[['Christmas', '25 Dec · in 4 days'], ['New Year', '1 Jan · in 11 days'], ['Lohri', '13 Jan · in 23 days'], ['Makar Sankranti', '14 Jan · in 24 days']].map(([n, d], i) => `<div class="sumr q d${i}"><b>${n}</b><span class="m">${d}</span></div>`).join('')}
  </div>`,
  () => `<div class="w" style="left:16px;top:34px;width:152px;padding:10px 12px"><b class="t10">Christmas email</b>
      <div class="lbl">Offer photo</div><div class="upl hlb">+ Add photo</div>
      <div class="lbl">Subject</div><div class="fld">Christmas sale: 20% off</div></div>
    <div class="w qs d3" style="left:182px;top:14px;width:164px;padding:10px"><div class="t9 b" style="letter-spacing:.08em;text-align:center">AARNA</div>
      <div class="xm" style="position:relative;overflow:hidden">${SALEPHOTO()}<div style="position:relative">Christmas sale</div><span style="position:relative">20% off</span></div>
      <div class="t10 b" style="margin-top:7px">Merry Christmas, Priya</div><div class="sk"></div><div class="sk" style="width:70%"></div>
      <div class="mbtn" style="background:#B3261E">Shop the sale</div></div>`,
  () => `<div class="w" style="left:40px;top:44px;width:280px;padding:6px 0 4px">
    <div class="row sb px" style="padding-bottom:4px"><b class="t11">Queue</b><span class="m t9">2 waiting</span></div>
    <div class="fo qs d1" style="background:#F4F9FF"><div><b>Christmas email</b><div class="m t9">Email · 1,940 people</div></div><span class="pill p-blue">24 Dec, 10:00</span></div>
    <div class="fo"><div><b>Cart left behind</b><div class="m t9">Push · Priya</div></div><span class="pill p-amber">in 12 min</span></div>
  </div>`
];

S.email = [
  () => `<div class="w" style="left:40px;top:22px;width:280px;padding:6px 0 4px">
    <div class="row sb px" style="padding-bottom:4px"><b class="t11">Email templates</b></div>
    ${[['Cart left behind', 'Automatic'], ['Thank you for your order', 'Automatic'], ['Back in stock', 'Automatic'], ['Festival offer', 'You send']].map(([n, t], i) => `<div class="fo q d${i}"><b>${n}</b><span class="pill ${i === 3 ? 'p-blue' : 'p-grey'}">${t}</span></div>`).join('')}
  </div>`,
  () => `<div class="w" style="left:30px;top:18px;width:300px;padding:12px 14px">
    <b class="t11">Cart left behind</b>
    <div class="lbl">Subject</div><div class="fld">Still thinking about it?</div>
    <div class="lbl">Photo</div><div class="row g6" style="margin-top:5px">${KURTA(30, 30, 5)}<span class="mbtn l" style="margin:0;padding:0 10px;height:22px">Change</span></div>
    <div class="lbl">Colours</div><div class="row g8" style="margin-top:5px">${SW('#C9B79C', 1)}${SW('#8FB3D9')}${SW('#D98FA3')}</div>
  </div>`,
  () => `${EMAILCARD('left:80px;top:10px;width:200px')}<span class="pill p-blue qs d2" style="position:absolute;left:290px;top:20px">Preview</span>`
];

S.activity = [
  () => V.activity(),
  () => `<div class="w" style="left:30px;top:20px;width:300px;padding:12px 14px">
    <div class="row g6"><span class="pill p-grey">Today</span><span class="pill" style="background:#303030;color:#fff">Yesterday</span><span class="pill p-grey">Last 7 days</span><span class="pill p-grey">Custom</span></div>
    <div class="bars">${[30, 46, 38, 62, 80, 55, 92, 70].map((h, i) => `<i class="q d${i % 8}" style="height:${h}%"></i>`).join('')}</div>
    <div class="row sb m t9" style="margin-top:4px"><span>6 am</span><span>12 pm</span><span>6 pm</span><span>11 pm</span></div>
    <div class="row sb t10" style="margin-top:8px"><span>Added to cart <b>142</b></span><span>Purchased <b>36</b></span></div>
  </div>`
];

S.popup = [
  () => `<div class="w" style="left:20px;top:26px;width:320px;padding:12px 14px"><b class="t11">Pick a style</b>
    <div class="row g8" style="margin-top:10px">
      ${[['Classic', '#fff', '#303030', '#303030', '#fff'], ['Bold', '#1F1F1F', '#fff', '#FFB224', '#1F1F1F'], ['Match my store', '#F7F2EA', '#5B4630', '#8A6A45', '#fff']].map(([n, bg, fg, bt, btf], i) => `<div style="flex:1;text-align:center"><div class="mini${i === 2 ? ' hlb' : ''}" style="background:${bg};color:${fg}"><b>10% off</b><div style="font-size:7px;opacity:.8">your first order</div><span style="background:${bt};color:${btf}">Allow</span></div><div class="t9" style="margin-top:6px;${i === 2 ? 'font-weight:650' : 'color:#616161'}">${n}</div></div>`).join('')}
    </div></div>`,
  () => PAGE('left:60px;top:8px;width:240px;height:204px', POPBOX(`<div class="t11 b">Get 10% off your first order</div>
    <div class="mbtn">Allow notifications</div>
    <div class="t9 m" style="margin:5px 0 1px">or</div>
    <div class="fld ph2" style="margin-top:0">Email or WhatsApp number</div>
    <div class="mbtn l" style="margin-top:5px">Get my code</div>`, 160)),
  () => `<div class="w" style="left:50px;top:24px;width:260px;padding:12px 14px">
    <b class="t11">When it shows</b>
    <div class="opt sel qs d1"><span class="rd"></span>After 5 seconds</div>
    <div class="opt"><span class="rd"></span>When they try to leave</div>
    <div class="opt"><span class="rd"></span>After scrolling half the page</div>
  </div>`,
  () => `<div class="w" style="left:12px;top:34px;width:216px;height:150px;overflow:hidden;padding:0">
      <div class="bbar"><i></i><i></i><i></i></div>
      <div style="padding:8px;display:flex;gap:8px"><div style="width:40%">${KURTA('100%', 80, 5)}</div><div style="flex:1"><div class="sk"></div><div class="sk" style="width:60%"></div><div class="sk"></div></div></div>
      <div class="ov"></div><div class="popw" style="top:20px"><div class="pop" style="width:120px"><div class="t10 b">10% off your first order</div><div class="mbtn">Allow</div></div></div>
    </div>
    <div class="w" style="left:240px;top:10px;width:106px;height:200px;overflow:hidden;padding:8px;border-radius:16px">
      ${KURTA('100%', 80, 5)}<div class="sk"></div><div class="sk" style="width:60%"></div>
      <div class="ov" style="border-radius:16px"></div>
      <div class="sheet qu d0" style="padding:9px 8px 10px;text-align:center"><div class="t9 b">10% off your first order</div><div class="mbtn" style="height:20px">Allow</div></div>
    </div>`
];

S.playwin = [
  () => `<div class="w" style="left:20px;top:16px;width:320px;padding:12px 14px">
    <div class="row sb"><b class="t11">Choose a game</b><span class="m t9">10 games</span></div>
    <div class="gm">
      ${['Spin the wheel', 'Scratch card', 'Tap the product', 'Pick a box', 'Catch the product', 'Pop a lantern'].map((n, i) => `<div class="${i === 0 ? 'hlb ' : ''}q d${i}"><span class="gi gi${i}"${i === 2 || i === 4 ? ' style="position:relative;overflow:hidden"' : ''}>${i === 2 || i === 4 ? FILL(i === 2 ? 0 : 1) : ''}</span>${n}</div>`).join('')}
    </div></div>`,
  () => `<div class="w" style="left:50px;top:22px;width:260px;padding:12px 14px">
    <b class="t11">Prizes</b>
    ${[['10% off', '50%', '#7B61FF'], ['15% off', '30%', '#FFB224'], ['Free shipping', '20%', '#29845A']].map(([p, c, col], i) => `<div class="opt q d${i}">${SW(col)}<b>${p}</b><span class="r m" style="font-weight:500">Chance ${c}</span></div>`).join('')}
  </div>`,
  () => `${PCARD('left:90px;top:12px;width:180px', `<div class="m t10">₹1,299</div><div class="mbtn hlb" style="margin-top:7px">Spin to win a discount</div><div class="sk" style="margin-top:8px"></div>`)}`,
  () => `<div class="w" style="left:80px;top:28px;width:200px;padding:16px;text-align:center">
    <div class="t9 m">You won</div><div class="b" style="font-size:18px;margin-top:2px">10% off</div>
    <div class="cdbox qs d1"><span class="code">PLAY-8K2D</span></div>
    <div class="m t9" style="margin-top:8px">Works for 3 days</div>
    <div class="mbtn">Copy code</div>
  </div>`
];

S.sticky = [
  () => `<div class="w" style="left:30px;top:22px;width:300px;padding:12px 14px"><b class="t11">Pick a look</b>
    ${['Classic', 'Dark', 'Rounded'].map((n, i) => `<div class="lk${i === 1 ? ' hlb' : ''} lk${i} q d${i}"><span style="width:20px;flex-shrink:0">${KURTA(20, 20, 4)}</span><div style="flex:1"><b>Linen kurta</b> <span style="opacity:.7">₹1,299</span></div><span class="lb">Add to cart</span></div>`).join('')}
  </div>`,
  () => STICKYPAGE('left:95px;top:8px;width:170px;height:204px'),
  () => `<div class="w" style="left:50px;top:26px;width:260px;padding:12px 14px">
    <b class="t11">Show it on</b>
    <div class="opt"><span class="rd"></span>Phones</div>
    <div class="opt"><span class="rd"></span>Computers</div>
    <div class="opt sel qs d1"><span class="rd"></span>Both</div>
  </div>`
];

S.size = [
  () => `<div class="w" style="left:50px;top:22px;width:260px;padding:12px 14px"><b class="t11">Size chart · inches</b>
    <table class="tbl"><tr><th>Size</th><th>Chest</th><th>Waist</th><th>Length</th></tr>
    ${[['S', 36, 30, 40], ['M', 38, 32, 41], ['L', 40, 34, 42], ['XL', 42, 36, 43]].map((r, i) => `<tr class="q d${i}">${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>
  </div>`,
  () => `<div class="w" style="left:90px;top:20px;width:180px;padding:12px">
    <b class="t11">Find my size</b>
    <div class="lbl">Chest</div><div class="fld"><span class="typing" style="display:inline-block;animation:ccfft-typein 10s steps(6) infinite both">38 in</span></div>
    <div class="lbl">Waist</div><div class="fld"><span style="display:inline-block;animation:ccfft-typein 10s steps(6) infinite both;animation-delay:.6s">32 in</span></div>
    <div class="row sb qs d4" style="margin-top:10px"><span class="t10">Your size</span><span class="pill p-green" style="font-size:12px;padding:2px 8px">M</span></div>
  </div>`,
  () => `<div class="w" style="left:40px;top:30px;width:280px;padding:12px 14px"><b class="t11">Try-on pictures</b>
    <div class="row g8" style="margin-top:10px">${[['Slim', 34], ['Average', 44], ['Curvy', 54]].map(([n, w], i) => `<div style="flex:1;text-align:center" class="q d${i}"><div class="ton${i === 1 ? ' hlb' : ''}">${KURTA(w, 74, 0)}</div><div class="t9" style="margin-top:5px;${i === 1 ? 'font-weight:650' : 'color:#616161'}">${n}</div></div>`).join('')}</div>
  </div>`
];

S.bis = [
  () => `${PCARD('left:30px;top:22px;width:160px', `<div class="szc"><span>S</span><span>M</span><span class="out">L</span><span>XL</span></div><div class="mbtn l hlb">Notify me when L is back</div>`)}
    <div class="w qs d3" style="left:204px;top:54px;width:136px;padding:10px"><b class="t10">Notify me</b><div class="fld ph2">WhatsApp number</div><div class="mbtn">Notify me</div></div>`,
  () => `<div class="w" style="left:50px;top:28px;width:260px;padding:12px 14px">
    <div class="row sb"><b class="t11">Waiting</b><span class="m t9">Linen kurta · L</span></div>
    ${[['Priya Sharma', 'WhatsApp', '#1F7A4D'], ['Rahul Verma', 'Push', '#303030'], ['Sneha Patel', 'Email', '#2C6ECB']].map(([n, c, col], i) => `<div class="sumr q d${i}"><span class="row g6"><i style="width:8px;height:8px;border-radius:50%;background:${col}"></i>${n}</span><span class="m">${c}</span></div>`).join('')}
  </div>`,
  () => `<div class="w" style="left:50px;top:24px;width:260px;padding:12px 14px">
    <b class="t11">Size L is back · who hears first</b>
    ${[['1', 'WhatsApp', 'Right away'], ['2', 'Push', '10 minutes later'], ['3', 'Email', '30 minutes later']].map(([n, c, t], i) => `<div class="opt q d${i}"><span class="nb">${n}</span><b>${c}</b><span class="r m" style="font-weight:500">${t}</span></div>`).join('')}
  </div>`
];

S.pincode = [
  () => `<div class="w" style="left:50px;top:36px;width:260px;padding:12px 14px"><b class="t11">Delivery area</b>
    ${[['All India', '5 days'], ['Gujarat', '2 days'], ['Assam, Manipur', '8 days']].map(([a, d], i) => `<div class="opt q d${i}"><b>${a}</b><span class="r m" style="font-weight:500">${d}</span></div>`).join('')}
  </div>`,
  () => `<div class="w" style="left:50px;top:44px;width:260px;padding:12px 14px"><b class="t11">744101</b>
    <div class="wr"><span>Deliver here</span><i class="tg"></i></div>
    <b class="t11" style="display:block;margin-top:10px">Assam, Manipur</b>
    <div class="wr"><span>Cash on Delivery</span><i class="tg"></i></div>
  </div>`,
  () => V.pincode()
];

S.tracking = [
  () => `<div class="w" style="left:50px;top:44px;width:260px;padding:12px 14px">
    <div class="wr"><b class="t11">Show tracking page</b><i class="tg on"></i></div>
    <div class="wr q d1"><b class="t11">Page link</b><span class="mbtn l" style="margin:0;padding:0 10px">Add to menu</span></div>
  </div>`,
  () => `<div class="w" style="left:70px;top:24px;width:220px;padding:13px 15px"><b class="t11">Track your order</b>
    ${cfField('Order number', '#1042')}${cfField('Phone number', '98765 43210')}
    <div class="mbtn qs d2" style="margin-top:9px">Track order</div></div>`,
  () => V.tracking()
];

S.pricedrop = [
  () => `${PCARD('left:100px;top:14px;width:160px', `<div class="m t10">₹1,499</div><div class="mbtn l hlb">Notify me if the price drops</div>`)}${CUR(180, 180, 50, 30, 0.3)}`,
  () => V.pricedrop()
];

S.reviews = [
  () => `<div class="w" style="left:50px;top:26px;width:260px;padding:12px 14px"><b class="t11">Who can review</b>
    <div class="opt sel qs d1"><span class="rd"></span>Verified buyers</div>
    <div class="opt"><span class="rd"></span>Signed-in shoppers</div>
    <div class="opt"><span class="rd"></span>Anyone</div>
  </div>`,
  () => `<div class="w" style="left:14px;top:40px;width:150px">
      <div class="wr"><span>Allow photos</span><i class="tg on"></i></div>
      <div class="wr"><span>Verified owner badge</span><i class="tg on"></i></div></div>
    <div class="w qs d2" style="left:176px;top:26px;width:170px;padding:10px 12px">
      <div class="row sb"><b class="t10">Priya S.</b><span class="stars">★★★★★</span></div>
      <span class="pill p-green" style="margin-top:3px">Verified owner</span>
      <div class="t9" style="margin-top:5px">Lovely fabric and true to size.</div>
      <div class="row g6" style="margin-top:6px"><span class="thumb">${KURTA(30, 30, 0)}</span>${THUMB(1, 'linear-gradient(135deg,#D6E6F5,#8FB3D9)')}</div>
    </div>`,
  () => `<div class="w" style="left:40px;top:20px;width:280px;padding:12px 14px">
    <div class="row sb"><b class="t11">Waiting for approval</b><span class="pill p-amber">1</span></div>
    <div class="row sb" style="margin-top:8px"><b class="t10">Rahul V.</b><span class="stars">★★★★☆</span></div>
    <div class="t9">Good quality. Delivery was quick.</div>
    <div class="row g6" style="margin-top:8px"><div class="mbtn hlb" style="margin:0;flex:1">Approve</div><div class="mbtn l" style="margin:0;flex:1">Hide</div></div>
    <div class="opt" style="margin-top:10px"><span class="rd"></span>Or show reviews right away</div>
  </div>`
];

S.partial = [
  () => `<div class="w" style="left:50px;top:24px;width:260px;padding:12px 14px"><b class="t11">Partial COD</b>
    <div class="lbl">Advance</div><div class="seg" style="margin-top:5px"><span class="on">Fixed amount (₹)</span><span>Percentage</span></div>
    <div class="fld hlb qs d1" style="margin-top:8px"><span class="m" style="margin-right:6px">₹</span>199</div>
    <div class="t9 m qs d3" style="margin-top:8px">A ₹1,299 order: ₹199 now, ₹1,100 on delivery.</div>
  </div>`,
  () => `<div class="w" style="left:60px;top:14px;width:240px;padding:12px 14px"><b class="t11">Checkout</b>
    <div class="row g8" style="margin-top:8px">${KURTA(30, 30, 5)}<div style="flex:1"><b class="t10">Linen kurta</b><div class="m t9">Qty 1</div></div><span class="t10">₹1,299</span></div>
    <div class="sumr"><span>Advance, due now</span><b>₹199</b></div>
    <div class="sumr"><span class="m">Pay on delivery</span><span class="m">₹1,100</span></div>
    <div class="mbtn qs d2" style="margin-top:9px">Pay now · ₹199</div>
  </div>`,
  () => `<div class="w" style="left:50px;top:36px;width:260px;padding:12px 14px">
    <div class="row g8">${TRUCK.replace('<svg', '<svg style="width:16px;height:16px"')}<b class="t11">Order #1042 · Out for delivery</b></div>
    <div class="split"><i style="flex:0 0 22%;background:#29845A;color:#fff">₹199 paid</i><i style="flex:1;background:#F1F1F1;color:#303030">₹1,100 cash on delivery</i></div>
    <div class="t10 qs d2" style="margin-top:9px">Collect <b>₹1,100</b> in cash</div>
  </div>`
];

S.popupoffer = [
  () => `<div class="w" style="left:50px;top:30px;width:260px;padding:12px 14px">
    <div class="row sb"><b class="t11">Popup offer</b><i class="tg on"></i></div>
    <div class="lbl">Discount for subscribing</div><div class="fld hlb qs d1" style="justify-content:space-between"><span>10</span><span class="m">%</span></div>
    <div class="lbl">Code works for</div><div class="fld">7 days</div>
  </div>`,
  () => V.popupoffer()
];

S.birthday = [
  () => `<div class="w" style="left:80px;top:40px;width:200px;padding:14px">
    <b class="t11">Your birthday</b><div class="m t9">Get a gift on your day</div>
    <div class="row g6" style="margin-top:4px"><div class="fld" style="width:50px">14</div><div class="fld" style="flex:1">March</div></div>
    <div class="mbtn qs d2">Save</div>
  </div>`,
  () => `<div class="w" style="left:70px;top:30px;width:220px;padding:12px 14px">
    <div class="m t9">12 Mar · Email</div><div class="t12 b" style="margin-top:2px">Happy birthday, Priya</div>
    <div class="t10" style="margin-top:4px">A gift from Aarna Studio: 15% off.</div>
    <div class="cdbox qs d2"><span class="code">BDAY-7K2M</span></div>
    <div class="mbtn">Shop now</div>
  </div>`
];

S.priceeditor = [
  () => `<div class="w" style="left:50px;top:28px;width:260px;padding:12px 14px"><b class="t11">Pick products</b>
    ${['Linen kurta', 'Cotton kurta', 'Silk dupatta', 'Cotton saree'].map((n, i) => `<div class="row g8" style="margin-top:8px;font-size:10px">${i < 3 ? `<span class="ck qs d${i + 1}">✓</span>` : '<span class="ck" style="background:#fff;box-shadow:inset 0 0 0 1px #8A8A8A"></span>'}${KURTA(20, 20, 4, i)}<span style="flex:1">${n}</span></div>`).join('')}
  </div>`,
  () => `<div class="w" style="left:60px;top:50px;width:240px;padding:12px 14px"><b class="t11">New price</b><span class="m t9"> · 3 products</span>
    <div class="fld hlb" style="margin-top:8px"><span class="m" style="margin-right:6px">₹</span><span style="display:inline-block;white-space:nowrap;animation:ccfft-typein 10s steps(3) infinite both">999</span></div>
  </div>`,
  () => `<div class="w" style="left:50px;top:16px;width:260px;padding:12px 14px"><b class="t11">Price editor</b>
    ${['Linen kurta', 'Cotton kurta', 'Silk dupatta'].map((n, i) => `<div class="row g8" style="margin-top:7px;font-size:10px">${KURTA(20, 20, 4, i)}<span style="flex:1">${n}</span><span class="m" style="text-decoration:line-through">₹${[1299, 1199, 899][i]}</span><b>₹999</b></div>`).join('')}
    <div class="mbtn" style="margin-top:10px">Apply to 3 products</div>
  </div>${NOTE('left:170px;top:178px;width:160px', 'qs d3', '✓', 'Updated 3 products', 'New price ₹999', '#29845A')}`
];

S.voice = [
  () => `<div class="w" style="left:40px;top:22px;width:280px;padding:12px 14px"><b class="t11">Tone</b>
    ${[['Friendly', 'Hi Priya! Your kurta is still waiting for you.'], ['Direct', 'Linen kurta is in your cart. Finish your order.'], ['Playful', 'Psst… that kurta misses you!']].map(([n, t], i) => `<div class="opt${i === 0 ? ' sel' : ''}"><span class="rd"></span><div><b>${n}</b><div class="m t9">${t}</div></div></div>`).join('')}
  </div>`,
  () => `<div class="w" style="left:40px;top:40px;width:280px;padding:12px 14px"><b class="t11">Language</b>
    <div class="seg" style="margin-top:8px"><span>English</span><span class="on">Hinglish</span><span>Hindi</span><span>Gujarati</span></div>
    <div class="bub qs d2" style="margin-top:12px;max-width:100%;box-shadow:inset 0 0 0 1px #E3E3E3;border-radius:8px">Priya, aapka Linen kurta abhi bhi cart mein hai.</div>
  </div>`,
  () => `${NOTE('left:20px;top:22px;width:210px', 'q d0', 'A', 'Hi Priya! Your kurta is waiting', 'Push')}
    <div class="w q d1" style="left:70px;top:82px;width:220px;padding:8px 10px;font-size:9.5px"><div class="m t9">Email subject</div><b>Hi Priya, your Linen kurta is still here</b></div>
    <div class="bub q d2" style="position:absolute;left:150px;top:146px;width:190px;box-shadow:0 6px 18px -6px rgba(0,0,0,.25)">Hi Priya! Your Linen kurta is still in your cart.<span class="tm">WhatsApp · 7:07 pm</span></div>`
];

S.often = [
  () => `<div class="w" style="left:40px;top:44px;width:280px;padding:12px 14px">
    <b class="t11">Most messages per customer</b>
    <div class="row sb" style="margin-top:10px"><span class="t10">In a day</span><span class="seg" style="width:120px"><span>0</span><span class="on">1</span><span>2</span><span>3</span></span></div>
    <div class="row sb" style="margin-top:8px"><span class="t10">In a week</span><span class="seg" style="width:120px"><span>1</span><span>2</span><span class="on">3</span><span>5</span></span></div>
  </div>`,
  () => `<div class="w" style="left:40px;top:34px;width:280px;padding:12px 14px">
    <div class="row sb"><b class="t11">Quiet hours</b><span class="t10 b">10 pm – 8 am</span></div>
    <div style="position:relative;height:10px;margin-top:12px;background:#F1F1F1;border-radius:4px"><div class="night" style="left:0;width:33%"></div><div class="night" style="left:92%;width:8%"></div></div>
    <div class="row sb m t9" style="margin-top:4px"><span>12 am</span><span>8 am</span><span>4 pm</span><span>10 pm</span></div>
  </div>${NOTE('left:150px;top:150px;width:190px', 'qs d3', '☾', 'Cart left behind', 'Held until 8 am')}`
];

S.plans = [
  () => V.plans(),
  () => `<div class="w" style="left:14px;top:40px;width:332px;padding:12px">
    <div class="pl">
      ${[['Free', '$0'], ['Starter', '$9.99'], ['Growth', '$24.99'], ['Pro', '$49']].map(([n, p], i) => `<div class="${i === 2 ? 'cur2' : ''}${i === 3 ? ' hlb' : ''}"><div class="t9 m">${n}</div><b>${p}</b><div class="t9 m">a month</div>${i === 2 ? '<span class="pill p-green" style="margin-top:4px">Current</span>' : ''}</div>`).join('')}
    </div>
  </div>`
];

S.whatsapp = [
  () => `<div class="w" style="left:40px;top:40px;width:280px;padding:14px 16px">
    <b class="t12">WhatsApp</b>
    <div class="m t10 qx d3" style="margin-top:4px">Not connected · send from your own WhatsApp Business number</div>
    <div class="t10 qf d3" style="margin-top:-14px"><span class="pill p-green">Connected</span> <b style="margin-left:4px">+91 98200 41177</b></div>
    <div style="position:relative;height:24px;margin-top:14px">
      <div class="mbtn qx d3" style="position:absolute;left:0;top:0;margin:0;width:120px">Connect WhatsApp</div>
      <div class="mbtn l qf d3" style="position:absolute;left:0;top:0;margin:0;width:120px">Manage</div>
    </div>
  </div>${CUR(100, 112, 70, 60, 0.3)}`,
  () => `<div class="w" style="left:40px;top:34px;width:280px">
    <div class="wr" style="padding:12px 14px"><span>Order confirmation</span><span style="position:relative;width:96px;text-align:right"><span class="pill p-amber qx d2" style="position:absolute;right:0">Waiting for Meta</span><span class="pill p-green qf d2">Approved</span></span></div>
    <div class="wr" style="padding:12px 14px"><span>Abandoned cart</span><span style="position:relative;width:96px;text-align:right"><span class="pill p-amber qx d5" style="position:absolute;right:0">Waiting for Meta</span><span class="pill p-green qf d5">Approved</span></span></div>
    <div class="wr dim" style="padding:12px 14px"><span>Back in stock</span><span class="soon">Soon</span></div>
  </div>`,
  () => `<div class="w q d0" style="left:16px;top:78px;width:138px;padding:9px 10px;font-size:9.5px">
      <div class="row g8"><span class="wa-tick">✓</span><div><b>New order #1042</b><div class="m t9">₹1,299 · just now</div></div></div>
    </div>
    ${waChat('left:166px;top:6px;width:178px;height:208px', `<div class="day q d0">Today</div>
      <div class="bub qs d2">${orderConf}<span class="tm">10:12 am</span><span class="bt">View order</span></div>`)}`,
  () => `<div class="w" style="left:14px;top:66px;width:144px;padding:9px 11px;font-size:9.5px;white-space:nowrap">
      <b class="t10">Checkout left behind</b>
      <div class="ti q d0" style="margin-top:6px"><i></i>Left checkout<span class="m">7:02</span></div>
      <div class="ti q d2"><i class="ok"></i>WhatsApp sent<span class="m">7:07</span></div>
    </div>
    ${waChat('left:166px;top:6px;width:178px;height:208px', `<div class="day q d1">Today</div>
      <div class="bub qs d2">${cartMsg}<span class="tm">7:07 pm</span><span class="bt">Complete my order</span></div>`)}`
];
S.otp = [
  () => `<div class="w cf" style="left:88px;top:20px;width:184px;padding:10px 11px">
    <div class="cf-sec" style="margin-top:0">Delivery details</div>
    <div class="cf-l">Phone number <i>*</i></div><div class="cf-f">${typeIn('98765 43210', 11, 0.3)}</div>
    <div class="cf-b qs d5" style="margin-top:8px">${WA_IC}Verify on WhatsApp</div>
    <div class="cf-l" style="color:#A1A1AA">Full name</div><div class="cf-f" style="background:#FAFAFA"></div>
    <div class="cf-l" style="color:#A1A1AA">Full address</div><div class="cf-f" style="background:#FAFAFA"></div>
  </div>
  ${CUR(171, 86, 50, 60, 0.6)}`,
  () => `${waChat('left:90px;top:6px;width:180px;height:208px', `<div class="day q d0">Today</div>${outBub('qs d6', '10:14 am')}`)
    .replace('<span class="wa-in">Message</span>', `<span class="wa-in" style="position:relative"><span class="qx d2" style="color:#303030;white-space:nowrap">${otpOut}</span><span class="qf d2" style="position:absolute;left:9px">Message</span></span>`)}
  ${CUR(244, 188, -40, -60, 0.3)}`,
  () => `<div class="w cf" style="left:88px;top:6px;width:184px;padding:9px 11px">
    <div class="cf-sec" style="margin-top:0">Delivery details</div>
    ${cfField('Phone number', '98765 43210')}
    <div class="cf-ok q d0" style="height:20px;margin-top:4px">✓ Number verified</div>
    <div class="cf-l">Full name <i>*</i></div><div class="cf-f">${typeIn('Priya Sharma', 12, 0.6)}</div>
    <div class="cf-l">Full address <i>*</i></div><div class="cf-f">${typeIn('12 MG Road, Koregaon Park', 18, 0.9)}</div>
    <div class="cf-row"><div><div class="cf-l">Pincode <i>*</i></div><div class="cf-f">${typeIn('411001', 6, 1.2)}</div></div><div><div class="cf-l">City</div><div class="cf-f">${typeIn('Pune', 4, 1.4)}</div></div></div>
    <div class="cf-b q d6">Place order · Pay on delivery</div>
  </div>`,
  () => `<div class="w" style="left:44px;top:40px;width:272px;padding:14px 16px">
    <b class="t11">When to ask</b>
    <div class="opt"><span class="rd"></span>All COD orders</div>
    <div class="opt sel"><span class="rd"></span>Orders of <span class="fld" style="margin:0;height:20px;width:54px">₹ 999</span> and above</div>
  </div>`
];
S.cod = [
  () => `<div class="w" style="left:24px;top:30px;width:128px;padding:10px;font-size:9.5px">
      <b class="t10">Product page</b>
      <div class="ar" style="padding:6px 0;margin-top:4px;border-top:0">Product title</div>
      <div class="ar" style="padding:6px 0">Price</div>
      <div class="ar" style="padding:6px 0">Buy buttons</div>
      <div class="ar qs d2" style="padding:6px 0;font-weight:650">Cash on delivery button</div>
    </div>
    ${productCard('left:168px;top:24px;width:168px', 'qs d3 hlb')}`,
  () => `<div class="w cf" style="left:88px;top:6px;width:184px;height:208px;padding:0;overflow:hidden">
      <div class="cf-scroll" style="padding:9px 10px">${codReal(CF_NAME_PHONE
        + '<div class="cf-l">Full address <i>*</i></div><div class="cf-f" style="height:28px;align-items:flex-start;padding-top:4px;white-space:normal">12 MG Road, Koregaon Park</div>'
        + '<div class="cf-row"><div><div class="cf-l">Pincode <i>*</i></div><div class="cf-f">411001</div></div><div><div class="cf-l">City</div><div class="cf-f">Pune</div></div></div>')}</div>
    </div>`,
  () => `<div class="w" style="left:44px;top:32px;width:272px;padding:14px 16px">
      <div class="row g8"><b class="t12">#1043</b><span class="pill p-amber">Payment pending</span><span class="pill p-grey">Unfulfilled</span></div>
      <div class="row g8 q d1" style="margin-top:10px">${KURTA(32, 32, 5)}<div style="flex:1"><div class="t10 b">Linen kurta</div><div class="m t10">M · ₹1,299 × 1</div></div><b class="t11">₹1,299</b></div>
      <div class="row sb q d2" style="margin-top:10px;border-top:1px solid #F1F1F1;padding-top:8px"><span class="t10 m">Payment</span><b class="t10">Cash on Delivery (COD)</b></div>
    </div>`,
  () => `<div class="w" style="left:24px;top:22px;width:312px;padding:6px 0 2px">
      <div class="row sb px" style="padding-bottom:4px"><b class="t12">Orders</b><span class="m t10">Cash on delivery</span></div>
      <div class="sr q d0"><div><b>#1043</b> <span class="m">· Priya Sharma</span></div><span class="t10 b">₹1,299</span><span class="pill p-amber">Pending</span></div>
      <div class="sr q d1"><div><b>#1042</b> <span class="m">· Sneha Patel</span></div><span class="t10 b">₹2,450</span><span class="pill p-green">Delivered</span></div>
      <div class="sr q d2"><div><b>#1041</b> <span class="m">· Anil Mehta</span></div><span class="t10 b">₹899</span><span class="pill p-green">Delivered</span></div>
      <div class="sr q d3"><div><b>#1040</b> <span class="m">· Rahul Verma</span></div><span class="t10 b">₹1,750</span><span class="pill p-red">Refused</span></div>
    </div>`
];


/* ── Reels: one picture per step (phase 135) ─────────────────────────── */
const IGRAD = 'linear-gradient(135deg,#F59E0B,#DB2777 55%,#7C3AED)';
// A little "video frame": a model in a kurta on a coloured backdrop. tone = [backdrop top, backdrop bottom, kurta].
const REELART = (tone) => `<svg viewBox="0 0 90 160" preserveAspectRatio="xMidYMid slice" style="position:absolute;inset:0;width:100%;height:100%;display:block" aria-hidden="true">
  <defs><linearGradient id="rb${tone[2].slice(1)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tone[0]}"/><stop offset="1" stop-color="${tone[1]}"/></linearGradient></defs>
  <rect width="90" height="160" fill="url(#rb${tone[2].slice(1)})"/>
  <ellipse cx="45" cy="146" rx="30" ry="5" fill="rgba(0,0,0,.12)"/>
  <circle cx="45" cy="44" r="10" fill="#E8C4A2"/><path d="M35 41c1-9 19-9 20 0-3-4-17-4-20 0z" fill="#3B2A22"/>
  <path d="M33 58l12-4 12 4 9 26-7 3-4-12v56H35V75l-4 12-7-3z" fill="${tone[2]}"/>
  <path d="M45 54v22" stroke="rgba(255,255,255,.55)" stroke-width="1.2"/>
  <path d="M38 131h5v14h-5zM47 131h5v14h-5z" fill="#E8C4A2"/>
</svg>`;
const TONES = [['#FCE7F3', '#F9A8D4', '#BE185D'], ['#FEF3C7', '#FCD34D', '#B45309'], ['#EDE9FE', '#C4B5FD', '#6D28D9'], ['#CCFBF1', '#5EEAD4', '#0F766E'], ['#DBEAFE', '#93C5FD', '#1D4ED8'], ['#FFE4E6', '#FDA4AF', '#BE123C']];
// The product photo as the video frame, or the drawn one.
const REELPIC = (i) => FILL(i) || REELART(TONES[i % TONES.length]);
const REELTILE = (style, i, inner) => `<div style="position:absolute;${style};border-radius:9px;overflow:hidden;box-shadow:0 8px 18px -8px rgba(0,0,0,.35)">${REELPIC(i)}${inner || ''}</div>`;
const PLAYDOT = `<span style="position:absolute;left:5px;top:5px;width:14px;height:14px;border-radius:50%;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center"><svg width="7" height="7" viewBox="0 0 10 10"><path d="M2 1l7 4-7 4z" fill="#fff"/></svg></span>`;
const IGLOGO = (n) => `<span style="width:${n}px;height:${n}px;border-radius:${n * 0.3}px;background:${IGRAD};display:inline-flex;align-items:center;justify-content:center;flex-shrink:0"><svg width="${n * 0.62}" height="${n * 0.62}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2"><rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><circle cx="17" cy="7" r=".6" fill="#fff"/></svg></span>`;

S.reels = [
  // 1. Add a video: three ways in, then pick reels from Instagram.
  () => `<div class="w" style="left:14px;top:18px;width:150px;padding:10px 11px">
      <b class="t11">Add a reel</b>
      <div class="opt sel hlb qs d1" style="padding:6px 7px">${IGLOGO(16)}<div><b>From Instagram</b><div class="t9 m">Pick your reels</div></div></div>
      <div class="opt qs d2" style="padding:6px 7px"><span style="width:16px;height:16px;border-radius:5px;background:#EAF4FF;color:#00527C;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700">🔗</span><div><b>Paste a link</b><div class="t9 m">Reel or video link</div></div></div>
      <div class="opt qs d3" style="padding:6px 7px"><span style="width:16px;height:16px;border-radius:5px;background:#F1F1F1;display:flex;align-items:center;justify-content:center;font-size:10px">⬆</span><div><b>Upload</b><div class="t9 m">Up to 60 seconds</div></div></div>
    </div>
    <div class="w qs d2" style="left:176px;top:8px;width:170px;height:204px;padding:9px">
      <div class="row g6">${IGLOGO(14)}<b class="t10">@aarnastudio</b><span class="pill p-green" style="margin-left:auto">Connected</span></div>
      <div style="position:relative;height:142px;margin-top:7px">
        ${[0, 1, 2, 3, 4, 5].map((i) => REELTILE(`left:${(i % 3) * 51}px;top:${Math.floor(i / 3) * 72}px;width:48px;height:68px`, i,
          PLAYDOT + ([0, 2, 4].includes(i) ? `<span class="qs d${3 + i / 2}" style="position:absolute;right:4px;top:4px;width:15px;height:15px;border-radius:50%;background:#2C6ECB;color:#fff;font-size:9px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px #fff">✓</span>` : ''))).join('')}
      </div>
      <div class="mbtn qs d6" style="margin-top:5px;height:20px">Add 3 reels</div>
    </div>
    ${CUR(150, 52, 40, 60, 0.2)}`,

  // 2. Tag the products: tags pop onto the video, the picker shows what is tagged.
  () => `${REELTILE('left:28px;top:10px;width:116px;height:200px', 0, `${PLAYDOT}
      <span style="position:absolute;left:8px;right:8px;top:6px;height:2px;border-radius:2px;background:rgba(255,255,255,.4)"><i style="display:block;width:45%;height:100%;background:#fff;border-radius:2px"></i></span>
      <div class="qs d2" style="position:absolute;left:18px;top:74px;display:flex;align-items:center;gap:4px">
        <span style="width:10px;height:10px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.45)"></span>
        <span style="background:rgba(17,17,17,.78);color:#fff;font-size:8.5px;font-weight:600;padding:3px 6px;border-radius:6px;white-space:nowrap">${PRODS.length ? '' : 'Kurta · '}₹1,499</span></div>
      <div class="qs d4" style="position:absolute;left:14px;top:150px;display:flex;align-items:center;gap:4px">
        <span style="width:10px;height:10px;border-radius:50%;background:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.45)"></span>
        <span style="background:rgba(17,17,17,.78);color:#fff;font-size:8.5px;font-weight:600;padding:3px 6px;border-radius:6px;white-space:nowrap">${PRODS.length ? '' : 'Juttis · '}₹899</span></div>`)}
    <div class="w" style="left:162px;top:14px;width:184px;padding:9px 11px">
      <div class="row sb"><b class="t11">Products in the video</b><span class="m t9">2 of 3</span></div>
      <div class="ar qs d1" style="padding:7px 0;margin-top:4px">${KURTA(26, 26, 5)}<div><b class="t10" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Linen kurta</b><div class="t9 m">₹1,499 · 4 sizes</div></div><span class="ck">✓</span></div>
      <div class="ar qs d3" style="padding:7px 0">${THUMB(1, 'linear-gradient(135deg,#F3D9DF,#D98FA3)', 26)}<div><b class="t10" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Embroidered juttis</b><div class="t9 m">₹899 · 5 sizes</div></div><span class="ck">✓</span></div>
      <div class="ar" style="padding:7px 0;opacity:.55">${THUMB(2, 'linear-gradient(135deg,#D6E6F5,#8FB3D9)', 26)}<div><b class="t10" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Cotton dupatta</b><div class="t9 m">₹599</div></div><span class="rd"></span></div>
      <div class="lbl">Show on</div>
      <div class="row g6" style="margin-top:4px"><span class="pill p-blue">Home page</span><span class="pill p-blue">Product pages</span></div>
    </div>`,

  // 3. Shoppers watch and buy: the store row, the full-screen reel, Add to cart.
  () => `<div class="ph" style="left:105px;top:4px;transform:scale(.72);transform-origin:top center">
      <div class="scr" style="background:#000">
        ${REELTILE('left:0;top:0;right:0;bottom:0;border-radius:0;box-shadow:none', PRODS.length ? 0 : 2, '')}
        <span style="position:absolute;left:10px;right:10px;top:24px;height:2px;border-radius:2px;background:rgba(255,255,255,.4)"><i style="display:block;width:62%;height:100%;background:#fff;border-radius:2px"></i></span>
        <span style="position:absolute;left:50%;top:5px;width:44px;height:12px;margin-left:-22px;border-radius:8px;background:#141414"></span>
        <span style="position:absolute;right:10px;top:32px;color:#fff;font-size:11px">✕</span>
        <div style="position:absolute;left:10px;top:150px;color:#fff;font-size:9px;font-weight:650;text-shadow:0 1px 3px rgba(0,0,0,.5)">Festive edit ✨</div>
        <div class="qu" style="position:absolute;left:7px;right:7px;bottom:10px;background:#fff;border-radius:10px;padding:7px;box-shadow:0 8px 20px rgba(0,0,0,.3)">
          <div class="row g6">${KURTA(30, 30, 6)}<div style="flex:1;min-width:0"><b class="t10" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Linen kurta</b><div class="t10">₹1,499 <s class="m t9">₹1,999</s></div></div></div>
          <div class="szc"><span>S</span><span class="sel">M</span><span>L</span><span class="out">XL</span></div>
          <div class="mbtn hlb" style="margin-top:6px;height:22px">Add to cart</div>
        </div>
      </div>
    </div>
    ${CUR(171, 187, 50, 30, 0.6)}
    <div class="w qs d1" style="left:12px;top:22px;width:96px;padding:8px 9px"><div class="m t9">Reel views</div><div class="num">1,284</div><div class="t9 ok">▲ 18% this week</div></div>
    <div class="w qs d3" style="left:12px;top:104px;width:96px;padding:8px 9px"><div class="m t9">Added to cart</div><div class="num">86</div><div class="t9 m">from reels</div></div>
    <div class="toastv qs d5" style="left:240px;top:28px;width:112px;white-space:nowrap"><span class="ai2" style="background:#29845A">✓</span><div><b>Added to cart</b><div class="m">Size M</div></div></div>
    <div class="w qs d4" style="left:262px;top:120px;width:84px;padding:7px 8px;text-align:center"><div class="row g4" style="justify-content:center">${[0, 1, 2].map((i) => `<span style="width:20px;height:20px;border-radius:50%;padding:1.5px;background:${IGRAD}"><span style="display:block;position:relative;width:100%;height:100%;border-radius:50%;overflow:hidden;border:1.5px solid #fff">${REELPIC(i + 3)}</span></span>`).join('')}</div><div class="t9 m" style="margin-top:4px">On your home page</div></div>`,
];

export const VISUAL_CSS = ".ccf-ft .cv{position:absolute;left:50%;top:50%;width:360px;height:220px;margin:-110px 0 0 -180px;transform:scale(var(--k,1));font-size:11px;line-height:1.35;color:#303030;pointer-events:none}\n.ccf-ft .cv *{box-sizing:border-box}\n.ccf-ft .w{position:absolute;background:#fff;border-radius:10px;box-shadow:0 0 0 1px rgba(0,0,0,.05),0 1px 2px rgba(0,0,0,.06),0 10px 28px -10px rgba(0,0,0,.22)}\n.ccf-ft .ph{position:absolute;width:150px;height:300px;border-radius:26px;background:#141414;padding:5px;box-shadow:0 20px 40px -14px rgba(0,0,0,.4)}\n.ccf-ft .scr{border-radius:21px;background:#fff;height:100%;overflow:hidden;position:relative}\n.ccf-ft .row{display:flex;align-items:center}\n.ccf-ft .sb{justify-content:space-between}\n.ccf-ft .g4{gap:4px}.ccf-ft .g6{gap:6px}.ccf-ft .g8{gap:8px}\n.ccf-ft .m{color:#616161}.ccf-ft .t9{font-size:9px}.ccf-ft .t10{font-size:10px}.ccf-ft .t11{font-size:11px}.ccf-ft .t12{font-size:12px}.ccf-ft .b{font-weight:650}\n.ccf-ft .big{font-size:26px;font-weight:700;letter-spacing:-.02em;margin-top:6px;line-height:1.1}\n.ccf-ft .num{font-size:20px;font-weight:700;letter-spacing:-.02em}\n.ccf-ft .br{display:grid;grid-template-columns:62px 1fr 50px;align-items:center;gap:8px;margin-top:9px;font-size:10px}\n.ccf-ft .br i{display:block;height:6px;border-radius:3px;background:#F1F1F1;overflow:hidden}\n.ccf-ft .br i::after{content:\"\";display:block;height:100%;width:var(--w);background:#303030;border-radius:3px;transform-origin:left;animation:ccfft-grow 10s cubic-bezier(.2,.7,.2,1) infinite both;animation-delay:inherit}\n.ccf-ft .br b{text-align:right;font-weight:600}\n.ccf-ft .tiles3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}\n.ccf-ft .tile{border-radius:8px;background:#F7F7F7;padding:10px}\n.ccf-ft .cr{display:flex;align-items:center;gap:8px;padding:6px 12px;border-top:1px solid #F1F1F1;font-size:10.5px}\n.ccf-ft .av{width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;flex-shrink:0}\n.ccf-ft .av.lg{width:32px;height:32px;font-size:12px;background:#F1E8FF;color:#5E2DB3}\n.ccf-ft .nm2{flex:1;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.ccf-ft .ch{font-style:normal;font-size:8.5px;font-weight:600;padding:1px 5px;border-radius:5px;background:#F7F7F7;color:#B5B5B5}\n.ccf-ft .ch.on{background:#EAF4FF;color:#00527C}\n.ccf-ft .px{padding-left:12px;padding-right:12px}\n.ccf-ft .cap{font-size:10px;font-weight:650;margin:10px 0 6px}\n.ccf-ft .ti{display:flex;align-items:center;gap:8px;font-size:10.5px;height:18px;position:relative}\n.ccf-ft .ti i{width:8px;height:8px;border-radius:50%;background:#B5B5B5;flex-shrink:0}\n.ccf-ft .ti i.ok{background:#29845A}\n.ccf-ft .ti span{margin-left:auto}\n.ccf-ft .ar{display:flex;align-items:center;gap:10px;padding:8px 12px;border-top:1px solid #F1F1F1;font-size:10.5px}\n.ccf-ft .ar:first-child{border-top:0}\n.ccf-ft .ar>div{flex:1;min-width:0}\n.ccf-ft .tg{display:inline-block;width:24px;height:14px;border-radius:7px;background:#CCCCCC;position:relative;flex-shrink:0}\n.ccf-ft .tg::after{content:\"\";position:absolute;top:2px;left:2px;width:10px;height:10px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2)}\n.ccf-ft .tg.on{background:#29845A}\n.ccf-ft .tg.on::after{left:12px}\n.ccf-ft .tg.anim{animation:ccfft-tgbg 10s infinite}\n.ccf-ft .tg.anim::after{animation:ccfft-tgk 10s infinite}\n.ccf-ft .wah{height:34px;background:#008069;color:#fff;display:flex;align-items:center;gap:6px;padding:0 8px;font-size:10px;font-weight:600;margin-top:14px}\n.ccf-ft .wav{width:20px;height:20px;border-radius:50%;background:#fff;color:#008069;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:800}\n.ccf-ft .wab{background:#EFEAE2;position:absolute;top:48px;left:0;right:0;bottom:0;overflow:hidden;padding:8px 7px;display:flex;flex-direction:column;gap:6px;align-items:flex-start}\n.ccf-ft .bub{background:#fff;border-radius:2px 9px 9px 9px;padding:6px 7px;font-size:9px;line-height:1.35;box-shadow:0 1px 0 rgba(0,0,0,.08);max-width:92%}\n.ccf-ft .bub .bt{display:block;text-align:center;border-top:1px solid #EEE;margin:5px -7px -6px;padding:5px 0;color:#027EB5;font-weight:600}\n.ccf-ft .bub .tm{display:block;text-align:right;color:#8A8A8A;font-size:7.5px;margin-top:2px}\n.ccf-ft .bub.out{align-self:flex-end;background:#D9FDD3;border-radius:9px 2px 9px 9px;font-weight:550;white-space:nowrap}\n.ccf-ft .bub .tk{color:#53BDEB;font-weight:700;margin-left:3px;letter-spacing:-1px}\n.ccf-ft .cf-ok{display:flex;align-items:center;justify-content:center;gap:4px;font-size:9.5px;font-weight:700;color:#15803D}\n.ccf-ft .cf-b svg{width:10px;height:10px;margin-right:5px;flex:none}\n.ccf-ft .day{align-self:center;background:#fff;border-radius:6px;padding:1px 7px;font-size:8px;color:#616161;box-shadow:0 1px 0 rgba(0,0,0,.06)}\n.ccf-ft .wr{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:8px 10px;border-top:1px solid #F1F1F1;font-size:10px;font-weight:600}\n.ccf-ft .wr:first-child{border-top:0}\n.ccf-ft .wr.dim{color:#8A8A8A}\n.ccf-ft .soon{font-size:8.5px;font-weight:600;background:#EBEBEB;color:#4A4A4A;border-radius:5px;padding:1px 6px}\n.ccf-ft .pill{display:inline-flex;align-items:center;font-size:9px;font-weight:600;border-radius:6px;padding:1px 6px;white-space:nowrap}\n.ccf-ft .p-blue{background:#EAF4FF;color:#00527C}.ccf-ft .p-green{background:#CDFEE1;color:#0C5132}.ccf-ft .p-grey{background:#F1F1F1;color:#616161}.ccf-ft .p-red{background:#FEE9E8;color:#8E1F0B}.ccf-ft .p-amber{background:#FFF1E3;color:#5E4200}\n.ccf-ft .sr{display:flex;align-items:center;gap:8px;padding:7px 12px;border-top:1px solid #F1F1F1;font-size:10.5px}\n.ccf-ft .sr .ci{width:20px;height:20px;border-radius:6px;background:#F1F1F1;display:flex;align-items:center;justify-content:center;flex-shrink:0}\n.ccf-ft .sr .ci svg{width:12px;height:12px}\n.ccf-ft .sr>div{flex:1;min-width:0}\n.ccf-ft .pp{position:absolute;inset:0;padding:22px 10px 10px}\n.ccf-ft .pp .img{display:block;border-radius:8px;width:100%}\n.ccf-ft .sk{height:6px;border-radius:3px;background:#EBEBEB;margin-top:5px}\n.ccf-ft .mbtn{display:flex;align-items:center;justify-content:center;height:24px;border-radius:6px;background:#303030;color:#fff;font-size:9.5px;font-weight:600;margin-top:7px}\n.ccf-ft .mbtn.l{background:#fff;color:#303030;box-shadow:inset 0 0 0 1px #CCCCCC}\n.ccf-ft .mbtn.g{background:#1F7A4D}\n.ccf-ft .fld{height:22px;border-radius:5px;box-shadow:inset 0 0 0 1px #CCCCCC;display:flex;align-items:center;padding:0 7px;font-size:9.5px;color:#303030;margin-top:5px;background:#fff;position:relative;overflow:hidden}\n.ccf-ft .fld.ph2{color:#8A8A8A}\n.ccf-ft .lbl{font-size:8.5px;font-weight:600;color:#616161;margin-top:7px}\n.ccf-ft .opt{display:flex;align-items:center;gap:7px;padding:7px 8px;border-radius:7px;box-shadow:inset 0 0 0 1px #E3E3E3;font-size:10px;margin-top:6px;background:#fff}\n.ccf-ft .opt.sel{box-shadow:inset 0 0 0 1px #303030}\n.ccf-ft .rd{width:11px;height:11px;border-radius:50%;box-shadow:inset 0 0 0 1px #8A8A8A;flex-shrink:0;position:relative;background:#fff}\n.ccf-ft .opt.sel .rd,.ccf-ft .rd.sel{box-shadow:inset 0 0 0 1px #303030}\n.ccf-ft .opt.sel .rd::after,.ccf-ft .rd.sel::after{content:\"\";position:absolute;inset:3px;border-radius:50%;background:#303030}\n.ccf-ft .opt b{font-weight:650}\n.ccf-ft .opt .r{margin-left:auto;font-weight:650}\n.ccf-ft .cur{position:absolute;width:18px;height:18px;border-radius:50%;background:rgba(255,255,255,.55);box-shadow:0 0 0 2px #303030,0 4px 10px rgba(0,0,0,.3);animation:ccfft-cur 10s cubic-bezier(.4,0,.2,1) infinite both;z-index:5}\n.ccf-ft .cur::after{content:\"\";position:absolute;inset:-8px;border-radius:50%;border:2px solid #303030;opacity:0;animation:ccfft-ripple 10s infinite both;animation-delay:inherit}\n.ccf-ft .sheet{position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:14px 14px 0 0;box-shadow:0 -8px 24px rgba(0,0,0,.18);padding:10px 10px 12px}\n.ccf-ft .ov{position:absolute;inset:0;background:rgba(0,0,0,.42)}\n.ccf-ft .toastv{position:absolute;background:#fff;border-radius:10px;box-shadow:0 10px 28px -8px rgba(0,0,0,.3),0 0 0 1px rgba(0,0,0,.05);padding:7px 9px;display:flex;gap:8px;align-items:center;font-size:9.5px}\n.ccf-ft .toastv .ai2{width:22px;height:22px;border-radius:6px;background:#303030;color:#fff;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:800;flex-shrink:0}\n.ccf-ft .szc{display:flex;gap:5px;margin-top:6px}\n.ccf-ft .szc span{flex:1;height:20px;border-radius:5px;box-shadow:inset 0 0 0 1px #CCCCCC;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:600;background:#fff}\n.ccf-ft .szc span.out{color:#B5B5B5;background:linear-gradient(to top right,transparent 47%,#CCCCCC 48%,#CCCCCC 52%,transparent 53%)}\n.ccf-ft .szc span.sel{box-shadow:inset 0 0 0 1px #303030}\n.ccf-ft .stars{color:#E8A400;letter-spacing:1px;font-size:10px}\n.ccf-ft .thumb{width:30px;height:30px;border-radius:5px;flex-shrink:0;overflow:hidden}\n.ccf-ft .otpb{display:flex;gap:4px;margin-top:6px}\n.ccf-ft .otpb span{flex:1;height:22px;border-radius:5px;box-shadow:inset 0 0 0 1px #CCCCCC;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;background:#fff}\n.ccf-ft .ok{color:#0C5132;font-weight:650}\n.ccf-ft .wheel{width:96px;height:96px;border-radius:50%;background:conic-gradient(#303030 0 45deg,#F1E8FF 45deg 90deg,#FFB224 90deg 135deg,#EAF4FF 135deg 180deg,#29845A 180deg 225deg,#FEE9E8 225deg 270deg,#7B61FF 270deg 315deg,#FFF1E3 315deg 360deg);box-shadow:0 0 0 4px #fff,0 0 0 5px #E3E3E3,0 8px 20px -6px rgba(0,0,0,.3);animation:ccfft-spin 10s cubic-bezier(.15,.75,.2,1) infinite}\n.ccf-ft .wpin{position:absolute;width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-top:12px solid #303030}\n.ccf-ft .tix{position:absolute;width:150px;height:62px;border-radius:9px;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.05),0 10px 24px -10px rgba(0,0,0,.3);padding:9px 12px;display:flex;flex-direction:column;justify-content:space-between}\n.ccf-ft .tix::before,.ccf-ft .tix::after{content:\"\";position:absolute;top:50%;width:12px;height:12px;border-radius:50%;background:var(--hole,#F7F2EA);margin-top:-6px}\n.ccf-ft .tix::before{left:-6px}.ccf-ft .tix::after{right:-6px}\n.ccf-ft .code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:700;font-size:11px;letter-spacing:.04em}\n.ccf-ft .sw{width:16px;height:16px;border-radius:50%;flex-shrink:0}\n.ccf-ft .hero{height:56px;border-radius:6px;animation:ccfft-hue 10s infinite}\n.ccf-ft .night{position:absolute;top:0;bottom:0;background:repeating-linear-gradient(45deg,#E3E3E3 0 3px,#F1F1F1 3px 6px);border-radius:4px}\n.ccf-ft .dial{position:absolute;width:10px;height:10px;border-radius:50%;background:#303030;top:50%;margin-top:-5px;box-shadow:0 0 0 3px #fff}\n.ccf-ft .usage{margin-top:9px;font-size:10px}\n.ccf-ft .usage .tr{height:6px;border-radius:3px;background:#F1F1F1;margin-top:4px;overflow:hidden}\n.ccf-ft .usage .tr i{display:block;height:100%;width:var(--w);background:#303030;border-radius:3px;transform-origin:left;animation:ccfft-grow 10s cubic-bezier(.2,.7,.2,1) infinite both}\n.ccf-ft .split{display:flex;height:22px;border-radius:6px;overflow:hidden;margin-top:8px;font-size:9px;font-weight:650}\n.ccf-ft .split i{font-style:normal;display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden}\n.ccf-ft .ck{width:11px;height:11px;border-radius:3px;background:#303030;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:8px;font-weight:800}\n.ccf-ft .lang{position:relative;height:40px}\n.ccf-ft .lang>div{position:absolute;inset:0;animation:ccfft-cyc4 10s infinite both}\n.ccf-ft .lsel{animation:ccfft-cyc4 10s infinite both}\n.ccf-ft .lang>.l1{animation-delay:-6s}.ccf-ft .lang>.l2{animation-delay:-4s}.ccf-ft .lang>.l3{animation-delay:-2s}\n.ccf-ft .typing::after{content:\"|\";animation:ccfft-blink 1s steps(1) infinite;margin-left:1px;color:#303030}\n.ccf-ft .hl{position:absolute;border-radius:9px;box-shadow:0 0 0 2px #2C6ECB;animation:ccfft-hlp 2.4s ease-in-out infinite}\n.ccf-ft .q{animation:ccfft-seq 10s cubic-bezier(.2,.7,.2,1) infinite both}\n.ccf-ft .qs{animation:ccfft-seqs 10s cubic-bezier(.2,.7,.2,1) infinite both}\n.ccf-ft .qu{animation:ccfft-sheet 10s cubic-bezier(.2,.8,.2,1) infinite both}\n.ccf-ft .qf{animation:ccfft-fade 10s ease infinite both}\n.ccf-ft .qx{animation:ccfft-fadeout 10s ease infinite both}\n.ccf-ft .d0{animation-delay:.1s}.ccf-ft .d1{animation-delay:.5s}.ccf-ft .d2{animation-delay:1.1s}.ccf-ft .d3{animation-delay:1.7s}.ccf-ft .d4{animation-delay:2.3s}.ccf-ft .d5{animation-delay:2.9s}.ccf-ft .d6{animation-delay:3.5s}.ccf-ft .d7{animation-delay:4.1s}\n.ccf-ft .l0{animation-delay:0s}.ccf-ft .l1{animation-delay:-6s}.ccf-ft .l2{animation-delay:-4s}.ccf-ft .l3{animation-delay:-2s}\n@keyframes ccfft-seq0{0%,1%{opacity:0;transform:translateY(8px)}6%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n@keyframes ccfft-sq0{0%,1%{opacity:0;transform:scale(.92)}6%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n.ccf-ft .q.d0{animation-name:ccfft-seq0;animation-delay:0s}.ccf-ft .qs.d0{animation-name:ccfft-sq0;animation-delay:0s}\n@keyframes ccfft-seq1{0%,6%{opacity:0;transform:translateY(8px)}11%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n@keyframes ccfft-sq1{0%,6%{opacity:0;transform:scale(.92)}11%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n.ccf-ft .q.d1{animation-name:ccfft-seq1;animation-delay:0s}.ccf-ft .qs.d1{animation-name:ccfft-sq1;animation-delay:0s}\n@keyframes ccfft-seq2{0%,11%{opacity:0;transform:translateY(8px)}16%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n@keyframes ccfft-sq2{0%,11%{opacity:0;transform:scale(.92)}16%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n.ccf-ft .q.d2{animation-name:ccfft-seq2;animation-delay:0s}.ccf-ft .qs.d2{animation-name:ccfft-sq2;animation-delay:0s}\n@keyframes ccfft-seq3{0%,16%{opacity:0;transform:translateY(8px)}21%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n@keyframes ccfft-sq3{0%,16%{opacity:0;transform:scale(.92)}21%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n.ccf-ft .q.d3{animation-name:ccfft-seq3;animation-delay:0s}.ccf-ft .qs.d3{animation-name:ccfft-sq3;animation-delay:0s}\n@keyframes ccfft-seq4{0%,21%{opacity:0;transform:translateY(8px)}26%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n@keyframes ccfft-sq4{0%,21%{opacity:0;transform:scale(.92)}26%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n.ccf-ft .q.d4{animation-name:ccfft-seq4;animation-delay:0s}.ccf-ft .qs.d4{animation-name:ccfft-sq4;animation-delay:0s}\n@keyframes ccfft-seq5{0%,26%{opacity:0;transform:translateY(8px)}31%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n@keyframes ccfft-sq5{0%,26%{opacity:0;transform:scale(.92)}31%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n.ccf-ft .q.d5{animation-name:ccfft-seq5;animation-delay:0s}.ccf-ft .qs.d5{animation-name:ccfft-sq5;animation-delay:0s}\n@keyframes ccfft-seq6{0%,31%{opacity:0;transform:translateY(8px)}36%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n@keyframes ccfft-sq6{0%,31%{opacity:0;transform:scale(.92)}36%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n.ccf-ft .q.d6{animation-name:ccfft-seq6;animation-delay:0s}.ccf-ft .qs.d6{animation-name:ccfft-sq6;animation-delay:0s}\n@keyframes ccfft-seq7{0%,36%{opacity:0;transform:translateY(8px)}41%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n@keyframes ccfft-sq7{0%,36%{opacity:0;transform:scale(.92)}41%,92%{opacity:1;transform:none}97%,100%{opacity:0;transform:none}}\n.ccf-ft .q.d7{animation-name:ccfft-seq7;animation-delay:0s}.ccf-ft .qs.d7{animation-name:ccfft-sq7;animation-delay:0s}\n@keyframes ccfft-seq{0%{opacity:0;transform:translateY(8px)}7%,84%{opacity:1;transform:none}92%,100%{opacity:0;transform:none}}\n@keyframes ccfft-seqs{0%{opacity:0;transform:scale(.92)}8%,84%{opacity:1;transform:none}92%,100%{opacity:0;transform:none}}\n@keyframes ccfft-sheet{0%,18%{transform:translateY(105%)}30%,84%{transform:none}94%,100%{transform:translateY(105%)}}\n@keyframes ccfft-fade{0%,20%{opacity:0}28%,84%{opacity:1}92%,100%{opacity:0}}\n@keyframes ccfft-fadeout{0%,20%{opacity:1}28%,92%{opacity:0}100%{opacity:1}}\n@keyframes ccfft-grow{0%{transform:scaleX(0)}14%,86%{transform:scaleX(1)}96%,100%{transform:scaleX(0)}}\n@keyframes ccfft-cur{0%{opacity:0;transform:translate(var(--fx,40px),var(--fy,40px))}8%{opacity:1;transform:translate(var(--fx,40px),var(--fy,40px))}22%,30%{opacity:1;transform:translate(0,0)}25%{transform:translate(0,0) scale(.8)}40%,100%{opacity:0;transform:translate(0,0)}}\n@keyframes ccfft-ripple{0%,22%{opacity:0;transform:scale(.4)}25%{opacity:.6;transform:scale(.6)}36%,100%{opacity:0;transform:scale(1.6)}}\n@keyframes ccfft-tgbg{0%,26%{background:#CCCCCC}30%,90%{background:#29845A}96%,100%{background:#CCCCCC}}\n@keyframes ccfft-tgk{0%,26%{left:2px}30%,90%{left:12px}96%,100%{left:2px}}\n@keyframes ccfft-spin{0%,8%{transform:rotate(0)}40%,100%{transform:rotate(1462deg)}}\n@keyframes ccfft-hue{0%,30%{background:linear-gradient(135deg,#E9DCC7,#C9B79C)}36%,63%{background:linear-gradient(135deg,#D6E6F5,#8FB3D9)}70%,96%{background:linear-gradient(135deg,#F3D9DF,#D98FA3)}100%{background:linear-gradient(135deg,#E9DCC7,#C9B79C)}}\n@keyframes ccfft-cyc4{0%{opacity:0}2%,23%{opacity:1}26%,100%{opacity:0}}\n@keyframes ccfft-blink{50%{opacity:0}}\n@keyframes ccfft-scrollpg{0%,12%{transform:translateY(0)}45%,80%{transform:translateY(-120px)}95%,100%{transform:translateY(0)}}\n@keyframes ccfft-hlp{0%,100%{box-shadow:0 0 0 2px #2C6ECB}50%{box-shadow:0 0 0 2px #2C6ECB,0 0 0 6px rgba(44,110,203,.18)}}\n@keyframes ccfft-chatup{0%,38%{transform:translateY(0)}46%,84%{transform:translateY(-96px)}92%,100%{transform:translateY(0)}}\n.ccf-ft .chatup{animation:ccfft-chatup 10s cubic-bezier(.4,0,.2,1) infinite both;align-self:stretch}\n@keyframes ccfft-clock{to{transform:rotate(360deg)}}\n@keyframes ccfft-strike{0%,22%{width:0}30%,84%{width:100%}92%,100%{width:0}}\n@keyframes ccfft-typein{0%,6%{clip-path:inset(0 100% 0 0)}26%,84%{clip-path:inset(0 0 0 0)}92%,100%{clip-path:inset(0 100% 0 0)}}\n@keyframes ccfft-cdl{0%,14%{transform:translateX(-50%)}26%,84%{transform:translateX(0)}92%,100%{transform:translateX(-50%)}}\n.ccf-ft .cf{font-size:9px;color:#18181b}\n.ccf-ft .cf-h{display:flex;align-items:center;gap:7px}\n.ccf-ft .cf-ic{width:20px;height:20px;border-radius:6px;background:#F4F4F5;color:#18181b;display:flex;align-items:center;justify-content:center;flex-shrink:0}\n.ccf-ft .cf-ic svg{width:12px;height:12px}\n.ccf-ft .cf-t{font-size:10.5px;font-weight:700;line-height:1.2;letter-spacing:-.01em}\n.ccf-ft .cf-s{font-size:7.5px;color:#71717A;line-height:1.3}\n.ccf-ft .cf-sum{border:1px solid #E4E4E7;border-radius:7px;padding:5px 7px;margin-top:6px}\n.ccf-ft .cf-sum .r{display:flex;align-items:center;justify-content:space-between;gap:6px}\n.ccf-ft .cf-q{display:inline-flex;align-items:center;border:1px solid #D4D4D8;border-radius:5px;height:15px;font-size:8px;font-weight:600;flex-shrink:0}\n.ccf-ft .cf-q span{width:12px;text-align:center}\n.ccf-ft .cf-sec{font-size:8.5px;font-weight:700;margin-top:6px}\n.ccf-ft .cf-l{font-size:7.5px;font-weight:600;color:#27272A;margin-top:4px}\n.ccf-ft .cf-l i{color:#DC2626;font-style:normal}\n.ccf-ft .cf-f{height:17px;border:1px solid #D4D4D8;border-radius:5px;display:flex;align-items:center;padding:0 6px;font-size:8.5px;margin-top:2px;background:#fff;white-space:nowrap;overflow:hidden}\n.ccf-ft .cf-row{display:flex;gap:6px}.ccf-ft .cf-row>div{flex:1;min-width:0}\n.ccf-ft .cf-b{height:22px;border-radius:6px;background:#18181B;color:#fff;font-size:8.5px;font-weight:700;display:flex;align-items:center;justify-content:center;margin-top:7px;white-space:nowrap}\n.ccf-ft .cf-tr{display:flex;justify-content:center;gap:8px;margin-top:5px;font-size:7px;color:#52525B;white-space:nowrap}\n.ccf-ft .cf-tr b{color:#16A34A;font-weight:800;margin-right:2px}\n.ccf-ft .cbtn{display:flex;align-items:center;justify-content:center;height:22px;border-radius:6px;background:#111827;color:#fff;font-size:8.5px;font-weight:600;margin-top:5px;white-space:nowrap;overflow:hidden;padding:0 4px}\n.ccf-ft .hlb{box-shadow:0 0 0 2px #fff,0 0 0 4px #2C6ECB}\n.ccf-ft .cf-scroll{animation:ccfft-codscroll 10s cubic-bezier(.4,0,.2,1) infinite both}\n@keyframes ccfft-codscroll{0%,18%{transform:translateY(0)}40%,84%{transform:translateY(-81px)}94%,100%{transform:translateY(0)}}\n.ccf-ft .wa{padding:0;overflow:hidden;display:flex;flex-direction:column}\n.ccf-ft .wa-h{height:36px;background:#008069;color:#fff;display:flex;align-items:center;gap:7px;padding:0 10px;font-size:9.5px;flex-shrink:0}\n.ccf-ft .wa-h b{font-weight:650}\n.ccf-ft .wa-v{display:inline-flex;width:9px;height:9px;border-radius:50%;background:#25D366;color:#fff;font-size:6px;font-weight:800;align-items:center;justify-content:center;margin-left:4px;vertical-align:1px}\n.ccf-ft .wa-s{font-size:7px;opacity:.85;margin-top:1px}\n.ccf-ft .wa-b{flex:1;background:#EFEAE2;padding:8px 8px;display:flex;flex-direction:column;gap:6px;align-items:flex-start;overflow:hidden}\n.ccf-ft .wa-b .bub{max-width:96%}\n.ccf-ft .wa-tick{width:22px;height:22px;border-radius:50%;background:#29845A;color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;flex-shrink:0}\n.ccf-ft .wa-set .wr{white-space:nowrap}\n.ccf-ft .wa-f{height:30px;background:#EFEAE2;display:flex;align-items:center;gap:5px;padding:0 6px 4px;flex-shrink:0}\n.ccf-ft .wa-in{flex:1;height:22px;border-radius:11px;background:#fff;display:flex;align-items:center;padding:0 9px;font-size:8.5px;color:#8A8A8A}\n.ccf-ft .wa-mic{width:22px;height:22px;border-radius:50%;background:#00A884;color:#fff;display:flex;align-items:center;justify-content:center;flex-shrink:0}\n.ccf-ft .wa-mic svg{width:11px;height:11px}\n.ccf-ft .seg{display:flex;background:#F1F1F1;border-radius:7px;padding:2px;gap:2px;font-size:9px}\n.ccf-ft .seg span{flex:1;text-align:center;padding:4px 0;border-radius:5px;color:#616161;white-space:nowrap}\n.ccf-ft .seg .on{background:#fff;color:#303030;font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.12)}\n.ccf-ft .stg{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}\n.ccf-ft .st{border:1px solid #E3E3E3;border-radius:8px;padding:8px 9px}\n.ccf-ft .st b{display:block;font-size:14px;margin-top:3px}\n.ccf-ft .fo{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-top:1px solid #EBEBEB;font-size:10px}\n.ccf-ft .fo.flg{background:#FFF4F4;box-shadow:inset 3px 0 0 #E51C00}\n.ccf-ft .sumr{display:flex;justify-content:space-between;font-size:10px;margin-top:7px}\n.ccf-ft .sumr.tot{border-top:1px solid #E3E3E3;padding-top:7px;font-size:11px}\n.ccf-ft .popw{position:absolute;left:0;right:0;top:0;bottom:0;display:flex;align-items:center;justify-content:center}\n.ccf-ft .pop .fld{white-space:nowrap;font-size:9px}\n.ccf-ft .pop{background:#fff;border-radius:10px;padding:12px;text-align:center;box-shadow:0 14px 34px -10px rgba(0,0,0,.45)}\n.ccf-ft .stk{position:absolute;left:0;right:0;bottom:0;background:#fff;box-shadow:0 -6px 16px rgba(0,0,0,.12);padding:7px 8px 8px;display:flex;align-items:center;gap:6px}\n.ccf-ft .upl{height:44px;border:1.5px dashed #CCCCCC;border-radius:7px;display:flex;align-items:center;justify-content:center;font-size:9.5px;color:#616161;margin-top:5px}\n.ccf-ft .xm{height:58px;border-radius:6px;margin-top:6px;background:linear-gradient(135deg,#C62828,#8E1B1B);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:700;font-size:11px}\n.ccf-ft .xm span{font-size:8px;font-weight:600;opacity:.9}\n.ccf-ft .bars{display:flex;align-items:flex-end;gap:7px;height:84px;margin-top:14px;border-bottom:1px solid #E3E3E3}\n.ccf-ft .bars i{flex:1;background:#303030;border-radius:3px 3px 0 0}\n.ccf-ft .mini{height:86px;border-radius:8px;box-shadow:inset 0 0 0 1px #E3E3E3;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:10px}\n.ccf-ft .mini span{margin-top:6px;font-size:8px;font-weight:600;padding:3px 10px;border-radius:5px}\n.ccf-ft .bbar{height:14px;background:#F1F1F1;display:flex;gap:3px;align-items:center;padding:0 6px}\n.ccf-ft .bbar i{width:5px;height:5px;border-radius:50%;background:#CCCCCC}\n.ccf-ft .gm{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}\n.ccf-ft .gm>div{border-radius:8px;box-shadow:inset 0 0 0 1px #E3E3E3;padding:9px 4px 7px;display:flex;flex-direction:column;align-items:center;gap:5px;font-size:8.5px;font-weight:600;text-align:center;white-space:nowrap}\n.ccf-ft .gi{width:30px;height:30px;border-radius:50%;display:block}\n.ccf-ft .gi0{background:conic-gradient(#303030 0 60deg,#FFB224 60deg 120deg,#7B61FF 120deg 180deg,#29845A 180deg 240deg,#F1E8FF 240deg 300deg,#FEE9E8 300deg)}\n.ccf-ft .gi1{border-radius:6px;background:repeating-linear-gradient(45deg,#B5B5B5 0 4px,#D4D4D4 4px 8px)}\n.ccf-ft .gi2{background:#EFE6DA;box-shadow:inset 0 0 0 7px #F7F2EA}\n.ccf-ft .gi3{border-radius:6px;background:#FFB224;box-shadow:inset 0 -10px 0 #E08A00}\n.ccf-ft .gi4{background:#EAF4FF;box-shadow:inset 0 0 0 9px #fff,0 0 0 1px #8FB3D9}\n.ccf-ft .gi5{border-radius:50% 50% 45% 45%;background:linear-gradient(#FF8A3D,#E5480B)}\n.ccf-ft .cdbox{margin-top:10px;border:1.5px dashed #B5B5B5;border-radius:7px;padding:7px;background:#FAFAFA;text-align:center}\n.ccf-ft .lk{display:flex;align-items:center;gap:7px;margin-top:8px;border-radius:8px;padding:6px 8px;font-size:9px}\n.ccf-ft .lk .lb{padding:4px 9px;border-radius:5px;font-weight:600;font-size:8.5px}\n.ccf-ft .lk0{background:#fff;box-shadow:inset 0 0 0 1px #E3E3E3}.ccf-ft .lk0 .lb{background:#303030;color:#fff}\n.ccf-ft .lk1{background:#1F1F1F;color:#fff}.ccf-ft .lk1 .lb{background:#fff;color:#1F1F1F}\n.ccf-ft .lk2{background:#F7F2EA;border-radius:20px;color:#5B4630}.ccf-ft .lk2 .lb{background:#8A6A45;color:#fff;border-radius:12px}\n.ccf-ft .tbl{width:100%;border-collapse:collapse;margin-top:8px;font-size:10px}\n.ccf-ft .tbl th{text-align:left;color:#616161;font-weight:600;font-size:9px;padding:4px 6px;border-bottom:1px solid #E3E3E3}\n.ccf-ft .tbl td{padding:5px 6px;border-bottom:1px solid #F1F1F1}\n.ccf-ft .ton{height:84px;border-radius:7px;background:#F7F2EA;box-shadow:inset 0 0 0 1px #E3E3E3;display:flex;align-items:flex-end;justify-content:center;overflow:hidden}\n.ccf-ft .nb{width:16px;height:16px;border-radius:50%;background:#303030;color:#fff;font-size:8.5px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0}\n.ccf-ft .pl{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}\n.ccf-ft .pl>div{border-radius:8px;box-shadow:inset 0 0 0 1px #E3E3E3;padding:10px 6px;text-align:center;display:flex;flex-direction:column;align-items:center}\n.ccf-ft .pl b{font-size:14px;margin-top:3px}\n.ccf-ft .pl .cur2{box-shadow:inset 0 0 0 1.5px #303030}\n@media (prefers-reduced-motion:reduce){\n  .ccf-ft .cv *,.ccf-ft .cv *::after{animation:none!important}\n  .ccf-ft .q,.ccf-ft .qs,.ccf-ft .qf,.ccf-ft .lang>div:first-child,.ccf-ft .lsel.l0{opacity:1}\n  .ccf-ft .qu{transform:none}.ccf-ft .cur,.ccf-ft .qx{display:none}\n}";

export { IC, svg, V, S };
