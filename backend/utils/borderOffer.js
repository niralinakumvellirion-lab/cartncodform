// Phase 108s: the words that move round the "Unlock offer" popup's border —
// the seller's saved tier offer, short and in capitals, e.g.
// ['MIX & MATCH', '2 FOR ₹1,699', '3 FOR ₹2,299', 'BEST VALUE', '4 FOR ₹2,699'].
const { normalizeDiscountType } = require('./quantityTiers');

const DEFAULT_HEADINGS = ['buy more, save more'];

function money(n, currency) {
  const v = Number(n) || 0;
  const cur = /^[A-Z]{3}$/.test(String(currency || '')) ? currency : 'INR';
  const whole = Math.round(v * 100) % 100 === 0;
  try {
    return new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency: cur,
      minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2,
    }).format(v);
  } catch (e) {
    return cur + ' ' + (whole ? v : v.toFixed(2));
  }
}

function tierWords(type, t, currency) {
  const q = Number(t.minQty) || 0;
  if (q < 1) return '';
  if (type === 'bundle' && Number(t.price) > 0) return `${q} FOR ${money(t.price, currency)}`;
  if (type === 'amount' && Number(t.amount) > 0) return `BUY ${q}, SAVE ${money(t.amount, currency)}`;
  if (type === 'free' && Number(t.freeQty) > 0) return `BUY ${Math.max(1, q - t.freeQty)} GET ${t.freeQty} FREE`;
  if (type === 'bxgy' && Number(t.freeQty) > 0) return `BUY ${q} GET ${t.freeQty} FREE`;
  if (Number(t.percent) > 0) return `BUY ${q}, GET ${t.percent}% OFF`;
  return '';
}

/** Words for one offer (an Offer doc), or [] when it has nothing to show. */
function borderOfferWords(offer, currency) {
  if (!offer || !offer.enabled || !offer.volume || !Array.isArray(offer.volume.tiers)) return [];
  const v = offer.volume;
  const type = normalizeDiscountType(v.discountType);
  const out = [];
  const heading = String(v.heading || '').replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 40);
  if (heading && !DEFAULT_HEADINGS.includes(heading.toLowerCase())) out.push(heading.toUpperCase());
  for (const t of v.tiers.slice(0, 4)) {
    const w = tierWords(type, t || {}, currency);
    if (!w) continue;
    out.push(w);
    const badge = String((t && t.badge) || '').trim().slice(0, 20);
    if (badge) out.push(badge.toUpperCase());
  }
  // Only a heading and no prices is not an offer.
  return out.length > (heading && !DEFAULT_HEADINGS.includes(heading.toLowerCase()) ? 1 : 0) ? out.slice(0, 10) : [];
}

/** The offer the border shows: the page's own offer, else the first live one. */
function pickBorderOffer(productOffer, offers) {
  if (productOffer && productOffer.enabled) return productOffer;
  return (Array.isArray(offers) ? offers : []).find((o) => o && o.enabled && o.volume &&
    Array.isArray(o.volume.tiers) && o.volume.tiers.length) || null;
}

module.exports = { borderOfferWords, pickBorderOffer, money };
