const crypto = require('crypto');
const { isFactual } = require('../utils/factualCopy');
const { cleanPlaceholders } = require('../utils/copyPlaceholders');
const CopyCache = require('../models/CopyCache');
const { buildCacheKey } = CopyCache;
// AI-written copy is a Growth/Pro feature (utils/plans.js). Other plans get the built-in templates.
const { aiCopyAllowed } = require('../utils/planUsage');
const { fallbackCopy, isCartSignal, MEANING, PUSH, EMAIL } = require('../utils/signalCopy');
const { isOrderUpdate } = require('../utils/orderUpdates');

/**
 * Layer 4 — AI. Narrow, cached use of the Anthropic API for:
 *   - generateCopy()             message title/body/subject (cached COPY_DAYS)
 *   - generateWeeklyNarrative()  one paragraph for the merchant
 *   - generateInsights()         one sentence per deterministic insight
 *
 * Raw fetch — the `anthropic` SDK is NOT installed. If LLM_API_KEY is unset,
 * every function returns a graceful fallback and NEVER throws (the poller
 * depends on this).
 */

// A message keeps its words this long (or until the seller changes the store's voice), so what the seller reads on
// the Automation page is what customers get. It was a day, with new words every morning (phase 184).
const COPY_DAYS = 30;

const API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = process.env.LLM_MODEL || 'claude-sonnet-4-6';

const SYSTEM_PROMPT =
  "You are a retention copywriter for an Indian D2C Shopify store. " +
  "Write in the store's voice. Be concise, warm, and direct. " +
  'Never mention competitor brands. Never make up discounts or ' +
  "promises the store hasn't offered. Use only facts given in the input: never claim stock levels or " +
  'scarcity (e.g. "only 3 left", "selling fast"), deadlines, new arrivals or collections, that an item ' +
  'is saved or reserved, how many people viewed or bought something, or product details you were not ' +
  'given. Output only valid JSON.';

const NO_PLACEHOLDERS = '- No square brackets, blanks to fill in, or button text: a button is added below your text\n';

function hasKey() {
  return Boolean(process.env.LLM_API_KEY);
}

// An automatic message must not carry a claim the app cannot back with store data (App Review 1.1.4).
// AI copy (fresh or cached) with such a claim is replaced by the factual built-in template.
// Made-up buttons and blanks ("[Return to Cart]") are taken out here too, so cached copy is cleaned as well.
function factualOr(raw, fallback, signalType) {
  const copy = { ...raw };
  for (const k of ['title', 'body', 'subject']) {
    if (copy[k]) copy[k] = cleanPlaceholders(copy[k]) || fallback[k] || '';
  }
  if (isFactual([copy.title, copy.body, copy.subject], { signalType })) return copy;
  console.warn(`[ai] copy for ${signalType} made an unbacked claim; using the built-in template`);
  return fallback;
}

async function anthropic(userPrompt, { maxTokens = 500, system = null, signal = null } = {}) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'x-api-key': process.env.LLM_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    ...(signal ? { signal } : {}),
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      ...(system ? { system } : {}),
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`anthropic ${res.status}: ${data && data.error && data.error.message}`);
  }
  const text = (data && data.content && data.content[0] && data.content[0].text) || '';
  const promptTokens = (data && data.usage && data.usage.input_tokens) || 0;
  return { text, promptTokens };
}

// Pull the first {...} block out of a possibly fenced / prose-wrapped reply.
function parseJsonBlock(text) {
  const match = text.match(/\{[\s\S]*\}/);
  return JSON.parse(match ? match[0] : text);
}

const voiceHashOf = (voice) => crypto.createHash('md5').update(JSON.stringify(voice || {})).digest('hex');

/**
 * Phase 184: the words generateCopy would answer now, for many messages at once and without ever asking the AI.
 * `pairs` [{ signalType, channel }] -> the same order; null = the AI writes this one on its first send (or when the
 * seller opens it, automaticMessages.wordsFor).
 */
async function peekCopies(store, pairs) {
  const shopDomain = (store && store.shopDomain) || '';
  const builtIn = (p) => ({ ...fallbackCopy(p.signalType, p.channel) });
  if (!(await aiCopyAllowed(shopDomain))) return pairs.map(builtIn);
  const hash = voiceHashOf(store.voice);
  const keys = pairs.map((p) => buildCacheKey(shopDomain, p.signalType, null, p.channel, hash));
  const hits = await CopyCache.find({ cacheKey: { $in: keys } }).lean();
  return pairs.map((p, i) => {
    if (isOrderUpdate(p.signalType)) return builtIn(p); // phase 185: never the AI's words
    const hit = hits.find((h) => h.cacheKey === keys[i]);
    if (hit) return factualOr({ title: hit.title || '', body: hit.body || '', subject: hit.subject || '' }, builtIn(p), p.signalType);
    return hasKey() ? null : builtIn(p);
  });
}

// ---------------------------------------------------------------------------
// generateCopy
// ---------------------------------------------------------------------------
async function generateCopy(store, signalType, product, channel) {
  const fallback = fallbackCopy(signalType, channel); // phase 158: each event has its own words
  const shopDomain = (store && store.shopDomain) || '';
  const voice = (store && store.voice) || {};
  const productId = product && product.productId ? String(product.productId) : null;

  // 0. news about an order (phase 185) or a plan without AI copy -> built-in template (cached AI copy is not
  // reused either)
  if (isOrderUpdate(signalType) || !(await aiCopyAllowed(shopDomain))) {
    return { ...fallback };
  }

  const cacheKey = buildCacheKey(shopDomain, signalType, productId, channel, voiceHashOf(voice));

  // 1. cache
  try {
    const hit = await CopyCache.findOne({ cacheKey });
    if (hit) {
      console.log(`[ai] cache hit for ${cacheKey.slice(0, 8)}`);
      return factualOr(
        { title: hit.title || '', body: hit.body || '', subject: hit.subject || '' },
        { ...fallback },
        signalType
      );
    }
  } catch (err) {
    console.warn('[ai] cache lookup failed:', err.message);
  }

  // 2. no key -> fallback (do not touch the API)
  if (!hasKey()) {
    return { ...fallback };
  }

  // 3. build the prompt + call
  const priceStr = product && product.price ? String(product.price) : '';
  const productLabel = (product && product.title) || (isCartSignal(signalType) ? 'their cart' : 'none');
  const userPrompt =
    `Store voice: ${JSON.stringify(voice)}\n` +
    `Signal: ${signalType}${MEANING[signalType] ? ` (${MEANING[signalType]})` : ''}\n` +
    `Product: ${productLabel} — ₹${priceStr}\n` +
    `Channel: ${channel}\n\n` +
    (channel === 'push'
      ? `Write a web push notification:\n` +
        `- title: max 50 chars\n` +
        `- body: max 90 chars\n` +
        `- Use emoji if store.voice.emoji is true\n` +
        `- End with store.voice.signOff if set`
      : `Write a re-engagement email:\n` +
        `- subject: max 60 chars\n` +
        `- body: 2–3 short paragraphs, plain text, no HTML\n` +
        NO_PLACEHOLDERS +
        (isCartSignal(signalType)
          ? `- Warm opening, clear CTA ("Return to your cart" or similar)\n`
          : '- Warm opening. This is not a cart reminder: do not mention a cart\n') +
        `- End with store.voice.signOff`) +
    `\n\nRespond ONLY with JSON: ` +
    (channel === 'push'
      ? '{"title":"...","body":"..."}'
      : '{"subject":"...","body":"..."}');

  let parsed;
  let promptTokens = 0;
  try {
    const out = await anthropic(userPrompt, { maxTokens: 500, system: SYSTEM_PROMPT });
    promptTokens = out.promptTokens;
    parsed = parseJsonBlock(out.text);
  } catch (err) {
    console.warn(`[ai] generateCopy failed (${signalType}/${channel}):`, err.message);
    return { ...fallback };
  }

  const result = factualOr(
    {
      title: parsed.title || fallback.title || '',
      body: parsed.body || fallback.body || '',
      subject: parsed.subject || fallback.subject || '',
    },
    { ...fallback },
    signalType
  );

  // 4. cache it
  try {
    await CopyCache.create({
      shopDomain,
      cacheKey,
      signalType,
      channel,
      title: result.title,
      body: result.body,
      subject: result.subject,
      promptTokens,
      expiresAt: new Date(Date.now() + COPY_DAYS * 24 * 60 * 60 * 1000),
    });
  } catch (err) {
    if (!err || err.code !== 11000) console.warn('[ai] cache save failed:', err.message);
  }

  console.log(`[ai] generated copy for ${signalType}/${channel}, tokens=${promptTokens}`);
  return result;
}

// ---------------------------------------------------------------------------
// generateEmailCopy — signal-type marketing email copy, sent by the poller
// in addition to a push (see server.js processScheduledJobs()).
// ---------------------------------------------------------------------------

// One template per signal type the poller may email. Signal types not
// listed here (browse_abandon, cod_to_prepaid) fall back to 'lapsing' —
// neither is currently in server.js's EMAIL_SIGNAL_TYPES gate, so that
// fallback is not reachable today, but is kept for forward-compatibility.
const SIGNAL_EMAIL_TEMPLATES = {
  // Factual only (App Review 1.1.4): no stock, deadline, "new arrivals" or "saved for you" claims.
  cart_abandon: {
    subject: 'You left something in your cart',
    body: "You left something behind. Come back and complete your order whenever you're ready.",
  },
  checkout_abandon: {
    subject: 'Almost there — complete your order',
    body: "You were so close! Come back and complete checkout whenever you're ready.",
  },
  high_intent: {
    subject: 'We noticed your interest',
    body: "You've been checking out one of our products. We think you're going to love it.",
  },
  price_hesitation: {
    subject: 'Still thinking about it?',
    body: 'Take another look at the details of what you were viewing before you decide.',
  },
  lapsing: {
    subject: 'We miss you!',
    body: "It's been a while. Come back and browse the store whenever you like.",
  },
  winback: {
    subject: 'A special message for you',
    body: "We'd love to have you back. Take a look around the store whenever you're ready.",
  },
  post_purchase_d3: {
    subject: 'How are you enjoying your purchase?',
    body: "We hope you're loving your recent order. Your feedback means a lot to us.",
  },
  back_in_stock: {
    subject: "It's back in stock!",
    body: 'Great news — a product you were interested in is back in stock.',
  },
  price_drop: {
    subject: 'Price just dropped on your saved item',
    body: "The item you were eyeing is now cheaper. Now's the perfect time to buy.",
  },
  email_capture: {
    subject: 'Thank you for subscribing',
    body: "Welcome! You're now part of our community. Enjoy exclusive updates and offers.",
  },
  birthday: {
    subject: 'Happy Birthday! A gift from us 🎂',
    body: 'Wishing you a wonderful birthday! We have a personal discount code just for you — use it on your next order.',
  },
};

/**
 * shopDomain is required (not part of the original spec for this function,
 * which took only (signal, voice, profileData)) — without it there is no
 * way to build a per-shop cache key, and without caching every job for an
 * EMAIL_SIGNAL_TYPES signal would call the LLM directly per customer at
 * send time, which is exactly what CLAUDE.md's "LLM calls ... are cached
 * in Mongo, and are never made per-customer at send time" rule forbids —
 * and which generateCopy() above already correctly avoids via CopyCache.
 * This reuses that same cache, keyed under channel 'email-marketing' so it
 * never collides with generateCopy()'s own 'email' cache entries (which
 * carry a different prompt/product shape).
 */
async function generateEmailCopy(shopDomain, signal, voice, profileData) {
  const signalType = (signal && signal.type) || 'lapsing';
  const template = SIGNAL_EMAIL_TEMPLATES[signalType] || SIGNAL_EMAIL_TEMPLATES.lapsing;

  const shop = shopDomain || '';
  if (!(await aiCopyAllowed(shop))) return template;
  const voiceHash = crypto.createHash('md5').update(JSON.stringify(voice || {})).digest('hex');
  const cacheKey = buildCacheKey(shop, signalType, null, 'email-marketing', voiceHash);

  // 1. cache
  try {
    const hit = await CopyCache.findOne({ cacheKey });
    if (hit) {
      console.log(`[ai] email copy cache hit for ${cacheKey.slice(0, 8)}`);
      return factualOr(
        { subject: hit.subject || template.subject, body: hit.body || template.body },
        template,
        signalType
      );
    }
  } catch (err) {
    console.warn('[ai] email copy cache lookup failed:', err.message);
  }

  // 2. no key -> template fallback (do not touch the API)
  if (!hasKey()) {
    return template;
  }

  // 3. build the prompt + call. profileData is accepted for a future
  // personalization pass but is always {} from the only caller today, so
  // it isn't folded into the prompt yet.
  try {
    const userPrompt =
      `Store voice: ${JSON.stringify(voice || {})}\n` +
      `Signal: ${signalType}\n\n` +
      `Write a re-engagement marketing email:\n` +
      `- subject: max 60 chars\n` +
      `- body: 2–3 short paragraphs, plain text, no HTML\n` +
      NO_PLACEHOLDERS +
      `- Warm opening, clear call to action\n` +
      `- End with store.voice.signOff if set\n\n` +
      `Respond ONLY with JSON: {"subject":"...","body":"..."}`;

    const out = await anthropic(userPrompt, { maxTokens: 500, system: SYSTEM_PROMPT });
    const parsed = parseJsonBlock(out.text);
    const result = factualOr(
      {
        subject: parsed.subject || template.subject,
        body: parsed.body || template.body,
      },
      template,
      signalType
    );

    // 4. cache it
    try {
      await CopyCache.create({
        shopDomain: shop,
        cacheKey,
        signalType,
        channel: 'email-marketing',
        body: result.body,
        subject: result.subject,
        promptTokens: out.promptTokens,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });
    } catch (err) {
      if (!err || err.code !== 11000) console.warn('[ai] email copy cache save failed:', err.message);
    }

    console.log(`[ai] generated email copy for ${signalType}, tokens=${out.promptTokens}`);
    return result;
  } catch (err) {
    console.warn(`[ai] generateEmailCopy failed (${signalType}):`, err.message);
    return template;
  }
}

// ---------------------------------------------------------------------------
// generateWeeklyNarrative
// ---------------------------------------------------------------------------
function ruleBasedNarrative(stats) {
  return (
    `This week: ${stats.messagesSent} messages sent to ${stats.profilesLookedAt} ` +
    `customers. ${stats.conversions} conversions, ₹${stats.revenueRecovered} recovered.`
  );
}

async function generateWeeklyNarrative(shopDomain, stats) {
  if (!hasKey() || !(await aiCopyAllowed(shopDomain))) return ruleBasedNarrative(stats);

  try {
    const prompt =
      'Write one paragraph (3–4 sentences) summarising this week\'s retention ' +
      'performance for an Indian D2C merchant. Be specific, honest, and ' +
      "encouraging. Use the merchant's perspective ('your store', 'your " +
      "customers'). No bullet points. Plain text only.\n\n" +
      JSON.stringify(stats);
    const out = await anthropic(prompt, { maxTokens: 400 });
    return (out.text || '').trim() || ruleBasedNarrative(stats);
  } catch (err) {
    console.warn('[ai] generateWeeklyNarrative failed:', err.message);
    return ruleBasedNarrative(stats);
  }
}

// ---------------------------------------------------------------------------
// generateInsights
// ---------------------------------------------------------------------------
async function generateInsights(shopDomain, rawInsights) {
  const list = Array.isArray(rawInsights) ? rawInsights : [];
  const fallback = list.map((i) => i.evidence);

  if (!hasKey() || list.length === 0 || !(await aiCopyAllowed(shopDomain))) return fallback;

  try {
    const prompt =
      'Rewrite each of the following retention insights as ONE short, ' +
      'merchant-friendly sentence. Keep the same order and count. ' +
      'Respond ONLY with a JSON array of strings.\n\n' +
      JSON.stringify(list);
    const out = await anthropic(prompt, { maxTokens: 400 });
    const arr = JSON.parse((out.text.match(/\[[\s\S]*\]/) || [out.text])[0]);
    if (Array.isArray(arr) && arr.length === list.length) {
      return arr.map((s) => String(s));
    }
    return fallback;
  } catch (err) {
    console.warn('[ai] generateInsights failed:', err.message);
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// generateTemplateCopy — merchant-triggered copy for EmailTemplate editor.
// Unlike the poller functions, this is interactive: it wraps the fetch in a
// 10 s AbortController so the UI never hangs. Returns { subject, body,
// fallback: boolean } and NEVER throws.
// ---------------------------------------------------------------------------

const FALLBACK_TEMPLATE = {
  special_offer: {
    subject: 'A note from our store',
    body: 'We have something we think you might like.\n\nTake a look at our latest picks when you get a chance.\n\nWe appreciate your support.',
    offerText: 'Special offer inside',
  },
  festival: {
    subject: 'Greetings from our store',
    body: 'We hope this season is treating you well.\n\nWe have put together a few things worth exploring.\n\nThank you for being part of our community.',
    offerText: null,  // derived from productTitle at call time
  },
  normal: {
    subject: 'An update from our store',
    body: "We wanted to share a quick update with you.\n\nTake a look at the store when you get a chance.\n\nThank you for your continued support.",
    offerText: null,
  },
};

async function generateTemplateCopy(shopDomain, shopName, type, productTitle, voice) {
  const fb = FALLBACK_TEMPLATE[type] || FALLBACK_TEMPLATE.normal;
  const v = voice || {};
  const voiceHash = crypto.createHash('md5').update(JSON.stringify(v)).digest('hex');
  const productKey = productTitle ? String(productTitle).trim().toLowerCase().slice(0, 100) : null;
  const cacheKey = buildCacheKey(shopDomain || '', type, productKey, 'email-template', voiceHash);

  // helper: compute offerText for fallback/error cases
  function fallbackOfferText() {
    if (type === 'festival' && productTitle) return `${String(productTitle).trim()} Special`;
    return fb.offerText || null;
  }

  if (!(await aiCopyAllowed(shopDomain))) {
    return { ...fb, offerText: fallbackOfferText(), fallback: true };
  }

  // 1. cache — title field reused to store offerText
  try {
    const hit = await CopyCache.findOne({ cacheKey });
    if (hit) {
      console.log(`[ai] template copy cache hit for ${cacheKey.slice(0, 8)}`);
      return {
        subject: hit.subject || fb.subject,
        body: hit.body || fb.body,
        offerText: hit.title || null,
        fallback: false,
      };
    }
  } catch (err) {
    console.warn('[ai] template copy cache lookup failed:', err.message);
  }

  // 2. no key → fallback
  if (!hasKey()) {
    return { ...fb, offerText: fallbackOfferText(), fallback: true };
  }

  // 3. build prompt + call with 10 s timeout
  const typeFraming = {
    special_offer: 'a promotional email highlighting a special offer or deal',
    festival: 'a festive greeting email with a warm seasonal tone and a special offer',
    normal: 'a general update or newsletter email',
  }[type] || 'a general email';

  const productLine = productTitle ? `Product featured: ${String(productTitle).trim()}\n` : '';
  const userPrompt =
    `Shop name: ${shopName || 'our store'}\n` +
    `Store voice: ${JSON.stringify(v)}\n` +
    productLine +
    `\nWrite ${typeFraming}.\n` +
    `- subject: plain and specific, under 50 characters, NO hype words (exciting, amazing, don't miss, act now, buy now, free, guaranteed, limited time), NO ALL CAPS` +
    (v.emoji ? `, at most one emoji\n` : `, no emoji\n`) +
    `- body: conversational and specific to the store/product, 2–3 short paragraphs, PLAIN TEXT, absolutely no HTML tags, no markdown, avoid spam trigger phrases (free, guaranteed, limited time, click here, buy now in caps)\n` +
    `- Natural opening, clear call to action\n` +
    (v.signOff ? `- End with this sign-off: ${v.signOff}\n` : '') +
    `- offerText: a short ribbon line shown above the email body, max 40 chars.\n` +
    `  special_offer → a short offer line, e.g. "15% Off Today" or "Limited Deal Inside"\n` +
    `  festival → "<FestivalName> Special", e.g. "Diwali Special"\n` +
    `  normal → empty string ""\n` +
    `\nRespond ONLY with JSON: {"subject":"...","body":"...","offerText":"..."}`;

  let parsed;
  let promptTokens = 0;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    let out;
    try {
      out = await anthropic(userPrompt, { maxTokens: 500, system: SYSTEM_PROMPT, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
    promptTokens = out.promptTokens;
    parsed = parseJsonBlock(out.text);
  } catch (err) {
    console.warn('[ai] generateTemplateCopy failed:', err.message);
    return { ...fb, offerText: fallbackOfferText(), fallback: true };
  }

  const result = {
    subject: parsed.subject || fb.subject,
    body: parsed.body || fb.body,
    offerText: parsed.offerText || fallbackOfferText() || null,
    fallback: false,
  };

  // 4. cache it — title field stores offerText
  try {
    await CopyCache.create({
      shopDomain: shopDomain || '',
      cacheKey,
      signalType: type,
      channel: 'email-template',
      body: result.body,
      subject: result.subject,
      title: result.offerText || '',
      promptTokens,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
  } catch (err) {
    if (!err || err.code !== 11000) console.warn('[ai] template copy cache save failed:', err.message);
  }

  console.log(`[ai] generated template copy for type=${type}, tokens=${promptTokens}`);
  return result;
}

module.exports = {
  generateCopy, peekCopies, generateEmailCopy, generateWeeklyNarrative, generateInsights, generateTemplateCopy,
  // Built-in copy, exported for the factual-copy tests (App Review 1.1.4).
  _builtInCopy: { SIGNAL_EMAIL_TEMPLATES, PUSH, EMAIL, FALLBACK_TEMPLATE, SYSTEM_PROMPT },
};
