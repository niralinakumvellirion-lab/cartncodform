// Copies the storefront "Find my size" (extensions/cartncodform-embed/assets/ccf-size.js) and the size maths
// (backend/utils/sizeFinder.js, wrapped for the browser as window.__ccfSizeMath) to frontend/public, so the
// landing page can run the real size finder in a phone with no server (components/landing/SizePlayground.jsx).
// Run after changing either file: npm run sync:size   (backend/__tests__/landingSizeCopy.test.js checks the copies)
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

const script = read('extensions/cartncodform-embed/assets/ccf-size.js');
fs.writeFileSync(path.join(root, 'frontend/public/ccf-size.js'), script, 'utf8');

const maths = read('backend/utils/sizeFinder.js');
const wrapped = '/* Synced from backend/utils/sizeFinder.js by frontend/scripts/syncSize.js. Do not edit here. */\n'
  + '(function () {\nvar module = { exports: {} }; var exports = module.exports;\n'
  + maths
  + '\nwindow.__ccfSizeMath = module.exports;\n})();\n';
fs.writeFileSync(path.join(root, 'frontend/public/ccf-size-math.js'), wrapped, 'utf8');

console.log('Synced ccf-size.js (' + script.length + ' bytes) and ccf-size-math.js (' + wrapped.length + ' bytes) to frontend/public');
