'use client';

import { useState } from 'react';
import PhoneFrame from './PhoneFrame';

// All six Play & win games, playable on the marketing page. Each one runs the real storefront game
// (public/ccf-game.js) in its demo mode: no server calls, no real codes, nothing saved.
// Same setup as the admin preview (app/admin/screens/PlayWinPreview.jsx demoDoc).
const GAMES = [
  { key: 'wheel', name: 'Spin the wheel', line: 'One spin, every spin wins.', kind: 'Luck' },
  { key: 'scratch', name: 'Scratch card', line: 'Scratch the foil to see the prize.', kind: 'Luck' },
  { key: 'gift', name: 'Pick a gift box', line: 'Choose 1 of 3 boxes. Every box has a prize.', kind: 'Luck' },
  { key: 'catch', name: 'Catch the product', line: 'Move the basket, catch the product. 30 seconds.', kind: 'Skill' },
  { key: 'tap', name: 'Tap the product', line: 'Tap it as it pops up, dodge the bombs. 20 seconds.', kind: 'Skill' },
  { key: 'cards', name: 'Find the product', line: 'Follow the product card as the cards shuffle.', kind: 'Skill' },
];

const PRIZES = [
  { minScore: 100, percent: 5 },
  { minScore: 250, percent: 10 },
  { minScore: 400, percent: 15 },
];

const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function gameDoc(game) {
  const cfg = {
    game,
    item: 'kurti',
    title: 'Play & win extra off',
    accentColor: '#F5C518',
    prizes: PRIZES,
    codeDays: 7,
    cardLevels: { easy: 5, normal: 10, hard: 15 },
    cardSmall: 3,
  };
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<link rel="stylesheet" href="https://cdn.shopify.com/static/fonts/inter/v4/styles.css">'
    + '<style>html,body{margin:0;font-family:Inter,system-ui,sans-serif;background:#fff;color:#111}.pg{padding:14px}</style></head><body>'
    + `<div class="pg"><div id="ccf-pw-root" data-shop="preview" data-shop-name="Rangrez Studio" data-demo="1" data-demo-open="1" data-demo-config="${esc(JSON.stringify(cfg))}"></div></div>`
    + '<script src="/ccf-game.js"></script></body></html>';
}

export default function GamesPlayground() {
  const [game, setGame] = useState('wheel');
  const [round, setRound] = useState(0); // bump to restart the same game
  const current = GAMES.find((g) => g.key === game);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-start">
      <div>
        <p className="text-[13px] text-stone-600">Pick a game and play it in the phone</p>
        <ul className="mt-3 flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible" role="tablist" aria-label="Games">
          {GAMES.map((g) => {
            const on = g.key === game;
            return (
              <li key={g.key} className="shrink-0">
                <button
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => { setGame(g.key); setRound((r) => r + 1); }}
                  className={`w-full rounded-xl border px-4 py-3 text-left transition-colors ${
                    on ? 'border-stone-900 bg-white' : 'border-transparent bg-white/55 hover:bg-white/80'
                  }`}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="whitespace-nowrap text-[15px] font-medium text-stone-900">{g.name}</span>
                    <span className="hidden text-[11px] text-stone-500 lg:inline">{g.kind}</span>
                  </span>
                  <span className="mt-0.5 hidden text-[13px] leading-snug text-stone-600 lg:block">{g.line}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[13px] text-stone-600 lg:hidden">{current.line}</p>
      </div>

      <div className="flex flex-col items-center">
        <PhoneFrame width={290}>
          <iframe
            key={`${game}-${round}`}
            title={`${current.name}, playable demo`}
            srcDoc={gameDoc(game)}
            className="h-full w-full border-0 bg-white"
          />
        </PhoneFrame>
        <button
          type="button"
          onClick={() => setRound((r) => r + 1)}
          className="mt-4 text-[13px] text-stone-700 underline decoration-stone-300 underline-offset-4 hover:decoration-stone-700"
        >
          Play again
        </button>
      </div>
    </div>
  );
}
