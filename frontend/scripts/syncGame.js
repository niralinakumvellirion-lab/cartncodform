// Copies the storefront game (extensions/cartncodform-embed/assets/ccf-game.js) to public/ccf-game.js, so the
// admin Play & win preview can run the real game in preview mode (data-demo="1": no server, no real codes).
// Run after changing the game: npm run sync:game   (a test fails if the two copies differ)
'use strict';
const fs = require('fs');
const path = require('path');

const src = path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-game.js');
const dst = path.resolve(__dirname, '../public/ccf-game.js');
const content = fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n');
fs.writeFileSync(dst, content, 'utf8');
console.log('Synced ccf-game.js to frontend/public (' + content.length + ' bytes)');
