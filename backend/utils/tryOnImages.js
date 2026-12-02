'use strict';

/**
 * Try-on pictures the seller uploads (phase 47): checks a picture sent as a data URL.
 * Only WebP / JPEG / PNG, the file's own first bytes must match its type, and it must be small
 * (the admin shrinks it before upload; this is the server-side limit).
 */

const BODIES = ['slim', 'average', 'curvy'];
const MAX_BYTES = 400 * 1024;
const MAX_PRODUCTS = 50;
const PRODUCT_ID_RE = /^\d{1,20}$/;

const DATA_URL_RE = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/;

function magicMatches(mime, b) {
  if (mime === 'image/webp') return b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
  if (mime === 'image/jpeg') return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (mime === 'image/png') return b.length > 8 && b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG';
  return false;
}

// → { mime, data } or { error } (a message for the seller).
function parseImage(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > Math.ceil(MAX_BYTES * 1.4) + 40) {
    return { error: 'The picture is too big. Use one under 400 KB.' };
  }
  const m = DATA_URL_RE.exec(dataUrl);
  if (!m) return { error: 'Use a JPG, PNG or WebP picture.' };
  const data = Buffer.from(m[2], 'base64');
  if (!data.length || data.length > MAX_BYTES) return { error: 'The picture is too big. Use one under 400 KB.' };
  if (!magicMatches(m[1], data)) return { error: 'This file is not a real picture. Try another one.' };
  return { mime: m[1], data };
}

function cleanTitle(t) {
  return typeof t === 'string' ? t.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 200) : '';
}

module.exports = { BODIES, MAX_BYTES, MAX_PRODUCTS, PRODUCT_ID_RE, parseImage, cleanTitle };
