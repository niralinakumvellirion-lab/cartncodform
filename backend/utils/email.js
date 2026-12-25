const { Resend } = require('resend');
const { renderEmailDocument } = require('./emailEngine');
const { buildUnsubscribeHeaders, buildUnsubscribeUrl } = require('./unsubscribeToken');
const { FROM, storeDisplayName, sendFromStore } = require('./emailSender');

// The Resend constructor throws if the key is falsy, which would crash server
// startup when RESEND_API_KEY is unset. Fall back to a placeholder so the app
// still boots; sends then fail with an auth error that is caught and logged.
const resend = new Resend(process.env.RESEND_API_KEY || 're_placeholder_no_key');

// RFC 8058 one-click unsubscribe headers. Resend v6+ accepts these via the
// `headers` option. No functional unsubscribe flow yet — the mailto gives
// recipients a valid target and satisfies Gmail/Yahoo bulk-sender requirements.
const UNSUBSCRIBE_HEADERS = {
  'List-Unsubscribe': '<mailto:unsubscribe@shopireachboost.com>',
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
};

// Default accent used when store has no brand color set.
const DEFAULT_ACCENT = '#4f46e5';

// --- small HTML helpers -------------------------------------------------------

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function money(n) {
  const num = Number(n) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function button(href, label) {
  return (
    `<a href="${escapeHtml(href)}" ` +
    `style="display:inline-block;background:#4f46e5;color:#ffffff;` +
    `text-decoration:none;padding:12px 20px;border-radius:8px;` +
    `font-weight:600;font-family:Arial,Helvetica,sans-serif;">${escapeHtml(label)}</a>`
  );
}

function shell(innerHtml) {
  return (
    `<div style="font-family:Arial,Helvetica,sans-serif;color:#111827;` +
    `max-width:560px;margin:0 auto;padding:24px;">${innerHtml}</div>`
  );
}

/**
 * Build a complete email HTML document via emailEngine.
 *
 * Accepts both the original legacy param names (storeName, primaryColor,
 * offerText, trustText, ctaLabel, bodyHtml) and the new design-object names
 * (store, color, offer, note, cta, body, layout, …). Legacy names are mapped
 * internally; new names pass straight through. All params are optional.
 */
function buildEmailHtml({
  // ── legacy names (still accepted) ──────────────────────────────────────────
  subject, bodyHtml, imageUrl, ctaLabel, ctaUrl,
  storeName, logoUrl, primaryColor, offerText, trustText,
  // ── new design-object names (pass through) ──────────────────────────────────
  body, layout, hFont, bFont, radius, pageBg, cardBg,
  eyebrow, headline, offer, image, store, color, cta, note,
  imgW, imgH, showLogo, unsubscribeUrl, preheader, placeholder,
} = {}) {
  // Convert legacy bodyHtml → plain text body when body not supplied directly.
  var plainBody = body;
  if (plainBody == null && bodyHtml != null) {
    plainBody = String(bodyHtml)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '');
  }

  var design = {
    layout:   layout  || 'hero',
    color:    color   || primaryColor || '#4f46e5',
    hFont:    hFont   || 'arial',
    bFont:    bFont   || 'arial',
    radius:   radius  || 'round',
    store:    store   || storeName   || '',
    subject:  subject || '',
    eyebrow:  eyebrow || '',
    headline: headline || subject   || '',
    // offer and offerText both accepted; prefer the direct name.
    offer:    offer   !== undefined ? offer   : offerText,
    body:     plainBody || '',
    cta:      cta     || ctaLabel   || '',
    ctaUrl:   ctaUrl  || null,
    note:     note    || trustText  || '',
    image:    image   || imageUrl   || null,
    logoUrl:  logoUrl || null,
    showLogo: showLogo || false,
    unsubscribeUrl: unsubscribeUrl || null,
    preheader:  preheader  || null,
    placeholder: placeholder || false,
  };
  if (imgW  != null) design.imgW  = imgW;
  if (imgH  != null) design.imgH  = imgH;
  if (pageBg != null) design.pageBg = pageBg;
  if (cardBg != null) design.cardBg = cardBg;

  return renderEmailDocument(design);
}

// ---------------------------------------------------------------------------
// 1. Abandoned cart reminder -> the customer
// ---------------------------------------------------------------------------

async function sendAbandonedCartEmail(customer, options = {}) {
  try {
    if (!customer || !customer.email) {
      // No email on file — nothing to send.
      return { success: false, error: 'no customer email' };
    }

    const items = Array.isArray(customer.cartItems) ? customer.cartItems : [];
    const rows = items
      .map((i) => {
        const qty = i.quantity || 1;
        const line = (Number(i.price) || 0) * qty;
        return (
          `<tr>` +
          `<td style="padding:6px 0;">${escapeHtml(i.title || 'Item')} &times; ${qty}</td>` +
          `<td style="padding:6px 0;text-align:right;">${money(line)}</td>` +
          `</tr>`
        );
      })
      .join('');

    // Optional overrides (per automation step / test send).
    const subject = options.subject || 'You left something behind! 🛒';
    const introHtml = options.body
      ? `<p style="margin:0 0 16px;color:#111827;">${escapeHtml(options.body)}</p>`
      : '';
    const cta = options.cartUrl || process.env.FRONTEND_URL || '#';

    const shopDomain = customer.shopDomain || '';
    const storeName = await storeDisplayName(shopDomain);
    const profileId = options.profileId ? String(options.profileId) : null;
    const unsubUrl = (shopDomain && profileId)
      ? buildUnsubscribeUrl(shopDomain, profileId)
      : 'mailto:unsubscribe@shopireachboost.com';
    const headers = (shopDomain && profileId)
      ? buildUnsubscribeHeaders(shopDomain, profileId)
      : UNSUBSCRIBE_HEADERS;

    const html = shell(
      `<h1 style="font-size:22px;margin:0 0 12px;">You forgot something!</h1>` +
        `<p style="margin:0 0 16px;color:#4b5563;">Here's what's still waiting in your cart:</p>` +
        `${introHtml}` +
        `<table style="width:100%;border-collapse:collapse;font-size:14px;">` +
        `${rows || '<tr><td style="padding:6px 0;color:#6b7280;">Your saved items</td></tr>'}` +
        `<tr><td style="padding:10px 0;border-top:1px solid #e5e7eb;font-weight:700;">Total</td>` +
        `<td style="padding:10px 0;border-top:1px solid #e5e7eb;text-align:right;font-weight:700;">` +
        `${money(customer.cartValue)}</td></tr>` +
        `</table>` +
        `<p style="margin:24px 0;">${button(cta, 'Complete Your Order')}</p>` +
        `<p style="margin:32px 0 0;font-size:12px;color:#9ca3af;">` +
        `This reminder was sent by ${escapeHtml(storeName || 'the store')}</p>` +
        `<p style="margin:6px 0 0;font-size:12px;color:#9ca3af;">` +
        `Don't want these emails? <a href="${escapeHtml(unsubUrl)}" style="color:#6b7280;">Unsubscribe</a></p>`
    );

    const { error } = await sendFromStore(resend, {
      to: customer.email,
      subject: subject,
      html,
      headers,
    }, storeName);

    if (error) throw new Error(error.message || JSON.stringify(error));

    console.log(`[email] abandoned_cart sent (profileId: ${customer._id})`);
    return { success: true };
  } catch (err) {
    console.error(`Email failed: ${err.message}`);
    return { success: false, error: err.message };
  }
}

// ---------------------------------------------------------------------------
// 2. New COD order alert -> the store owner
// ---------------------------------------------------------------------------

async function sendNewCodOrderEmail(order, ownerEmail, opts = {}) {
  try {
    if (!ownerEmail) {
      return { success: false, error: 'no owner email' };
    }
    if (!order) {
      return { success: false, error: 'no order' };
    }

    const qty = Number(order.quantity) || 1;
    const price = Number(order.productPrice) || 0;
    const { codTotal, codDiscountLine, formatMoney } = require('./codMoney');
    const total = codTotal(order);
    const fmt = (n) => formatMoney(n, opts && opts.currency);
    const disc = codDiscountLine(order);
    const advance = Number(order.advance && order.advance.amount) || 0; // Phase 111 — Partial COD

    const html = shell(
      `<h1 style="font-size:22px;margin:0 0 12px;">New COD Order!</h1>` +
        `<h2 style="font-size:15px;margin:20px 0 6px;color:#374151;">Customer details</h2>` +
        `<table style="width:100%;border-collapse:collapse;font-size:14px;">` +
        `<tr><td style="padding:4px 0;color:#6b7280;">Name</td><td style="padding:4px 0;">${escapeHtml(order.name)}</td></tr>` +
        `<tr><td style="padding:4px 0;color:#6b7280;">Phone</td><td style="padding:4px 0;">${escapeHtml(order.phone)}</td></tr>` +
        `<tr><td style="padding:4px 0;color:#6b7280;">Address</td><td style="padding:4px 0;">${escapeHtml(order.address)}</td></tr>` +
        `<tr><td style="padding:4px 0;color:#6b7280;">City</td><td style="padding:4px 0;">${escapeHtml(order.city)}</td></tr>` +
        `<tr><td style="padding:4px 0;color:#6b7280;">Pincode</td><td style="padding:4px 0;">${escapeHtml(order.pincode)}</td></tr>` +
        `</table>` +
        `<h2 style="font-size:15px;margin:20px 0 6px;color:#374151;">Product</h2>` +
        `<table style="width:100%;border-collapse:collapse;font-size:14px;">` +
        `<tr><td style="padding:4px 0;color:#6b7280;">Item</td><td style="padding:4px 0;">${escapeHtml(order.productName)}</td></tr>` +
        `<tr><td style="padding:4px 0;color:#6b7280;">Price</td><td style="padding:4px 0;">${escapeHtml(fmt(price))}</td></tr>` +
        `<tr><td style="padding:4px 0;color:#6b7280;">Quantity</td><td style="padding:4px 0;">${qty}</td></tr>` +
        (disc ? `<tr><td style="padding:4px 0;color:#6b7280;">Discount</td><td style="padding:4px 0;color:#16a34a;">${escapeHtml(disc.label)} −${escapeHtml(fmt(disc.amount))}</td></tr>` : '') +
        `<tr><td style="padding:10px 0;border-top:1px solid #e5e7eb;font-weight:700;">Total</td>` +
        `<td style="padding:10px 0;border-top:1px solid #e5e7eb;font-weight:700;">${escapeHtml(fmt(total))}</td></tr>` +
        (advance > 0
          ? `<tr><td style="padding:4px 0;color:#6b7280;">Paid online (advance)</td><td style="padding:4px 0;color:#16a34a;">${escapeHtml(fmt(advance))}</td></tr>` +
            `<tr><td style="padding:4px 0;font-weight:700;">Collect in cash</td><td style="padding:4px 0;font-weight:700;">${escapeHtml(fmt(Math.max(0, Math.round((total - advance) * 100) / 100)))}</td></tr>`
          : '') +
        `</table>` +
        `<p style="margin:32px 0 0;font-size:12px;color:#9ca3af;">Powered by ShopiReachBoost AI</p>`
    );

    const { error } = await resend.emails.send({
      from: FROM,
      to: ownerEmail,
      subject: 'New COD Order Received! 📦',
      html,
    });

    if (error) throw new Error(error.message || JSON.stringify(error));

    console.log(`Email sent: new_cod_order to ${ownerEmail}`);
    return { success: true };
  } catch (err) {
    console.error(`Email failed: ${err.message}`);
    return { success: false, error: err.message };
  }
}

// ---------------------------------------------------------------------------
// 3. Automation marketing email -> a customer (brain-scheduled, arbitrary
//    subject/body — see backend/services/aiService.js generateEmailCopy())
// ---------------------------------------------------------------------------

async function sendMarketingEmail(to, subject, htmlBody, shopDomain, profileId) {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[email] RESEND_API_KEY not set — skipping');
    return { skipped: true };
  }
  if (!to || !to.includes('@')) {
    console.warn('[email] Invalid email address — skipping');
    return { skipped: true };
  }

  const unsubUrl = (shopDomain && profileId)
    ? buildUnsubscribeUrl(shopDomain, String(profileId))
    : 'mailto:unsubscribe@shopireachboost.com';
  const headers = (shopDomain && profileId)
    ? buildUnsubscribeHeaders(shopDomain, String(profileId))
    : UNSUBSCRIBE_HEADERS;
  const storeName = await storeDisplayName(shopDomain);

  // Reuse the shared client above (already guarded against a missing key)
  // rather than constructing a second Resend SDK instance per call.
  const { data, error } = await sendFromStore(resend, {
    to,
    subject,
    html: `
      <div style="font-family:-apple-system,BlinkMacSystemFont,
        sans-serif;max-width:600px;margin:0 auto;
        padding:32px 24px;background:#f9fafb">
        <div style="background:#fff;border-radius:16px;
          border:1px solid #e5e7eb;padding:32px">
          <div style="font-size:16px;color:#111827;
            line-height:1.6">
            ${htmlBody}
          </div>
          <hr style="margin:24px 0;border:none;
            border-top:1px solid #f3f4f6">
          <p style="font-size:12px;color:#9ca3af;margin:0">
            You received this because you subscribed to
            notifications from ${escapeHtml(storeName || 'this store')}.
            <br><a href="${escapeHtml(unsubUrl)}" style="color:#9ca3af;">Unsubscribe</a>
          </p>
        </div>
      </div>
    `,
    headers,
  }, storeName);

  if (error) {
    console.error('[email] Resend error:', error.message);
    throw new Error(error.message);
  }

  // Never log the recipient address (CLAUDE.md: no PII in console.log).
  console.log('[email] Marketing email sent for shop', shopDomain);
  return { success: true, id: data?.id };
}

// ---------------------------------------------------------------------------
// 4. COD order confirmation -> the customer (not wired up yet)
// ---------------------------------------------------------------------------

async function sendCodOrderConfirmationEmail(order) {
  try {
    // TODO: integrate customer email later. COD customers may not provide an
    // email address on the form, so there is nothing to send to right now.
    // When the COD form collects an email, send a confirmation here.
    return { success: true };
  } catch (err) {
    console.error(`Email failed: ${err.message}`);
    return { success: false, error: err.message };
  }
}

/** Phase 179 — to the app owner: an early access seller says they paid for extra SMS. Never throws. */
async function sendSmsTopupEmail(to, { code, shopName, sms, amount }) {
  try {
    const { error } = await resend.emails.send({
      from: FROM,
      to,
      subject: `${code} paid ₹${amount} for ${sms} SMS`,
      html: shell(
        `<h1 style="font-size:22px;margin:0 0 12px;">Check a UPI payment</h1>` +
          `<p style="margin:0 0 20px;font-size:14px;">${escapeHtml(shopName)} (${escapeHtml(code)}) says they paid <b>₹${Number(amount)}</b> for <b>${Number(sms)} SMS</b>. ` +
          `The payment note is <b>SMS ${escapeHtml(code)}</b>. Add the SMS once the money is in your account.</p>` +
          button('https://admin.shopireachboost.com/beta-sellers', 'Open Beta sellers')
      ),
    });
    if (error) throw new Error(error.message || 'refused');
    return { success: true };
  } catch (err) {
    console.error('[email] SMS top-up email failed:', err.message);
    return { success: false, error: err.message };
  }
}

module.exports = {
  FROM,
  UNSUBSCRIBE_HEADERS,
  buildEmailHtml,
  sendAbandonedCartEmail,
  sendNewCodOrderEmail,
  sendCodOrderConfirmationEmail,
  sendMarketingEmail,
  sendSmsTopupEmail,
};
