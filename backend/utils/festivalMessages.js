'use strict';

/**
 * Phase 161 — the ready-made words a seller can pick for a festival push, per kind of message.
 * festivals.json has the greeting and the wish of each festival; the rest is built from them.
 * No kind claims a discount or a sale unless the seller picked "Special offer".
 * {offer} and {code} are filled in with what the seller types.
 */
function festivalMessages(f) {
  const name = String(f.name).replace(/\s*\(.*\)$/, '');
  const hello = `${f.greeting}! ${f.emoji}`;
  const out = { wishes: { title: f.quiet ? `${f.greeting} ${f.emoji}` : hello, body: f.wish } };
  // A day of mourning or remembrance: no offers and no gifts, only a greeting or the seller's own words.
  if (f.quiet) return out;
  return {
    ...out,
    offer: {
      title: `${name} Special Offer`,
      body: `${hello} Enjoy special offers at our store. Shop now.`,
      filledTitle: `${name} offer: {offer}`,
      filledBody: `${hello} {offer} at our store. Shop now.`,
      codeLine: ' Use code {code}.',
    },
    gifts: { title: `${name} gift ideas 🎁`, body: `Find a gift your loved ones will like this ${name}. See our picks.` },
    collection: { title: `New for ${name} ${f.emoji}`, body: `${f.greeting}! Our ${name} collection is here. Take a look.` },
    thanks: { title: 'Thank you from all of us 🙏', body: `${hello} Thank you for being with us. We are happy to have you.` },
  };
}

module.exports = { festivalMessages };
