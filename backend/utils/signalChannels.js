'use strict';

const { isOrderUpdate } = require('./orderUpdates');

/**
 * Phase 184 — which ways (push, email) an automatic message may use. `config` is the shop's SignalConfig row for
 * it; none saved = every way is on. WhatsApp has its own switches (WhatsAppAccount.messages).
 * Phase 185: shipping emails start off, because Shopify already emails those itself.
 */
const WAYS = ['push', 'email'];

/** The ways that are off until the seller switches them on. */
const offAtFirst = (type) => (isOrderUpdate(type) ? ['email'] : []);

function waysOn(config, type) {
  if (config && config.enabled === false) return [];
  const off = config ? config.offChannels || [] : offAtFirst(type);
  return WAYS.filter((w) => !off.includes(w));
}

const isWayOn = (config, way, type) => waysOn(config, type).includes(way);

/** The SignalConfig $set that makes exactly these ways on. */
function waysPatch(ways) {
  const on = WAYS.filter((w) => ways.includes(w));
  return on.length
    ? { enabled: true, offChannels: WAYS.filter((w) => !on.includes(w)) }
    : { enabled: false, offChannels: [] };
}

module.exports = { WAYS, waysOn, isWayOn, waysPatch, offAtFirst };
