'use strict';

/**
 * Phase 185 — the messages about an order on its way. `key` names the message (SignalConfig, ScheduledJob, WhatsApp
 * outbox and template), `stage` what happened (services/shippingUpdates), `setting` its WhatsApp switch.
 *
 * They are news the customer waits for, not marketing: fixed words instead of the AI's, and they don't use up the
 * customer's message limit unless the seller chose "Count as messages".
 */
const UPDATES = [
  { key: 'order_shipped', stage: 'shipped', setting: 'orderShipped', label: 'Shipped' },
  { key: 'order_arriving', stage: 'arriving', setting: 'orderArriving', label: 'Out for delivery' },
  { key: 'order_delivered', stage: 'delivered', setting: 'orderDelivered', label: 'Delivered' },
];
const KEYS = UPDATES.map((u) => u.key);
const isOrderUpdate = (type) => KEYS.includes(type);

module.exports = { UPDATES, KEYS, isOrderUpdate };
