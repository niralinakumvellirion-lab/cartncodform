'use strict';

/**
 * Downloads a video from an address we do not control: a link the seller pasted, or Instagram's media link
 * (phase 134). Written for a server that must not be tricked into reading its own network:
 *   - https on the normal port only, no user:password in the link
 *   - every address the name resolves to must be public. The check runs in the lookup of the connection
 *     itself, so the name cannot point somewhere else a moment later. Redirects go through it again.
 *   - the size limit is counted while downloading; only real video files are kept
 * Streams to a file, never into memory. Errors carry `copyReason` and `detail` for the log and never the link:
 * Instagram's media links are signed.
 */

const dns = require('dns');
const fs = require('fs');
const https = require('https');
const net = require('net');
const { pipeline } = require('stream/promises');

const MAX_REDIRECTS = 5;
const IDLE_MS = 15000;

const TEXT = {
  link: 'That link does not open a video file. Check that it is public.',
  tooBig: 'The video is over 100 MB. Use a shorter or smaller video.',
  timeout: 'The video took too long to copy. Try again, or use a smaller video.',
  unreachable: 'We could not download the video. Check the link and try again.',
  upload: 'Shopify did not take the video. Try again.',
  busy: 'Other videos are being copied. Try again in a minute.',
};

/** An error the seller can read (message) and we can log (copyReason, detail). */
function copyError(reason, detail) {
  const err = new Error(TEXT[reason]);
  err.copyReason = reason;
  err.detail = detail === undefined ? '' : String(detail);
  return err;
}

const PRIVATE_V4 = new net.BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) PRIVATE_V4.addSubnet(ip, bits, 'ipv4');

// IPv6: only global addresses (2000::/3), without the ranges that can wrap an IPv4 address or are for examples.
const GLOBAL_V6 = new net.BlockList();
GLOBAL_V6.addSubnet('2000::', 3, 'ipv6');
const SPECIAL_V6 = new net.BlockList();
for (const [ip, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) SPECIAL_V6.addSubnet(ip, bits, 'ipv6');

/** True for an address on the open internet. Anything private, local, reserved or unreadable is false. */
function isPublicAddress(ip) {
  const s = String(ip || '');
  if (net.isIPv4(s)) return !PRIVATE_V4.check(s, 'ipv4');
  if (net.isIPv6(s) && !s.includes('%')) return GLOBAL_V6.check(s, 'ipv6') && !SPECIAL_V6.check(s, 'ipv6');
  return false;
}

/** dns.lookup for the connection: refuses the name when any of its addresses is not public. */
function publicLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, list) => {
    if (err) return callback(err);
    if (!list.length || !list.every((a) => isPublicAddress(a.address))) return callback(copyError('link', 'blocked address'));
    return options.all ? callback(null, list) : callback(null, list[0].address, list[0].family);
  });
}

/** The link as a URL we are willing to open, or an error. */
function checkedUrl(raw, base) {
  let u;
  try { u = new URL(raw, base); } catch { throw copyError('link', 'bad link'); }
  if (u.protocol !== 'https:') throw copyError('link', 'not https');
  if (u.port) throw copyError('link', 'port');
  if (u.username || u.password) throw copyError('link', 'login in link');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  // An address typed as a number is connected to directly, without a lookup.
  if (net.isIP(host) && !isPublicAddress(host)) throw copyError('link', 'blocked address');
  return u;
}

/** Our own errors stay; network errors become plain words with only their code for the log. */
function asCopyError(err, signal) {
  if (err && err.copyReason) return err;
  if (signal && signal.aborted) return copyError('timeout', 'total');
  return copyError('unreachable', (err && err.code) || 'error');
}

function open(url, signal, idleMs) {
  return new Promise((resolve, reject) => {
    let response = null;
    const req = https.request(url, {
      agent: false,
      lookup: publicLookup,
      signal,
      headers: { Accept: 'video/*,*/*;q=0.5', 'Accept-Encoding': 'identity', 'User-Agent': 'Mozilla/5.0 (compatible; reel-copy)' },
    }, (res) => { response = res; resolve(res); });
    req.setTimeout(idleMs, () => (response || req).destroy(copyError('timeout', 'idle')));
    req.on('error', reject);
    req.end();
  });
}

/** 'video/mp4', 'video/quicktime' or 'video/webm' from the file's first bytes, or ''. */
function videoTypeOf(head) {
  if (head.length >= 12) {
    const box = head.toString('latin1', 4, 8);
    if (box === 'ftyp') return head.toString('latin1', 8, 12) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
    if (['moov', 'mdat', 'wide', 'free'].includes(box)) return 'video/quicktime';
    if (head.readUInt32BE(0) === 0x1a45dfa3) return 'video/webm';
  }
  return '';
}

/**
 * Saves the video at `link` to the file `dest`. Returns { size, mimeType }.
 * Google Drive and some file hosts send videos as plain "octet-stream", so that is let through to the check of
 * the file's own first bytes, which every download must pass.
 */
async function downloadVideo(link, dest, { maxBytes, signal, idleMs = IDLE_MS } = {}) {
  let url = checkedUrl(link);
  try {
    let res;
    for (let hop = 0; ; hop += 1) {
      res = await open(url, signal, idleMs);
      if (![301, 302, 303, 307, 308].includes(res.statusCode)) break;
      res.destroy();
      if (hop >= MAX_REDIRECTS) throw copyError('link', 'too many redirects');
      url = checkedUrl(res.headers.location || '', url);
    }
    const type = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    let refused = null;
    if (res.statusCode !== 200) refused = copyError('link', `HTTP ${res.statusCode}`);
    else if (!/^(video\/|(application|binary)\/octet-stream$)/.test(type)) refused = copyError('link', 'not a video');
    else if (Number(res.headers['content-length']) > maxBytes) refused = copyError('tooBig');
    if (refused) { res.destroy(); throw refused; }

    let size = 0;
    let head = Buffer.alloc(0);
    await pipeline(res, async function* count(source) {
      for await (const chunk of source) {
        size += chunk.length;
        if (size > maxBytes) throw copyError('tooBig');
        if (head.length < 12) head = Buffer.concat([head, chunk.subarray(0, 12)]);
        yield chunk;
      }
    }, fs.createWriteStream(dest), { signal });
    const mimeType = videoTypeOf(head);
    if (!mimeType) throw copyError('link', 'not a video');
    return { size, mimeType };
  } catch (err) {
    throw asCopyError(err, signal);
  }
}

module.exports = { downloadVideo, isPublicAddress, publicLookup, checkedUrl, videoTypeOf, copyError, asCopyError };
