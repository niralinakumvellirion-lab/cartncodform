'use strict';

/**
 * Connect Instagram callback (phase 127; Meta's Unified Login since phase 132):
 * GET /api/instagram/callback?code=..&state=..  or  ?error=access_denied when the seller cancels.
 * Opened in a pop-up window from the admin. The shop comes only from the signed state
 * (utils/reelSources.verifyState): no valid state, nothing is saved.
 * Shows a small page that tells the admin window and closes itself.
 */

const express = require('express');
const instagram = require('../services/instagram');
const { verifyState } = require('../utils/reelSources');

const router = express.Router();

function page(res, ok, text) {
  const msg = JSON.stringify({ type: 'ccf:instagram', ok });
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'");
  const safe = String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  res.status(ok ? 200 : 400).send(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Instagram</title>
<style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;color:#111}p{max-width:360px;text-align:center;font-size:16px}</style></head>
<body><p>${safe}</p><script>try{window.opener&&window.opener.postMessage(${msg},'*')}catch(e){}setTimeout(function(){window.close()},${ok ? 1200 : 4000});</script></body></html>`);
}

router.get('/callback', async (req, res) => {
  // Cancelled: Meta may leave the state out, so this comes first.
  if (req.query.error) return page(res, false, 'Instagram was not connected. Close this window and try again.');
  const shop = verifyState(req.query.state, instagram.stateSecret());
  if (!shop) return page(res, false, 'This link has expired. Close this window and click Connect Instagram again.');
  if (typeof req.query.code !== 'string' || !req.query.code) {
    return page(res, false, 'Instagram was not connected. Close this window and try again.');
  }
  if (!instagram.config().configured) return page(res, false, 'Instagram is not set up yet.');
  try {
    const data = await instagram.exchangeCode(req.query.code);
    await instagram.saveAccount(shop, data);
    const names = data.accounts.map((a) => a.username && `@${a.username}`).filter(Boolean).join(', ');
    return page(res, true, `Connected${names ? ` as ${names}` : ''}. You can close this window.`);
  } catch (err) {
    if (err && err.noAccount) {
      return page(res, false, 'No Instagram account was shared. Click Connect Instagram again and choose your account.');
    }
    console.error('[instagram] connect failed:', err && err.message);
    return page(res, false, 'Could not connect Instagram. Make sure it is a Business or Creator account, then try again.');
  }
});

module.exports = router;
