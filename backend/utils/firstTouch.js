/**
 * Phase 100 — first-touch ad source.
 *
 * The storefront keeps the visitor's first landing source (utm_* params, or
 * an ad click id) for 30 days and sends it with /api/events. This cleans it
 * into the shape stored on Profile.firstTouch. The click id value itself is
 * never stored, only which kind it was.
 */

const PAID_MEDIUMS = ['cpc', 'ppc', 'paid', 'paidsocial', 'paid_social', 'paid-social', 'ads', 'ad', 'display', 'cpm', 'retargeting'];
const CLICK_SOURCES = { fbclid: 'facebook', gclid: 'google' };
const LANDING_TYPES = ['product', 'collection', 'home', 'cart', 'search', 'page', 'other'];

function clean(v, max) {
  if (v == null) return null;
  const s = String(v).replace(/[\x00-\x1F\x7F]/g, '').trim().toLowerCase().slice(0, max);
  return s || null;
}

/**
 * @param {object} raw  { source, medium, campaign, clickType, landingType, ts }
 * @returns {object|null} Profile.firstTouch fields, or null when nothing useful.
 */
function sanitizeFirstTouch(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const clickType = Object.prototype.hasOwnProperty.call(CLICK_SOURCES, raw.clickType) ? raw.clickType : null;
  const source = clean(raw.source, 60) || (clickType ? CLICK_SOURCES[clickType] : null);
  const medium = clean(raw.medium, 40);
  const campaign = clean(raw.campaign, 100);
  if (!source && !medium && !campaign && !clickType) return null;

  const landing = clean(raw.landingType, 20);
  const ts = Number(raw.ts);
  const now = Date.now();
  // Accept the stored landing time if it is within the last 30 days.
  const at = Number.isFinite(ts) && ts <= now && now - ts < 30 * 24 * 60 * 60 * 1000 ? new Date(ts) : new Date();

  return {
    source,
    medium,
    campaign,
    clickType,
    paid: !!clickType || (medium ? PAID_MEDIUMS.indexOf(medium) !== -1 : false),
    landingType: LANDING_TYPES.indexOf(landing) !== -1 ? landing : null,
    at,
  };
}

module.exports = { sanitizeFirstTouch, PAID_MEDIUMS };
