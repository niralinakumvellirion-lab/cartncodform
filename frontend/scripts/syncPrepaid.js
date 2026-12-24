// Copies the prepaid button's drawing code (backend/utils/prepaidButton.js) to frontend/lib, so the seller's live
// preview is drawn by the same code as the COD form on the store.
// Run after changing it: npm run sync:prepaid   (backend/__tests__/prepaidButton.test.js checks the copy)
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../..');
const code = fs.readFileSync(path.join(root, 'backend/utils/prepaidButton.js'), 'utf8').replace(/\r\n/g, '\n');
fs.writeFileSync(path.join(root, 'frontend/lib/prepaidButton.js'), code, 'utf8');
console.log('Synced prepaidButton.js (' + code.length + ' bytes) to frontend/lib');
