'use strict';

/**
 * Phase 184 — the look of every email a shopper gets by itself: the store's logo or name, a white card, and one
 * clear button. Tables and inline styles, because mail apps ignore most other CSS. The Automation page shows the
 * same thing on its phone (frontend/app/admin/automation).
 */

const FONT = 'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;';
const MAX_ITEMS = 4;

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const isHttps = (url) => /^https:\/\/[^\s"'<>]+$/.test(String(url || ''));

/** Plain words -> email HTML: a blank line starts a new paragraph. */
function paragraphs(text) {
  return String(text || '').trim().split(/\n{2,}/).filter(Boolean)
    .map((p) => `<p style="margin:0 0 14px;">${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('');
}

function button(href, label, color = '#4f46e5') {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 6px;"><tr>`
    + `<td align="center" style="border-radius:10px;background:${escapeHtml(color)};">`
    + `<a href="${escapeHtml(href)}" style="display:block;padding:14px 20px;border-radius:10px;color:#ffffff;`
    + `text-decoration:none;font-weight:600;font-size:16px;line-height:20px;">${escapeHtml(label)}</a></td></tr></table>`;
}

/** What was left in the cart: photo, name and price, one line each. `money(n)` writes an amount. */
function itemRows(items, { imageUrl, money }) {
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  const line = 'padding:12px 0;border-top:1px solid #ececef;font-size:15px;line-height:21px;';
  const rows = list.slice(0, MAX_ITEMS).map((i, n) => {
    const qty = Number(i.quantity) || 1;
    const photo = n === 0 && isHttps(imageUrl)
      ? `<img src="${escapeHtml(imageUrl)}" alt="" width="56" height="56" style="display:block;width:56px;height:56px;border-radius:10px;object-fit:cover;">`
      : '';
    const price = (Number(i.price) || 0) * qty;
    return `<tr>${photo ? `<td width="68" style="${line}">${photo}</td>` : ''}`
      + `<td${photo ? '' : ' colspan="2"'} style="${line}">${escapeHtml(i.title || 'Item')}${qty > 1 ? ` &times; ${qty}` : ''}</td>`
      + `<td align="right" style="${line}font-weight:600;white-space:nowrap;">${price ? escapeHtml(money(price)) : ''}</td></tr>`;
  }).join('');
  const more = list.length - MAX_ITEMS;
  const rest = more > 0
    ? `<tr><td colspan="3" style="${line}color:#6b6560;">and ${more} more item${more === 1 ? '' : 's'}</td></tr>` : '';
  return rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 0;border-bottom:1px solid #ececef;">${rows}${rest}</table>` : '';
}

/** The whole email. `body` is ready HTML, `footer` the small lines under the card (ready HTML). */
function emailPage({ storeName, logoUrl, body, footer }) {
  const head = isHttps(logoUrl)
    ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(storeName)}" height="36" style="display:block;height:36px;max-width:200px;">`
    : `<span style="font-size:19px;line-height:26px;font-weight:700;color:#0b0b12;">${escapeHtml(storeName)}</span>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f2;"><tr><td align="center" style="padding:28px 14px;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;${FONT}">`
    + (storeName || isHttps(logoUrl) ? `<tr><td style="padding:0 6px 16px;">${head}</td></tr>` : '')
    + `<tr><td style="padding:28px 26px;border-radius:18px;background:#ffffff;color:#1b1b1f;font-size:16px;line-height:25px;">${body}</td></tr>`
    + `<tr><td style="padding:18px 6px 0;font-size:12.5px;line-height:19px;color:#78716c;">${footer}</td></tr>`
    + '</table></td></tr></table>';
}

module.exports = { emailPage, paragraphs, button, itemRows, escapeHtml };
