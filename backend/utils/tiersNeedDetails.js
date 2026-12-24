'use strict';

const { STYLE_IDS } = require('./popupStyles');

// Phase 108r: an offer can wait until the shopper gives an email or phone in the popup (the cart then
// carries _ccf_details=1). Phase 167: the seller chooses that per offer; new offers apply for everyone.

// Only the "Unlock offer" popups ask for details and save them (CCF_SKETCH_STYLE_IDS in ccf-push.js).
const ASKING_STYLE_IDS = STYLE_IDS.filter((id) => id.startsWith('offer_'));

// Store fields the rule reads, for .select().
const RULE_FIELDS = 'popup.enabled popup.styleId popup.mobileStyleOverride mobilePopup.styleId';
// A popup save that changes one of these can change the rule, so the discounts are synced again.
const RULE_KEYS = RULE_FIELDS.split(' ');

/** Can shoppers give their details in this store's popup, on a computer and on a phone? */
function popupAsksDetails(store) {
  const p = (store && store.popup) || null;
  if (!p || p.enabled === false) return false;
  const desktop = p.styleId || 'classic';
  const mobile = (p.mobileStyleOverride && store.mobilePopup && store.mobilePopup.styleId) || desktop;
  return ASKING_STYLE_IDS.includes(desktop) && ASKING_STYLE_IDS.includes(mobile);
}

/**
 * Does this offer wait for the popup? Never when the popup can't ask: nobody could unlock it.
 * Offers saved before phase 167 have no choice stored and keep waiting, as they did.
 */
function offerNeedsDetails(offer, store) {
  const choice = offer && offer.volume ? offer.volume.needsDetails : undefined;
  return choice !== false && popupAsksDetails(store);
}

module.exports = { ASKING_STYLE_IDS, RULE_FIELDS, RULE_KEYS, popupAsksDetails, offerNeedsDetails };
