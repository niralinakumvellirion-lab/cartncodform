/**
 * Phase 142: every feature of the COD page has its On/Off switch; since phase 193 it is the first line of its own tab,
 * and the title line (with the form's switch) is the same on all of them.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { apiGet, apiSend } from '../__mocks__/api';
import CodHome from '../app/admin/screens/CodHome';

jest.mock('../app/admin/screens/CodOrders', () => () => <div>ORDERS LIST</div>);

const SHOP = 'demo.myshopify.com';
function setup({ prepaidAllowed = true } = {}) {
  apiGet.mockImplementation(async (url) => {
    if (url.endsWith('/switch')) return { on: true };
    if (url.startsWith('/api/prepaid-offer/')) return { allowed: prepaidAllowed, upgradePlan: { name: 'All-in-one' }, settings: { enabled: false, discountType: 'percent', value: 5, maxDiscount: 0, minOrder: 0 } };
    if (url.startsWith('/api/partial-cod/')) return { allowed: true, settings: { enabled: true, advanceType: 'fixed', value: 10, maxAdvance: 0, mustAbove: 0 } };
    if (url.startsWith('/api/cod-otp/')) return { allowed: true, available: true, channel: 'whatsapp_in', settings: { enabled: true, mode: 'all', above: 0 } };
    if (url.startsWith('/api/fake-order-check/')) return { settings: { enabled: true, action: 'warn' }, flagged: [] };
    return {};
  });
}
beforeEach(() => { apiGet.mockReset(); apiSend.mockReset(); });

const TABS = [
  ['Orders', 'COD form on your store'], ['Form design', 'COD form on your store'],
  ['Phone OTP', 'Ask shoppers to verify their phone with an OTP'], ['Fake order check', 'Check new COD orders for refused or fake orders before'],
  ['Partial COD', 'Ask for a small advance on COD orders'], ['Prepaid offer', 'Show the offer on the COD form'],
];
const tab = (name) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

test('every tab has the one switch of its feature; the title line stays the same', async () => {
  setup();
  render(<CodHome shop={SHOP} />);
  for (const [name, label] of TABS) {
    fireEvent.click(tab(name));
    expect(tab(name)).toHaveAttribute('aria-pressed', 'true');
    const sw = await screen.findByRole('switch', { name: new RegExp(`${label}|WhatsApp code before COD orders`) });
    expect(!!sw.closest('.lo-top')).toBe(label === TABS[0][1]);
    expect(document.querySelector('.lo-top')).toHaveTextContent(/^Cash on delivery\s*COD form on your store$/);
    expect(within(document.querySelector('.lo-top')).getByRole('switch', { name: TABS[0][1] })).toBeChecked();
    expect(screen.getAllByRole('switch', { name: sw.getAttribute('aria-label') })).toHaveLength(1);
  }
});

test('turning a feature off is saved at once with its other settings as they were; its tab loses the mark', async () => {
  setup();
  apiSend.mockImplementation(async (url) => (url.startsWith('/api/fake')
    ? { settings: { enabled: false, action: 'warn' }, flagged: [] }
    : { allowed: true, settings: { enabled: false, advanceType: 'fixed', value: 10, maxAdvance: 0, mustAbove: 0 } }));
  render(<CodHome shop={SHOP} />);
  await waitFor(() => expect(tab('Fake order check')).toHaveAccessibleName('Fake order check (On)'));
  fireEvent.click(tab('Fake order check'));
  const fake = await screen.findByRole('switch', { name: TABS[3][1] });
  expect(fake).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(fake);
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/fake-order-check/${SHOP}`, 'PUT', { enabled: false, action: 'warn' }));
  await waitFor(() => expect(tab('Fake order check')).toHaveAccessibleName('Fake order check'));

  fireEvent.click(tab('Partial COD'));
  fireEvent.click(await screen.findByRole('switch', { name: TABS[4][1] }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/partial-cod/${SHOP}`, 'PUT',
    { enabled: false, advanceType: 'fixed', value: 10, maxAdvance: 0, mustAbove: 0 }));
});

test('a locked feature has no switch and its tab names the plan; a failed save shows why', async () => {
  setup({ prepaidAllowed: false });
  apiSend.mockRejectedValue(new Error('Phone OTP is included in the All-in-one plan.'));
  render(<CodHome shop={SHOP} />);
  await waitFor(() => expect(tab('Prepaid offer')).toHaveAccessibleName('Prepaid offer (All-in-one plan)'));
  fireEvent.click(tab('Prepaid offer'));
  await screen.findByRole('dialog', { name: 'How the Prepaid offer works' });
  expect(screen.getAllByRole('switch')).toHaveLength(1); // only the form's own
  fireEvent.click(tab('Phone OTP'));
  fireEvent.click(await screen.findByRole('switch', { name: /before COD orders/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent('All-in-one plan');
});
