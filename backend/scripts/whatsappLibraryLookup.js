/**
 * Phase W8: list Meta Template Library entries with one connected shop's WhatsApp token, to pick the entry for
 * utils/whatsappTemplates LIBRARY (the library can only be read with a live token).
 *
 *   node scripts/whatsappLibraryLookup.js <shop.myshopify.com> [USECASE] [LANGUAGE]
 *   e.g. node scripts/whatsappLibraryLookup.js demo.myshopify.com ORDER_CONFIRMATION en_US
 *
 * Needs MONGODB_URI and APP_CREDENTIALS_KEY (as on Render). Read-only: one Graph GET. Prints template names,
 * fixed text, example values and buttons; never the token.
 */
require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const WhatsAppAccount = require('../models/WhatsAppAccount');
const { decryptSecret } = require('../utils/appCredentials');
const { listLibraryTemplates } = require('../utils/whatsappCloud');

async function main() {
  const [shopArg, usecase = 'ORDER_CONFIRMATION', language = 'en_US'] = process.argv.slice(2);
  const shop = String(shopArg || '').trim().toLowerCase();
  if (!/^[a-z0-9-]+\.myshopify\.com$/.test(shop)) {
    console.error('Usage: node scripts/whatsappLibraryLookup.js <shop.myshopify.com> [USECASE] [LANGUAGE]');
    process.exit(1);
  }
  await connectDB();
  const account = await WhatsAppAccount.findOne({ shopDomain: shop, status: 'connected' }).select('accessTokenEnc').lean();
  const token = account && account.accessTokenEnc ? decryptSecret(account.accessTokenEnc) : null;
  if (!token) throw new Error(`${shop} has no connected WhatsApp account`);
  const rows = await listLibraryTemplates({ accessToken: token, usecase, language, industry: 'E_COMMERCE' });
  if (!rows.length) console.log(`No library templates for ${usecase} in ${language}.`);
  for (const r of rows) {
    console.log(`\n${r.name}  (${r.category}, ${r.language}, ${r.usecase})`);
    if (r.header) console.log(`  header:  ${r.header}`);
    console.log(`  body:    ${r.body}`);
    r.bodyParams.forEach((p, i) => console.log(`  {{${i + 1}}}   e.g. ${p}`));
    r.buttons.forEach((b) => console.log(`  button:  ${b.type} "${b.text}"${b.url ? ` ${b.url}` : ''}`));
  }
}

main()
  .catch((err) => {
    console.error(`Lookup failed: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
