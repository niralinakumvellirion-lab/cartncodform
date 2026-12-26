'use strict';

/**
 * Phase 184 — which ways (push, email) an automatic message may use. `config` is the shop's SignalConfig row for
 * it; none saved = every way is on. WhatsApp has its own switches (WhatsAppAccount.messages).
 */
const WAYS = ['push', 'email'];

function waysOn(config) {
  if (config && config.enabled === false) return [];
  const off = (config && config.offChannels) || [];
  return WAYS.filter((w) => !off.includes(w));
}

const isWayOn = (config, way) => waysOn(config).includes(way);

/** The SignalConfig $set that makes exactly these ways on. */
function waysPatch(ways) {
  const on = WAYS.filter((w) => ways.includes(w));
  return on.length
    ? { enabled: true, offChannels: WAYS.filter((w) => !on.includes(w)) }
    : { enabled: false, offChannels: [] };
}

module.exports = { WAYS, waysOn, isWayOn, waysPatch };
