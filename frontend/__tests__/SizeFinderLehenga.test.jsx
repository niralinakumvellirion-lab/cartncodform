/**
 * Phase 41 — the seller's Lehenga / Chaniya choli chart under "Your charts" (phase 48): Free Size in one click, the
 * drawstring waist range, hips and flare optional, inches or cm, and it saves with the rest.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import SizeFinderScreen, { LEHENGA_FREE_SIZE } from '../app/admin/screens/SizeFinder';

const SHOP = 'test.myshopify.com';
const SHOES = {
  value: 'Foot length', unit: 'cm', min: 18, max: 33, step: 0.1, start: 25,
  title: 'Measure your foot', text: 'Stand on paper.', howTo: ['One', 'Two', 'Three'],
  caption: 'Measure your foot · takes 30 seconds', fit: { right: 'True to size', roomy: 'A little extra room' },
};
const BASE = {
  storeType: 'clothing', enabled: true, productTag: '', buttonText: 'Find my ideal size', accentColor: '#111827', unit: 'cm',
  charts: { women: [{ size: 'M', chest: 91, waist: 76, length: 106 }], men: [] },
  measureCharts: { shoes: [{ size: '7', value: 25.4 }], rings: [], bangles: [] },
  lehengaChart: [],
};
function load(settings = {}) {
  apiGet.mockResolvedValue({
    settings: JSON.parse(JSON.stringify({ ...BASE, ...settings })), storeTypes: [], measureTypes: { shoes: SHOES, rings: SHOES, bangles: SHOES },
    productWords: { shoes: ['shoe'], rings: ['ring'], bangles: ['bangle'], lehenga: ['lehenga', 'lehengas', 'lehnga', 'lengha', 'chaniya', 'ghagra'] },
    kindNames: { shoes: 'Shoes', rings: 'Rings', bangles: 'Bangles', lehenga: 'Lehenga / Chaniya choli' },
  });
}
beforeEach(() => {
  jest.clearAllMocks();
  apiSend.mockImplementation((url, method, body) =>
    Promise.resolve(url.endsWith('/preview') ? { size: 'M', outOfRange: false, reasons: [] } : { settings: body.settings }));
});
async function savedSettings() {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend.mock.calls.some(([, m]) => m === 'PUT')).toBe(true));
  return apiSend.mock.calls.find(([, m]) => m === 'PUT')[2].settings;
}

describe('Lehenga / Chaniya choli chart', () => {
  it('empty → "Uses Clothing chart"; one click adds a Free Size row that saves', async () => {
    load();
    render(<SizeFinderScreen shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Size charts' }));
    const box = screen.getByRole('group', { name: 'Size charts' });
    const head = within(box).getByRole('button', { name: 'Lehenga / Chaniya choli chart' });
    expect(head).toHaveTextContent('Uses the clothing chart');
    expect(head).toHaveTextContent('Blouse bust, waist range and chaniya length');
    fireEvent.click(head);
    fireEvent.click(within(box).getByRole('button', { name: '+ Add Free Size (semi-stitched)' }));
    expect(within(box).getByLabelText('Lehenga row 1 size')).toHaveValue('Free Size');
    expect(within(box).getByText(/Shoppers will see:/).closest('p')).toHaveTextContent('Shoppers will see: Free Size fits bust up to 102 cm · waist 71 cm–107 cm · 107 cm long · 4 m flare');
    expect(head).toHaveTextContent('1 size');
    const s = await savedSettings();
    expect(s.lehengaChart).toEqual([LEHENGA_FREE_SIZE]);
  });

  it('sizes in inches are saved in cm; hips and flare can stay empty; semi-stitched ticks; the line shows inches', async () => {
    load({ unit: 'in' });
    render(<SizeFinderScreen shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Size charts' }));
    const box = screen.getByRole('group', { name: 'Size charts' });
    fireEvent.click(within(box).getByRole('button', { name: 'Lehenga / Chaniya choli chart' }));
    fireEvent.click(within(box).getByRole('button', { name: '+ Add a size' }));
    const set = (label, v) => fireEvent.change(within(box).getByLabelText(`Lehenga row 1 ${label}`), { target: { value: v } });
    set('size', 'M');
    set('blouse bust', '36');
    set('waist from', '28');
    set('waist to', '32');
    set('chaniya length', '42');
    fireEvent.click(within(box).getByLabelText('Lehenga row 1 semi-stitched blouse'));
    expect(within(box).getByLabelText('Lehenga row 1 hips')).toHaveAttribute('placeholder', '—');
    expect(within(box).getByText(/Shoppers will see:/).closest('p')).toHaveTextContent('M fits bust up to 36″ · waist 28″–32″ · 42″ long');
    const s = await savedSettings();
    expect(s.lehengaChart).toEqual([{ size: 'M', bust: 91.4, waistMin: 71.1, waistMax: 81.3, hips: 0, length: 106.7, flare: 0, semiStitched: true }]);
  });

  it('a saved chart shows its sizes and can be emptied again (back to the clothing chart)', async () => {
    load({ lehengaChart: [LEHENGA_FREE_SIZE] });
    render(<SizeFinderScreen shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Size charts' }));
    const box = screen.getByRole('group', { name: 'Size charts' });
    const head = within(box).getByRole('button', { name: 'Lehenga / Chaniya choli chart' });
    expect(head).toHaveTextContent('1 size');
    fireEvent.click(head);
    expect(within(box).getByLabelText('Lehenga row 1 chaniya length')).toHaveValue(106.7);
    fireEvent.click(within(box).getByRole('button', { name: 'Remove lehenga row 1' }));
    expect(head).toHaveTextContent('Uses the clothing chart');
    const s = await savedSettings();
    expect(s.lehengaChart).toEqual([]);
  });
});
