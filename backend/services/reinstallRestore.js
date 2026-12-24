'use strict';

/**
 * Phase 172 — puts back what Shopify deleted when the app was uninstalled.
 *
 * Shopify removes everything the app owned there: the offers' discounts, the payment rule that hides Cash on
 * Delivery on a Partial COD advance checkout, and the app data the theme's COD button block reads (its look, and
 * whether the seller switched the form off). Our own records stay for 48 hours, so without this the admin showed
 * an offer as On while the cart gave no discount.
 *
 * utils/bootstrapStore.js sets Store.restoreNeeded on a reinstall. The poller does the work here once the store's
 * plan is confirmed, and tries again every RETRY_MS until every part worked, MAX_TRIES times at most (an offer
 * Shopify refuses shows its error on the Upsell offers screen).
 */

const Store = require('../models/Store');
const CodFormDesign = require('../models/CodFormDesign');
const PartialCod = require('../models/PartialCod');
const { NO_PLAN_FILTER } = require('../utils/plans');

const RETRY_MS = 10 * 60e3;
const MAX_TRIES = 12;
const PER_TICK = 5;

/** Reinstalled stores that may use the app: plan confirmed (early access and internal stores have no plan check). */
function dueFilter(now) {
  return {
    restoreNeeded: true,
    uninstalledAt: null,
    restoreTries: { $not: { $gte: MAX_TRIES } },
    $or: [{ planCheckedAt: { $ne: null } }, { betaTier: { $ne: null } }, { isInternal: true }],
    $nor: [NO_PLAN_FILTER],
    $and: [{ $or: [{ restoreTriedAt: null }, { restoreTriedAt: { $lte: new Date(now.getTime() - RETRY_MS) } }] }],
  };
}

/** Every part for one store. -> names of the parts that did not work. */
async function restoreStore(shopDomain) {
  const parts = {
    offers: async () => (await require('./offerSync').syncOffers(shopDomain)).synced,
    codSwitch: () => require('../utils/codSwitch').syncCodButton(shopDomain),
    codButtonLook: async () => !(await CodFormDesign.exists({ shopDomain }))
      || require('../utils/codFormDesign').syncSavedButton(shopDomain),
    hideCod: async () => !(await PartialCod.exists({ shopDomain, enabled: true }))
      || !!(await require('./hideCodCustomization').ensureHideCod(await Store.findOne({ shopDomain }))),
  };
  const failed = [];
  for (const [name, run] of Object.entries(parts)) {
    let ok = false;
    try { ok = await run(); } catch (err) { console.error(`[reinstall] ${shopDomain}: ${name} failed:`, err.message); }
    if (!ok) failed.push(name);
  }
  return failed;
}

/** Poller entry. -> number of stores fully restored. */
async function processReinstalls(now = new Date()) {
  let done = 0;
  for (let i = 0; i < PER_TICK; i++) {
    // Claimed first, so a second server (during a deploy) does not create the discounts twice.
    const store = await Store.findOneAndUpdate(dueFilter(now), { $set: { restoreTriedAt: now }, $inc: { restoreTries: 1 } })
      .select('shopDomain').lean();
    if (!store) break;
    const failed = await restoreStore(store.shopDomain);
    if (failed.length) {
      console.warn(`[reinstall] ${store.shopDomain}: not put back yet: ${failed.join(', ')}`);
      continue;
    }
    await Store.updateOne({ shopDomain: store.shopDomain, restoreTriedAt: now }, { $set: { restoreNeeded: false, restoreTriedAt: null, restoreTries: 0 } });
    console.log(`[reinstall] ${store.shopDomain}: offers and COD settings put back`);
    done += 1;
  }
  return done;
}

module.exports = { processReinstalls, restoreStore, RETRY_MS, MAX_TRIES };
