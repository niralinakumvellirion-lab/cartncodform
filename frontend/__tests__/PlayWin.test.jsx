/**
 * Admin "Play & win" screen + preview (phase 55c).
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import PlayWinScreen, { prizeProblem, prizeSummary, flyProblem, flySummary, truckProblem, truckSummary, popProblem, popSummary } from '../app/admin/screens/PlayWin';
import PlayWinPreview, { stripTitle, topPercent, flyPrizesOf, truckPrizesOf, popPrizesOf, demoDoc } from '../app/admin/screens/PlayWinPreview';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));

const SHOP = 'test.myshopify.com';
const SETTINGS = {
  enabled: true, item: 'saree', title: 'Play & win extra off', buttonText: 'Play', accentColor: '#F5C518',
  prizes: [{ minScore: 150, percent: 5 }, { minScore: 250, percent: 7 }, { minScore: 350, percent: 10 }],
  codeDays: 7, playsPerDay: 3,
};
const STATS = { plays: 12, players: 9, wins: 6, codesGiven: 5, ordersWithCode: 3, paidOnline: 2, usedWithCod: 1, revenue: 2400 };

function payload(over = {}, settings = SETTINGS) {
  return { settings: JSON.parse(JSON.stringify(settings)), stats: STATS, allowed: true, planName: 'Starter', upgradePlanName: 'All-in-one', limits: { maxScore: 600, maxPercent: 30 }, ...over };
}
const REPORT = {
  days: 14,
  byDay: [
    { date: '2026-12-03', plays: 7, players: 5, wins: 4, codesGiven: 3, orders: 2, revenue: 1800 },
    { date: '2026-12-02', plays: 0, players: 0, wins: 0, codesGiven: 0, orders: 0, revenue: 0 },
    { date: '2026-12-01', plays: 5, players: 4, wins: 2, codesGiven: 2, orders: 1, revenue: 600 },
  ],
  byPrize: [
    { percent: 5, codesGiven: 2, used: 1, paidOnline: 1, usedWithCod: 0, revenue: 600 },
    { percent: 10, codesGiven: 3, used: 2, paidOnline: 1, usedWithCod: 1, revenue: 1800 },
  ],
  totals: { plays: 12, players: 9, wins: 6, codesGiven: 5, orders: 3, revenue: 2400 },
};
let reportFor = () => REPORT;

function mockApi(p = payload()) {
  apiGet.mockImplementation((url) => Promise.resolve(JSON.parse(JSON.stringify(
    url.includes('/report') ? reportFor(url) : p,
  ))));
  apiSend.mockImplementation((url, method, body) => Promise.resolve(payload({}, body)));
}

beforeEach(() => {
  jest.clearAllMocks();
  reportFor = () => REPORT;
  mockApi();
});

async function renderScreen() {
  render(<PlayWinScreen shop={SHOP} />);
  await screen.findByRole('heading', { name: 'Play & win' });
}

test('helpers: strip title, top prize, summary, checks', () => {
  expect(stripTitle('Play & win extra off', 10)).toBe('Play & win extra 10% off');
  expect(stripTitle('Win 15% today', 10)).toBe('Win 15% today');
  expect(stripTitle('Play a game', 10)).toBe('Play a game · up to 10% off');
  expect(topPercent(SETTINGS.prizes)).toBe(10);
  expect(prizeSummary(SETTINGS.prizes)).toBe('150 pts → 5% · 250 pts → 7% · 350 pts → 10%');
  expect(prizeProblem(SETTINGS.prizes)).toBe('');
  expect(prizeProblem([])).toMatch(/1 to 3/);
  expect(prizeProblem([{ minScore: 100, percent: 9 }, { minScore: 200, percent: 7 }])).toMatch(/bigger discount/);
  expect(prizeProblem([{ minScore: 100, percent: 31 }])).toMatch(/1 to 30%/);
});

test('on: badge, checklist with theme link, sections, results and preview', async () => {
  await renderScreen();
  expect(screen.getByText('On')).toBeTruthy();
  const checklist = screen.getByRole('region', { name: 'Setup checklist' });
  expect(within(checklist).getByText('Add to product page ↗').getAttribute('href')).toContain('template=product');
  expect(screen.getByRole('button', { name: 'Game look' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Prizes' })).toBeTruthy();
  const results = screen.getByRole('region', { name: 'Results' });
  await within(results).findByRole('table', { name: 'Results by prize' });
  expect(results.textContent).toContain('12');
  expect(results.textContent).toContain('2 paid online · 1 COD');
  expect(screen.getByTestId('pwp-strip').textContent).toContain('Play & win extra 10% off');
});

test('edit look: item and colour update the preview; save sends the settings', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Game look' }));
  fireEvent.click(screen.getByRole('radio', { name: /Shoe/ }));
  expect(screen.getByTestId('pwp-strip').textContent).toContain('👟');
  fireEvent.change(screen.getByLabelText('Colour hex'), { target: { value: '#22AA66' } });
  expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  const [url, method, body] = apiSend.mock.calls[0];
  expect(url).toBe(`/api/play-win/${SHOP}`);
  expect(method).toBe('PUT');
  expect(body).toMatchObject({ item: 'shoe', accentColor: '#22AA66' });
  await screen.findByRole('status');
});

test('prizes: edit, add, remove, bad levels block saving; preview shows the prize card', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Prizes' }));
  expect(screen.getByTestId('pwp-prize').textContent).toContain('Extra 10% off');
  fireEvent.click(screen.getByRole('button', { name: 'Remove level 3' }));
  expect(screen.getByTestId('pwp-prize').textContent).toContain('Extra 7% off');
  fireEvent.click(screen.getByRole('button', { name: '+ Add a level' }));
  expect(screen.getByLabelText('Level 3 score').value).toBe('350');
  fireEvent.change(screen.getByLabelText('Level 3 discount'), { target: { value: '6' } });
  expect(screen.getAllByRole('alert')[0].textContent).toMatch(/bigger discount/);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(apiSend).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Level 3 discount'), { target: { value: '12' } });
  fireEvent.change(screen.getByLabelText('Code works for'), { target: { value: '14' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  expect(apiSend.mock.calls[0][2]).toMatchObject({ codeDays: 14, prizes: [{ minScore: 150, percent: 5 }, { minScore: 250, percent: 7 }, { minScore: 350, percent: 12 }] });
});

test('off: turn-on card; discard brings back the saved settings', async () => {
  mockApi(payload({}, { ...SETTINGS, enabled: false }));
  await renderScreen();
  expect(screen.getByText('Play & win is off')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Turn on Play & win' }));
  expect(screen.getByText('On')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
  expect(screen.getByText('Play & win is off')).toBeTruthy();
});

test('Free plan: locked card with a link to plans, no switch', async () => {
  mockApi(payload({ allowed: false, planName: 'Free' }, { ...SETTINGS, enabled: false }));
  await renderScreen();
  expect(screen.getByText('Play & win is included in the All-in-one plan')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'See plan' }).getAttribute('href')).toBe(`/admin/plans?shop=${encodeURIComponent(SHOP)}`);
  expect(screen.queryByRole('switch')).toBeNull();
});

test('results (55d): by prize, day by day (active days only, newest first), period switch, empty and error', async () => {
  await renderScreen();
  const results = screen.getByRole('region', { name: 'Results' });
  const prize = await within(results).findByRole('table', { name: 'Results by prize' });
  const prizeRows = within(prize).getAllByRole('row').slice(1).map((r) => r.textContent);
  expect(prizeRows[0]).toMatch(/^5% off2150%10/);
  expect(prizeRows[1]).toMatch(/^10% off3267%11/);
  const days = within(results).getByRole('table', { name: 'Results day by day' });
  const dayRows = within(days).getAllByRole('row').slice(1).map((r) => r.firstChild.textContent);
  expect(dayRows).toEqual(['3 Dec', '1 Dec']);
  expect(apiGet).toHaveBeenCalledWith(`/api/play-win/${SHOP}/report?days=14`);

  reportFor = () => ({ ...REPORT, days: 7, byDay: REPORT.byDay.map((d) => ({ ...d, plays: 0, codesGiven: 0, orders: 0 })), byPrize: [], totals: { plays: 0, players: 0, wins: 0, codesGiven: 0, orders: 0, revenue: 0 } });
  fireEvent.click(within(results).getByRole('button', { name: '7 days' }));
  await within(results).findByText('No plays in the last 7 days yet. Once shoppers play, each day shows here.');
  expect(within(results).getByText('No codes given in the last 7 days yet.')).toBeTruthy();
  expect(apiGet).toHaveBeenCalledWith(`/api/play-win/${SHOP}/report?days=7`);

  apiGet.mockImplementation((url) => (url.includes('/report') ? Promise.reject(new Error('x')) : Promise.resolve(payload())));
  fireEvent.click(within(results).getByRole('button', { name: '30 days' }));
  await within(results).findByText('Could not load the results.');
});

test('preview modes and honest copy', () => {
  // Phase 83: the Game tab runs the real game in preview mode (no server, no real codes).
  render(<PlayWinPreview settings={SETTINGS} mode="game" shopName="demo" />);
  const doc = screen.getByTestId('pwp-play').getAttribute('srcdoc');
  expect(doc).toContain('data-demo="1"');
  expect(doc).toContain('data-demo-open="1"');
  expect(doc).toContain('&quot;item&quot;:&quot;saree&quot;');
  expect(doc).toContain('<script src="/ccf-game.js"></script>');
  expect(screen.getByText(/no real codes are made/)).toBeInTheDocument();
  const src = fs.readFileSync(path.join(__dirname, '../app/admin/screens/PlayWin.jsx'), 'utf8');
  expect(src).toMatch(/Shopify also accepts it if a shopper picks Cash on Delivery/);
});

// Phase 110: one shared menu; Play & win is a tab under Store widgets.
test('Play & win is in the admin menu (Store widgets tab)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../app/admin/components/navGroups.js'), 'utf8');
  expect(src).toContain("['/admin/play-win', 'Play & win']");
});

// Phase 83a — game picker; luck games hide the score.
test('Game section: pick Spin the wheel; prizes drop the score; preview shows the wheel; Save sends the game', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a game' }));
  const group = screen.getByRole('radiogroup', { name: 'Games' });
  expect(within(group).getByTestId('pw-game-catch')).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(within(group).getByTestId('pw-game-wheel'));
  expect(within(group).getByTestId('pw-game-wheel')).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByTestId('pwp-play').getAttribute('srcdoc')).toContain('&quot;game&quot;:&quot;wheel&quot;');
  fireEvent.click(screen.getByRole('button', { name: 'Prizes' }));
  expect(screen.queryByLabelText('Level 1 score')).toBeNull();
  expect(screen.getByText(/Every spin wins one of these/)).toBeInTheDocument();
  expect(prizeSummary(SETTINGS.prizes, true)).toBe('5%, 7%, 10% off');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  expect(apiSend.mock.calls[0][2].game).toBe('wheel');
});

test('Scratch card: in the picker; preview shows the card; strip says Scratch to win', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a game' }));
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Games' })).getByTestId('pw-game-scratch'));
  expect(screen.getByTestId('pwp-play').getAttribute('srcdoc')).toContain('&quot;game&quot;:&quot;scratch&quot;');
  render(<PlayWinPreview settings={{ ...SETTINGS, game: 'scratch' }} mode="strip" />);
  expect(screen.getAllByTestId('pwp-strip').pop()).toHaveTextContent('Scratch to win · when you pay online');
});

test('Pick a gift box: in the picker; texts say "box"; preview runs it', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a game' }));
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Games' })).getByTestId('pw-game-gift'));
  expect(screen.getByText(/every box wins/)).toBeInTheDocument();
  expect(screen.getByTestId('pwp-play').getAttribute('srcdoc')).toContain('&quot;game&quot;:&quot;gift&quot;');
});

test('Find the product: seller sets Easy / Normal / Hard and the small card; checks; Save sends them', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a game' }));
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Games' })).getByTestId('pw-game-cards'));
  fireEvent.click(screen.getByRole('button', { name: 'Prizes' }));
  expect(screen.getByLabelText('Easy discount')).toHaveValue(5);
  expect(screen.getByLabelText('Hard discount')).toHaveValue(15);
  expect(screen.getByLabelText('Small card discount')).toHaveValue(3);
  expect(screen.queryByLabelText('Level 1 discount')).toBeNull();
  fireEvent.change(screen.getByLabelText('Normal discount'), { target: { value: '20' } });
  expect(screen.getByRole('alert')).toHaveTextContent('Easy < Normal < Hard');
  fireEvent.change(screen.getByLabelText('Normal discount'), { target: { value: '12' } });
  fireEvent.change(screen.getByLabelText('Hard discount'), { target: { value: '18' } });
  fireEvent.click(screen.getByRole('button', { name: 'Game' })); // the preview's Game tab
  expect(screen.getByTestId('pwp-play').getAttribute('srcdoc')).toContain('&quot;cardLevels&quot;:{&quot;easy&quot;:5,&quot;normal&quot;:12,&quot;hard&quot;:18}');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  expect(apiSend.mock.calls[0][2]).toMatchObject({ game: 'cards', cardLevels: { easy: 5, normal: 12, hard: 18 }, cardSmall: 3 });
});

test('Tap the product: in the picker; 20-second texts; preview runs it', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a game' }));
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Games' })).getByTestId('pw-game-tap'));
  expect(screen.getByText(/A 20-second game on your product page/)).toBeInTheDocument();
  expect(screen.getByTestId('pwp-play').getAttribute('srcdoc')).toContain('&quot;game&quot;:&quot;tap&quot;');
  fireEvent.click(screen.getByRole('button', { name: 'Prizes' }));
  expect(screen.getByText(/10 per product tapped, 30 per star, and lose 20 per bomb in 20 seconds/)).toBeInTheDocument();
});

test('wheelSlices: smallest prize on more slices', () => {
  const { wheelSlices } = require('../app/admin/screens/PlayWinPreview');
  expect(wheelSlices(SETTINGS.prizes)).toEqual([5, 7, 5, 10, 5, 7]);
  expect(wheelSlices([{ minScore: 1, percent: 8 }, { minScore: 2, percent: 4 }])).toEqual([4, 8, 4, 4, 8, 4]);
  expect(wheelSlices([{ minScore: 1, percent: 6 }])).toEqual([6, 6, 6, 6, 6, 6]);
});

test('the admin copy of the game is the storefront game (run npm run sync:game after changing it)', () => {
  const norm = (p) => fs.readFileSync(p, 'utf8').split('\r\n').join('\n');
  expect(norm(path.join(__dirname, '../public/ccf-game.js')))
    .toBe(norm(path.join(__dirname, '../../extensions/cartncodform-embed/assets/ccf-game.js')));
});

// Phase 83g — ready-made colour boxes in Game look.
test('Game look: colour boxes set the colour in one click; the chosen one is marked', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Game look' }));
  const group = screen.getByRole('radiogroup', { name: 'Ready-made colours' });
  const boxes = within(group).getAllByRole('radio');
  expect(boxes).toHaveLength(8);
  expect(within(group).getByRole('radio', { name: 'Yellow' })).toHaveAttribute('aria-checked', 'true'); // #F5C518 in SETTINGS
  fireEvent.click(within(group).getByRole('radio', { name: 'Purple' }));
  expect(screen.getByLabelText('Colour hex')).toHaveValue('#8B5CF6');
  expect(within(group).getByRole('radio', { name: 'Purple' })).toHaveAttribute('aria-checked', 'true');
  expect(within(group).getByRole('radio', { name: 'Yellow' })).toHaveAttribute('aria-checked', 'false');
});

// ── Phase 99: Fly the bag ────────────────────────────────────────────────────────────────────────────────────
test('flyProblem / flySummary: same checks as the server', () => {
  const L = [{ gaps: 5, percent: 5 }, { gaps: 10, percent: 10 }];
  expect(flyProblem(L)).toBe('');
  expect(flySummary([{ gaps: 10, percent: 10 }, { gaps: 5, percent: 5 }])).toBe('5 gaps → 5% · 10 gaps → 10%');
  expect(flyProblem([])).toMatch(/1 to 4/);
  expect(flyProblem([1, 2, 3, 4, 5].map((n) => ({ gaps: n, percent: n })))).toMatch(/1 to 4/);
  expect(flyProblem([{ gaps: 0, percent: 5 }])).toMatch(/Gaps must be 1 to 50/);
  expect(flyProblem([{ gaps: 5, percent: 40 }])).toMatch(/1 to 30%/);
  expect(flyProblem([{ gaps: 5, percent: 5 }, { gaps: 5, percent: 8 }])).toMatch(/different number/);
  expect(flyProblem([{ gaps: 5, percent: 9 }, { gaps: 10, percent: 8 }])).toMatch(/bigger discount/);
  expect(flyPrizesOf({})).toHaveLength(4);
  expect(demoDoc({ game: 'fly', prizes: [] })).toContain('&quot;flyPrizes&quot;:[{&quot;gaps&quot;:5,&quot;percent&quot;:5}');
});

test('Fly the bag: in the picker; seller sets gaps → discount (up to 4); checks; Save sends them', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a game' }));
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Games' })).getByTestId('pw-game-fly'));
  expect(screen.getByText(/A tap-to-fly game on your product page/)).toBeInTheDocument();
  expect(screen.getByTestId('pwp-play').getAttribute('srcdoc')).toContain('&quot;game&quot;:&quot;fly&quot;');
  fireEvent.click(screen.getByRole('button', { name: 'Prizes' }));
  expect(screen.getByLabelText('Level 4 gaps')).toHaveValue(20);
  expect(screen.getByLabelText('Level 4 discount')).toHaveValue(20);
  expect(screen.queryByText('+ Add a level')).toBeNull(); // 4 is the most
  fireEvent.change(screen.getByLabelText('Level 2 discount'), { target: { value: '3' } });
  expect(screen.getByRole('alert')).toHaveTextContent('More gaps must give a bigger discount.');
  fireEvent.change(screen.getByLabelText('Level 2 discount'), { target: { value: '8' } });
  fireEvent.click(screen.getByRole('button', { name: 'Remove level 4' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  expect(apiSend.mock.calls[0][2]).toMatchObject({ game: 'fly', flyPrizes: [{ gaps: 5, percent: 5 }, { gaps: 10, percent: 8 }, { gaps: 15, percent: 15 }] });
});

test('Fly the bag preview: strip text, top prize; the prize card says the code is already in the cart', () => {
  const s = { ...SETTINGS, game: 'fly', flyPrizes: [{ gaps: 5, percent: 5 }, { gaps: 20, percent: 25 }] };
  const { unmount } = render(<PlayWinPreview settings={s} shopName="Demo" mode="strip" />);
  expect(screen.getByText('Fly the bag · when you pay online')).toBeInTheDocument();
  unmount();
  render(<PlayWinPreview settings={s} shopName="Demo" mode="prize" />);
  expect(screen.getByText(/Extra 25% off/)).toBeInTheDocument();
  expect(screen.getByText(/Added to your cart/)).toBeInTheDocument();
  expect(screen.getByText('Go to cart')).toBeInTheDocument();
});

test('Deliver the order: truckProblem / truckSummary match the server', () => {
  expect(truckProblem({ first: 5, half: 10, warehouse: 15 })).toBe('');
  expect(truckProblem({ first: 10, half: 10, warehouse: 15 })).toMatch(/First stop < Half way < Warehouse/);
  expect(truckProblem({ first: 5, half: 10, warehouse: 40 })).toMatch(/1 to 30%/);
  expect(truckSummary({ first: 5, half: 10, warehouse: 15 })).toBe('First stop 5% · Half way 10% · Warehouse 15%');
  expect(truckPrizesOf({})).toEqual({ first: 5, half: 10, warehouse: 15 });
  expect(demoDoc({ game: 'truck', prizes: [] })).toContain('&quot;truckPrizes&quot;:{&quot;first&quot;:5,&quot;half&quot;:10,&quot;warehouse&quot;:15}');
});

test('Deliver the order: in the picker; seller sets the 3 stop discounts; checks; Save sends them', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a game' }));
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Games' })).getByTestId('pw-game-truck'));
  expect(screen.getByText(/A driving game on your product page/)).toBeInTheDocument();
  expect(screen.getByTestId('pwp-play').getAttribute('srcdoc')).toContain('&quot;game&quot;:&quot;truck&quot;');
  fireEvent.click(screen.getByRole('button', { name: 'Prizes' }));
  expect(screen.getByLabelText('Warehouse discount')).toHaveValue(15);
  fireEvent.change(screen.getByLabelText('Half way discount'), { target: { value: '4' } });
  expect(screen.getByRole('alert')).toHaveTextContent('First stop < Half way < Warehouse');
  fireEvent.change(screen.getByLabelText('Half way discount'), { target: { value: '12' } });
  fireEvent.change(screen.getByLabelText('Warehouse discount'), { target: { value: '20' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  expect(apiSend.mock.calls[0][2]).toMatchObject({ game: 'truck', truckPrizes: { first: 5, half: 12, warehouse: 20 } });
});

test('Deliver the order preview: strip text and the warehouse discount', () => {
  const s = { ...SETTINGS, game: 'truck', truckPrizes: { first: 3, half: 8, warehouse: 18 } };
  const { unmount } = render(<PlayWinPreview settings={s} shopName="Demo" mode="strip" />);
  expect(screen.getByText('Deliver your order · when you pay online')).toBeInTheDocument();
  expect(screen.getByText(/extra 18% off/i)).toBeInTheDocument();
  unmount();
  render(<PlayWinPreview settings={s} shopName="Demo" mode="prize" />);
  expect(screen.getByText(/Extra 18% off/)).toBeInTheDocument();
  expect(screen.getByText('DELIVERED')).toBeInTheDocument();
});

test('Pop & pick: popProblem / popSummary match the server', () => {
  expect(popProblem({ two: 5, four: 10, six: 15 })).toBe('');
  expect(popProblem({ two: 10, four: 10, six: 15 })).toMatch(/2 < 4 < 6/);
  expect(popProblem({ two: 5, four: 10, six: 40 })).toMatch(/1 to 30%/);
  expect(popSummary({ two: 5, four: 10, six: 15 })).toBe('2 products 5% · 4 products 10% · all 6 15%');
  expect(popPrizesOf({})).toEqual({ two: 5, four: 10, six: 15 });
  expect(demoDoc({ game: 'pop', prizes: [] })).toContain('&quot;popPrizes&quot;:{&quot;two&quot;:5,&quot;four&quot;:10,&quot;six&quot;:15}');
});

test('Pop & pick: in the picker; seller sets the 3 discounts; checks; Save sends them', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a game' }));
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Games' })).getByTestId('pw-game-pop'));
  expect(screen.getByText(/A bubble game on your product page/)).toBeInTheDocument();
  expect(screen.getByTestId('pwp-play').getAttribute('srcdoc')).toContain('&quot;game&quot;:&quot;pop&quot;');
  fireEvent.click(screen.getByRole('button', { name: 'Prizes' }));
  expect(screen.getByLabelText('All 6 products discount')).toHaveValue(15);
  fireEvent.change(screen.getByLabelText('4 products discount'), { target: { value: '3' } });
  expect(screen.getByRole('alert')).toHaveTextContent('2 < 4 < 6');
  fireEvent.change(screen.getByLabelText('4 products discount'), { target: { value: '12' } });
  fireEvent.change(screen.getByLabelText('All 6 products discount'), { target: { value: '20' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  expect(apiSend.mock.calls[0][2]).toMatchObject({ game: 'pop', popPrizes: { two: 5, four: 12, six: 20 } });
});

test('Pop & pick preview: strip text and the top discount', () => {
  const s = { ...SETTINGS, game: 'pop', popPrizes: { two: 3, four: 8, six: 18 } };
  const { unmount } = render(<PlayWinPreview settings={s} shopName="Demo" mode="strip" />);
  expect(screen.getByText('Pop & pick · when you pay online')).toBeInTheDocument();
  expect(screen.getByText(/extra 18% off/i)).toBeInTheDocument();
  unmount();
  render(<PlayWinPreview settings={s} shopName="Demo" mode="prize" />);
  expect(screen.getByText(/Extra 18% off/)).toBeInTheDocument();
  expect(screen.getByText('PRODUCTS')).toBeInTheDocument();
});

test('Lantern pop: a luck game in the picker; uses the luck prizes; preview text', async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole('button', { name: 'Choose a game' }));
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Games' })).getByTestId('pw-game-lantern'));
  expect(screen.getByTestId('pwp-play').getAttribute('srcdoc')).toContain('&quot;game&quot;:&quot;lantern&quot;');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalled());
  expect(apiSend.mock.calls[0][2]).toMatchObject({ game: 'lantern' });
});

test('Lantern pop preview: strip says "Pop a lantern to win"', () => {
  render(<PlayWinPreview settings={{ ...SETTINGS, game: 'lantern' }} shopName="Demo" mode="strip" />);
  expect(screen.getByText('Pop a lantern to win · when you pay online')).toBeInTheDocument();
});

// Phase 168: the step stayed open for ever, although shoppers were already playing.
test('the theme step gets its tick once the game was seen on the store', async () => {
  mockApi(payload({ seenAt: new Date().toISOString() }));
  await renderScreen();
  const checklist = screen.getByRole('region', { name: 'Setup checklist' });
  expect(within(checklist).getByText(/On your store · seen today/)).toBeTruthy();
  expect(within(checklist).queryByText('Add to product page ↗')).toBeNull();
});
