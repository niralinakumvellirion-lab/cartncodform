/**
 * Pincode checker settings (phase 130): the delivery areas list, days off, dispatch time, live preview, Save.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import PincodeChecker, { areaName, areaSummary, forServer, hourLabel, readPincodes } from '../app/admin/screens/PincodeChecker';

const SHOP = 'demo.myshopify.com';
const SETTINGS = {
  enabled: true,
  everywhere: { days: 5, cod: true, deliver: true },
  areas: [
    { places: ['Gujarat'], days: 2, cod: true, deliver: true },
    { places: ['744101', '744102'], days: 5, cod: true, deliver: false },
  ],
  daysOff: [0],
  cutoffHour: 14,
};
const LIMITS = { maxDays: 30, maxAreas: 50, cutoffMin: 8, cutoffMax: 22 };
const STATES = ['Assam', 'Goa', 'Gujarat', 'Madhya Pradesh', 'Maharashtra'];

function setWidth(wide) {
  window.matchMedia = (q) => ({ matches: wide, media: q, addEventListener: () => {}, removeEventListener: () => {} });
}
async function open({ settings = SETTINGS, wide = true } = {}) {
  setWidth(wide);
  apiGet.mockResolvedValue({ settings: JSON.parse(JSON.stringify(settings)), states: STATES, limits: LIMITS });
  apiSend.mockImplementation((url, _m, body) => Promise.resolve(url.endsWith('/preview')
    ? { found: true, city: 'Surat', state: 'Gujarat', deliver: true, dateText: 'Thu, 24 Dec', cod: true }
    : { settings: body.settings }));
  render(<PincodeChecker shop={SHOP} />);
  await screen.findByRole('heading', { name: 'Pincode checker' });
}
const sent = () => apiSend.mock.calls.filter((c) => c[1] === 'PUT').pop()[2].settings;
const save = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved');
};
// Phase 191: Discard and Save stand under the settings only while something is not saved yet.
const nothingToSave = () => {
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull();
};

beforeEach(() => { jest.clearAllMocks(); });
afterEach(() => { delete window.matchMedia; });

describe('helpers', () => {
  test('names, summaries and hours', () => {
    expect(areaName(null)).toBe('All India');
    expect(areaName({ places: ['Goa', '110001'] })).toBe('Goa, 110001');
    expect(areaSummary({ days: 1, cod: true, deliver: true })).toBe('1 day');
    expect(areaSummary({ days: 8, cod: false, deliver: true })).toBe('8 days · No COD');
    expect(areaSummary({ days: 8, cod: false, deliver: false })).toBe('Not delivered');
    expect([8, 12, 14].map(hourLabel)).toEqual(['8:00 AM', '12:00 PM', '2:00 PM']);
  });
  test('readPincodes: splits a paste, skips repeats, says what is wrong', () => {
    expect(readPincodes('110001, 110002\n110001;110003', new Set(['110003']), new Set())).toEqual({ add: ['110001', '110002'], error: '' });
    expect(readPincodes('123 110001', new Set(), new Set())).toEqual({ add: ['110001'], error: 'Not a pincode: 123' });
    expect(readPincodes('744101', new Set(), new Set(['744101']))).toEqual({ add: [], error: 'Already in another area: 744101' });
  });
  test('an area with nothing typed yet is not sent', () => {
    expect(forServer({ areas: [{ places: [] }, { places: ['Goa'] }] }).areas).toEqual([{ places: ['Goa'] }]);
  });
});

describe('desktop', () => {
  test('one row per area; nothing to save until something changes', async () => {
    await open();
    expect(screen.getAllByRole('row').slice(1).map((r) => r.cells[0].textContent)).toEqual(['All India', 'Gujarat', '744101, 744102']);
    expect(screen.getByLabelText('Days to deliver, Gujarat')).toHaveValue('2');
    expect(screen.getByLabelText('Days to deliver, 744101, 744102')).toBeDisabled();
    nothingToSave();
    expect(screen.getByRole('link', { name: 'Add to product page' }).href).toContain(`https://${SHOP}/admin/themes/current/editor?template=product`);
  });

  test('changes days, COD, deliver, days off and the dispatch time, then saves', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Days to deliver, Gujarat'), { target: { value: '3' } });
    fireEvent.click(screen.getByLabelText('Cash on Delivery, Gujarat'));
    fireEvent.click(screen.getByLabelText('Deliver, 744101, 744102'));
    fireEvent.click(screen.getByLabelText('Sat'));
    fireEvent.change(screen.getByLabelText('Same-day dispatch until'), { target: { value: '16' } });
    await save();
    expect(apiSend).toHaveBeenCalledWith(`/api/pincode-checker/${SHOP}/config`, 'PUT', expect.anything());
    expect(sent()).toEqual({
      ...SETTINGS,
      areas: [{ places: ['Gujarat'], days: 3, cod: false, deliver: true }, { places: ['744101', '744102'], days: 5, cod: true, deliver: true }],
      daysOff: [0, 6],
      cutoffHour: 16,
    });
  });

  test('days: an empty or too big number is never kept', async () => {
    await open();
    const box = screen.getByLabelText('Days to deliver, All India');
    fireEvent.change(box, { target: { value: '' } });
    fireEvent.blur(box);
    expect(box).toHaveValue('5');
    fireEvent.change(box, { target: { value: '99' } });
    fireEvent.blur(box);
    expect(box).toHaveValue('5');
    nothingToSave();
  });

  test('adds an area by state name and by pasted pincodes', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Add states or pincodes' }));
    const box = screen.getByLabelText('States or pincodes');
    fireEvent.change(box, { target: { value: 'guj' } });
    expect(screen.queryByRole('listbox')).toBeNull(); // Gujarat already has its own row
    fireEvent.change(box, { target: { value: 'ma' } });
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Madhya Pradesh', 'Maharashtra']);
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'Enter' });
    fireEvent.paste(box, { clipboardData: { getData: () => '110001, 12, 110002' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Not a pincode: 12');
    await save();
    expect(sent().areas[2]).toEqual({ places: ['Maharashtra', '110001', '110002'], days: 5, cod: true, deliver: true });
  });

  test('edits and removes an area; an empty new one is dropped', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: '744101, 744102' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove 744101' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Gujarat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add states or pincodes' }));
    await save();
    expect(sent().areas).toEqual([{ places: ['744102'], days: 5, cod: true, deliver: false }]);
  });

  test('Discard puts the saved settings back', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Gujarat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByRole('button', { name: 'Gujarat' })).toBeInTheDocument();
    nothingToSave();
  });

  test('at least one working day stays', async () => {
    await open({ settings: { ...SETTINGS, daysOff: [0, 1, 2, 3, 4, 5] } });
    fireEvent.click(screen.getByLabelText('Sat'));
    expect(screen.getByLabelText('Sat')).not.toBeChecked();
  });

  test('preview asks the backend with the settings on screen, saved or not', async () => {
    await open();
    const side = screen.getByRole('region', { name: 'Preview' });
    fireEvent.change(screen.getByLabelText('Days to deliver, Gujarat'), { target: { value: '4' } });
    fireEvent.change(within(side).getByLabelText('Check delivery date'), { target: { value: '395010' } });
    await waitFor(() => expect(side).toHaveTextContent('Estimated delivery by Thu, 24 Dec'));
    expect(side).toHaveTextContent('Surat, Gujarat');
    const call = apiSend.mock.calls.find((c) => c[0].endsWith('/preview'));
    expect(call[2].pincode).toBe('395010');
    expect(call[2].settings.areas[0].days).toBe(4);
  });

  test('off: no settings, one line on what it does; turned on, it says where to put it', async () => {
    await open({ settings: { ...SETTINGS, enabled: false } });
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('Pincode checker is off')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Turn on Pincode checker' }));
    expect(screen.getByRole('table')).toBeInTheDocument();
    await save();
    expect(sent().enabled).toBe(true);
    expect(screen.getByText('Add the pincode checker to your product page.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Add to product page' })).toHaveLength(1);
  });

  test('a refused save keeps the changes and shows why', async () => {
    await open();
    apiSend.mockRejectedValueOnce(new Error('Not found: 999999.'));
    fireEvent.change(screen.getByLabelText('Days to deliver, Gujarat'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not found: 999999.');
    expect(screen.getByLabelText('Days to deliver, Gujarat')).toHaveValue('3');
  });
});

describe('phone', () => {
  test('one line per area; it opens in place; no table and no preview', async () => {
    await open({ wide: false });
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull();
    const line = screen.getByRole('button', { name: /Gujarat\s*2 days/ });
    expect(screen.getByRole('button', { name: /744101, 744102\s*Not delivered/ })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(line);
    fireEvent.click(screen.getByRole('switch', { name: 'Cash on Delivery' }));
    expect(screen.getByRole('button', { name: /Gujarat\s*2 days · No COD/ })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('switch', { name: 'Deliver here' }));
    expect(screen.queryByLabelText('Days to deliver')).toBeNull();
    await save();
    expect(sent().areas[0]).toEqual({ places: ['Gujarat'], days: 2, cod: false, deliver: false });
  });

  test('All India opens too, without a Remove', async () => {
    await open({ wide: false });
    fireEvent.click(screen.getByRole('button', { name: /All India\s*5 days/ }));
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Days to deliver'), { target: { value: '6' } });
    await save();
    expect(sent().everywhere.days).toBe(6);
  });
});

test('load error can be tried again', async () => {
  setWidth(true);
  apiGet.mockRejectedValueOnce(new Error('No connection'));
  render(<PincodeChecker shop={SHOP} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('No connection');
  apiGet.mockResolvedValueOnce({ settings: SETTINGS, states: STATES, limits: LIMITS });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'Pincode checker' })).toBeInTheDocument();
});
