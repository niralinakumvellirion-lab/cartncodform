/** Phase 180 — the walkthrough on top of the real pages (app/admin/guide/Tour.jsx). */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, act } from '@testing-library/react';

let mockPath = '/admin/dashboard';
const push = jest.fn((to) => { mockPath = to.split('?')[0]; window.history.pushState({}, '', to); });
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => mockPath }));

import Tour, { placeTour, startTour } from '../app/admin/guide/Tour';
import { tourStops } from '../app/admin/guide/guideData';
import { NEW_GUIDE } from './guideFixture';

const Page = () => <><Tour /><div data-tour="results" /><div data-tour="cod" /><div data-tour="features" /><div data-tour="setup" /></>;
const tick = async (ms = 200) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
let height;

beforeEach(() => {
  jest.useFakeTimers();
  push.mockClear();
  mockPath = '/admin/dashboard';
  window.history.pushState({}, '', '/admin/dashboard?shop=demo.myshopify.com&host=abc');
  window.scrollTo = jest.fn();
  height = jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
});
afterEach(() => { height.mockRestore(); jest.useRealTimers(); });
const start = async (guide) => { render(<Page />); act(() => startTour(guide)); await tick(); };

test('nothing until it is started; then page by page, with the store kept in the address, and back Home', async () => {
  render(<Page />);
  expect(screen.queryByRole('dialog')).toBeNull();
  act(() => startTour(NEW_GUIDE({ goals: ['cod'] })));
  await tick();
  expect(screen.getByRole('dialog', { name: 'What you earn shows here.' })).toBeInTheDocument();
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await tick();
  expect(push).toHaveBeenLastCalledWith('/admin/cod?shop=demo.myshopify.com&host=abc');
  expect(screen.getByRole('dialog', { name: 'Every COD order, also in Shopify.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  await tick();
  expect(screen.getByRole('dialog', { name: 'What you earn shows here.' })).toBeInTheDocument();
  for (let i = 0; i < 3; i += 1) { fireEvent.click(screen.getByRole('button', { name: 'Next' })); await tick(); }
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await tick();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(window.location.pathname).toBe('/admin/dashboard');
});

test('Escape and the cross end it; Tab stays in the card', async () => {
  await start(NEW_GUIDE());
  const next = screen.getByRole('button', { name: 'Next' });
  expect(next).toHaveFocus();
  fireEvent.keyDown(document, { key: 'Tab' });
  expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
  fireEvent.keyDown(document, { key: 'Escape' });
  await tick();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('a page whose part never comes still has the card, so nobody is stuck', async () => {
  height.mockReturnValue(0);
  await start(NEW_GUIDE());
  await tick(9000);
  expect(screen.getByRole('button', { name: 'Next' })).toBeInTheDocument();
});

test('on a desktop the card stays above Shopify’s Sidekick bar', async () => {
  const box = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 100, right: 900, top: 400, bottom: 640 });
  const wide = jest.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1280);
  try {
    await start(NEW_GUIDE());
    const top = parseFloat(screen.getByRole('dialog').style.top);
    expect(top + 100).toBeLessThanOrEqual(window.innerHeight - 72);
  } finally { box.mockRestore(); wide.mockRestore(); }
});

test('the light and the card always stay on the screen', () => {
  const tip = { width: 380, height: 160 };
  const win = { width: 1280, height: 760 };
  const boxes = [
    { left: 100, right: 700, top: 28, bottom: 420 }, { left: 100, right: 1200, top: 28, bottom: 3000 },
    { left: 760, right: 1200, top: 300, bottom: 700 }, { left: 0, right: 1280, top: 650, bottom: 1400 },
  ];
  for (const b of boxes) {
    for (const w of [win, { width: 360, height: 640 }]) {
      const { hole, tip: at } = placeTour(b, tip, w);
      expect(at.top).toBeGreaterThanOrEqual(0);
      expect(at.top + tip.height).toBeLessThanOrEqual(w.height);
      expect(at.top + tip.height <= hole.top || at.top >= hole.top + hole.height || hole.top + hole.height > w.height - tip.height).toBe(true);
    }
  }
});

test('every stop has its mark on a real page', () => {
  const all = [];
  (function walk(dir) { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.jsx$/.test(p) && !/guide[\\/]Tour/.test(p)) all.push(fs.readFileSync(p, 'utf8')); } }(path.join(__dirname, '..', 'app', 'admin')));
  const code = all.join('\n');
  for (const s of tourStops(NEW_GUIDE({ goals: ['cod', 'back', 'more', 'trust'] }))) {
    expect(code.includes(`data-tour="${s.mark}"`) || code.includes(`? '${s.mark}' : undefined}`)).toBe(true);
  }
  expect(fs.readFileSync(path.join(__dirname, '..', 'app', 'admin', 'layout.js'), 'utf8')).toContain('<Tour />');
});
