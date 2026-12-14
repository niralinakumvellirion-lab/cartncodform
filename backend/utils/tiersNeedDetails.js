'use strict';

// Phase 109b: tier discounts apply only after the shopper gives their details in
// the popup (cart attribute _ccf_details=1). Always on, no seller switch. When the
// popup itself is off there is no way to give details, so tier prices apply to all.
function tiersNeedDetails(store) {
  return !!(store && store.popup && store.popup.enabled !== false);
}

module.exports = { tiersNeedDetails };
