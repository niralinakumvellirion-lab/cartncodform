const mongoose = require('mongoose');
const { Schema } = mongoose;

/**
 * One record per human, per shop. Every ingest path (storefront events, carts,
 * checkouts, orders, COD orders, push subscribe) resolves to a Profile via
 * backend/services/profileService.js -> upsertProfile().
 *
 * Merge priority (identity resolution):
 *   customerId -> email -> phone -> cartToken -> ccfSessionId -> pushToken
 */
const profileSchema = new Schema({
  shopDomain: { type: String, required: true, lowercase: true, trim: true },

  // Phase 104: name from Google sign-in in the popup.
  name: { type: String, default: null },

  identifiers: {
    customerId: { type: String, default: null },
    emails: [{ type: String, lowercase: true, trim: true }],
    phones: [{ type: String }],
    sessionIds: [{ type: String }], // ccfSessionIds (stable UUIDs)
    linkSessions: [{ type: String }], // Phase 195: those of sessionIds we only know from an opened message link
    cartTokens: [{ type: String }],
    pushTokens: [{ type: String }], // FCM tokens
  },

  channels: {
    push: { subscribed: Boolean, lastToken: String, subscribedAt: Date },
    email: {
      address: String,
      source: { type: String, enum: ['cod', 'form', 'checkout', 'popup', 'game', 'google'] },
      capturedAt: { type: Date },
      consentedAt: { type: Date, default: null },
    },
    whatsapp: {
      phone: { type: String, default: null },        // E.164
      consentedAt: { type: Date, default: null },
      source: { type: String, default: null },       // 'popup' etc.
      optedOutAt: { type: Date, default: null },
    },
  },

  stage: {
    type: String,
    enum: ['anonymous', 'identified', 'customer', 'lapsed'],
    default: 'anonymous',
  },

  interests: { type: Map, of: Number, default: {} }, // productId -> score 0-1

  // "Find my size" result, saved only when the shopper ticks "Remember my size".
  // Height and weight are never stored.
  sizeProfile: {
    size:      { type: String, default: null },
    gender:    { type: String, default: null },   // 'women' | 'men'
    fit:       { type: String, default: null },   // 'snug' | 'regular' | 'relaxed'
    kind:      { type: String, default: null },   // 'clothing' | 'shoes' | 'rings' | 'bangles'
    updatedAt: { type: Date, default: null },
  },

  activeHours: { type: [Number], default: [] }, // hours 0-23 when active

  orders: {
    count: { type: Number, default: 0 },
    ltv: { type: Number, default: 0 },
    lastOrderAt: { type: Date, default: null },
    codCount: { type: Number, default: 0 },
    prepaidCount: { type: Number, default: 0 },
  },

  messages: [
    {
      // last 20 only, capped in profileService
      channel: String,
      // Must be { type: String }: a bare `type: String` key makes Mongoose
      // read the whole item as a type declaration (messages → [String]).
      type: { type: String },
      sentAt: Date,
      outcome: {
        type: String,
        enum: ['sent', 'clicked', 'converted', 'unsubscribed'],
        default: 'sent',
      },
      jobId: { type: Schema.Types.ObjectId, ref: 'ScheduledJob' },
    },
  ],

  birthday: {
    month: { type: Number, min: 1, max: 12, default: null },
    day: { type: Number, min: 1, max: 31, default: null },
    capturedAt: { type: Date, default: null },
    source: { type: String, default: null },
    lastOfferYear: { type: Number, default: null },
  },

  // Phase 100 — the latest "Unlock your price" code this shopper got.
  unlock: {
    code: { type: String, default: null },
    percentage: { type: Number, default: null },
    action: { type: String, default: null }, // 'push' | 'email'
    phone: { type: String, default: null },  // Phase 103: contact number given on the sheet (E.164)
    unlockedAt: { type: Date, default: null },
  },

  // Phase 100 — where this shopper first came from (ad or not). Set once.
  firstTouch: {
    source: { type: String, default: null },   // utm_source, or 'facebook' / 'google' from a click id
    medium: { type: String, default: null },
    campaign: { type: String, default: null },
    clickType: { type: String, default: null }, // 'fbclid' | 'gclid' | null
    paid: { type: Boolean, default: false },
    landingType: { type: String, default: null }, // 'product' | 'home' | ...
    at: { type: Date, default: null },
  },

  suppressed: { type: Boolean, default: false },
  lastSeenAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

// Identity-resolution lookups — one per identifier field, all sparse.
profileSchema.index({ shopDomain: 1, 'identifiers.customerId': 1 }, { sparse: true });
profileSchema.index({ shopDomain: 1, 'identifiers.emails': 1 }, { sparse: true });
profileSchema.index({ shopDomain: 1, 'identifiers.phones': 1 }, { sparse: true });
profileSchema.index({ shopDomain: 1, 'identifiers.cartTokens': 1 }, { sparse: true });
profileSchema.index({ shopDomain: 1, 'identifiers.sessionIds': 1 }, { sparse: true });
profileSchema.index({ shopDomain: 1, 'identifiers.pushTokens': 1 }, { sparse: true });

// WhatsApp opt-in lookup.
profileSchema.index({ shopDomain: 1, 'channels.whatsapp.phone': 1 }, { sparse: true });

// Dashboard "most recently active" listing.
profileSchema.index({ shopDomain: 1, updatedAt: -1 });

// Platform admin shopper list (sort by lastSeenAt desc) and lastActive aggregate.
profileSchema.index({ shopDomain: 1, lastSeenAt: 1 });

module.exports = mongoose.model('Profile', profileSchema);
