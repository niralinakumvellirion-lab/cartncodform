/** Phase 158 — fixes from the all-feature check, on the admin screens. */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import ResultsChart from '../app/admin/dashboard/ResultsChart';
import { CurrencyContext } from '../app/admin/components/money';
import CodOtp from '../app/admin/screens/CodOtp';
import { apiGet } from '../../../lib/api'; // __mocks__/api.js


const chart = (now, prev) => render(
  <ResultsChart metric={{ days: now, prevDays: prev }} days={31} month="2026-12" isCurrent name="Sales"
    format={(n) => `$${n}`} tick={(n) => `$${n}`} />
);

it('an empty chart shows only zero on the side and says so', () => {
  chart([0, 0, 0], [0, 0]);
  expect(screen.getByTestId('chart-empty')).toHaveTextContent('Nothing to show yet');
  expect(screen.queryByText('$1')).toBeNull();
  expect(screen.queryByText('$3')).toBeNull();
});

it('a chart with sales keeps its amounts', () => {
  chart([0, 30, 60], [0, 0]);
  expect(screen.queryByTestId('chart-empty')).toBeNull();
  expect(screen.getAllByText('$60').length).toBeGreaterThan(0);
});

it('Phone OTP shows the store currency', async () => {
  apiGet.mockResolvedValue({
    settings: { enabled: true, mode: 'above', above: 500 }, allowed: true, planName: 'Starter', used: 0, quota: 300,
    channel: 'whatsapp_in', way: 'whatsapp_in', whatsapp: { connected: true, number: '+91 1' },
  });
  render(<CurrencyContext.Provider value="USD"><CodOtp shop="a.myshopify.com" /></CurrencyContext.Provider>);
  await waitFor(() => expect(screen.getByLabelText('Order amount')).toBeInTheDocument());
  expect(screen.getByText('$')).toBeInTheDocument();
  expect(screen.queryByText('₹')).toBeNull();
});
