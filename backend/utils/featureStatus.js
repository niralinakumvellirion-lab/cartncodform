// Phase 123: which features are switched on for a store, for the Features page list.
// Only features with a real on/off switch are here; the rest are pages (reports, settings) with no switch.
const Store = require('../models/Store');
const CodOtpSettings = require('../models/CodOtpSettings');
const PrepaidOffer = require('../models/PrepaidOffer');
const PartialCod = require('../models/PartialCod');
const FakeOrderSettings = require('../models/FakeOrderSettings');
const Offer = require('../models/Offer');
const DiscountConfig = require('../models/DiscountConfig');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const AutomationConfig = require('../models/AutomationConfig');
const GameConfig = require('../models/GameConfig');
const StickyCartConfig = require('../models/StickyCartConfig');
const SizeFinderConfig = require('../models/SizeFinderConfig');
const RestockConfig = require('../models/RestockConfig');
const PriceDropConfig = require('../models/PriceDropConfig');
const ReviewSettings = require('../models/ReviewSettings');
const PincodeCheckerConfig = require('../models/PincodeCheckerConfig');
const OrderTrackingConfig = require('../models/OrderTrackingConfig');
const ReelConfig = require('../models/ReelConfig');
const Reel = require('../models/Reel');
const { picksOf } = require('./onboarding');

const SWITCH_IDS = ['cod', 'otp', 'prepaid', 'partial', 'fake', 'upsell', 'popupoffer', 'birthday',
  'whatsapp', 'automation', 'popup', 'playwin', 'sticky', 'size', 'bis', 'pricedrop', 'pincode', 'tracking', 'reviews', 'reels'];

// A missing settings document means the model's default: these three start switched on.
const on = (doc, dflt) => (doc && typeof doc.enabled === 'boolean' ? doc.enabled : dflt);

/** Pure: the loaded documents -> { [featureId]: true|false } for every SWITCH_IDS feature. */
function statusFromDocs(d) {
  const dc = d.discount || {};
  const sub = (k) => !!(dc[k] && dc[k].enabled);
  return {
    // Shoppers saw the form, or its button was just added in the setup guide (phase 180). Phase 140: Off switch.
    cod: !!(d.store && !d.store.codFormOff && (d.store.codFormSeenAt || picksOf(d.store).done.includes('cod'))),
    otp: on(d.otp, false),
    prepaid: on(d.prepaid, false),
    partial: on(d.partial, false),
    fake: on(d.fake, true),
    upsell: !!d.hasOffer || sub('quantityTiers'),
    popupoffer: sub('pushDiscount') || sub('emailDiscount') || sub('phoneDiscount') || sub('bothDiscount'),
    birthday: sub('birthdayDiscount'),
    whatsapp: !!(d.whatsapp && d.whatsapp.status === 'connected'),
    automation: on(d.automation, true),
    popup: !(d.store && d.store.popup && d.store.popup.enabled === false),
    playwin: on(d.game, false),
    sticky: on(d.sticky, false),
    size: on(d.size, false),
    bis: on(d.restock, false),
    pricedrop: on(d.priceDrop, false),
    pincode: on(d.pincode, false),
    tracking: on(d.tracking, false),
    reviews: on(d.reviews, true),
    reels: !!d.hasReel && on(d.reelConfig, true), // the switch starts on, but shows nothing until there is a reel
  };
}

async function getFeatureStatus(shopDomain) {
  const q = { shopDomain };
  const one = (M, fields) => M.findOne(q).select(fields).lean();
  const [store, otp, prepaid, partial, fake, hasOffer, discount, whatsapp, automation, game, sticky, size, restock, priceDrop, reviews, pincode, tracking, reelConfig, hasReel] = await Promise.all([
    one(Store, 'codFormSeenAt codFormOff popup.enabled onboarding.guide installedAt'),
    one(CodOtpSettings, 'enabled'), one(PrepaidOffer, 'enabled'), one(PartialCod, 'enabled'), one(FakeOrderSettings, 'enabled'),
    Offer.exists({ shopDomain, enabled: true }),
    one(DiscountConfig, 'pushDiscount.enabled emailDiscount.enabled phoneDiscount.enabled bothDiscount.enabled birthdayDiscount.enabled quantityTiers.enabled'),
    one(WhatsAppAccount, 'status'), one(AutomationConfig, 'enabled'), one(GameConfig, 'enabled'),
    one(StickyCartConfig, 'enabled'), one(SizeFinderConfig, 'enabled'), one(RestockConfig, 'enabled'),
    one(PriceDropConfig, 'enabled'), one(ReviewSettings, 'enabled'), one(PincodeCheckerConfig, 'enabled'),
    one(OrderTrackingConfig, 'enabled'), one(ReelConfig, 'enabled'), Reel.exists(q),
  ]);
  return statusFromDocs({ store, otp, prepaid, partial, fake, hasOffer, discount, whatsapp, automation, game, sticky, size, restock, priceDrop, reviews, pincode, tracking, reelConfig, hasReel });
}

module.exports = { SWITCH_IDS, statusFromDocs, getFeatureStatus };
