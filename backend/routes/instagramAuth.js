'use strict';

/**
 * Instagram Login callback (phase 127): GET /api/instagram/callback?code=..&state=..
 * Opened in a pop-up window from the admin. The signed state names the shop (utils/reelSources.verifyState).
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
  const shop = verifyState(req.query.state, instagram.stateSecret());
  if (!shop) return page(res, false, 'This link has expired. Close this window and click Connect Instagram again.');
  if (req.query.error || !req.query.code) {
    return page(res, false, 'Instagram was not connected. Close this window and try again.');
  }
  if (!instagram.config().configured) return page(res, false, 'Instagram is not set up yet.');
  try {
    const data = await instagram.exchangeCode(String(req.query.code).replace(/#_$/, ''));
    await instagram.saveAccount(shop, data);
    return page(res, true, `Connected${data.username ? ` as @${data.username}` : ''}. You can close this window.`);
  } catch (err) {
    console.error('[instagram] connect failed:', err && err.message);
    return page(res, false, 'Could not connect Instagram. Make sure it is a Business or Creator account, then try again.');
  }
});

module.exports = router;
