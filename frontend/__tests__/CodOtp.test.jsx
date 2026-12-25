/**
 * Phase 113 — Phone OTP & saved address: settings page, its row on the COD page, and the order labels.
 * Mocks: __mocks__/api.js (apiGet, apiSend).
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import CodOtp, { otpChanged, templateLine } from '../app/admin/screens/CodOtp';
import CodHome from '../app/admin/screens/CodHome';

jest.mock('../app/admin/screens/CodOrders', () => () => <div>ORDERS LIST</div>);

const SHOP = 'otp.myshopify.com';
const reply = (over = {}, s = {}) => ({
  settings: { enabled: false, mode: 'above', above: 500, ...s },
  used: 12, quota: 300, allowed: true, smsReady: true, planName: 'Starter', upgradePlanName: 'All-in-one', upgradeUrl: 'x', ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  window.history.pushState({}, '', `/admin/cod?shop=${SHOP}&host=h`);
});

describe('otpChanged', () => {
  it('spots a change of switch, mode or amount', () => {
    const s = { enabled: true, mode: 'above', above: 500 };
    expect(otpChanged({ ...s }, s)).toBe(false);
    expect(otpChanged({ ...s, enabled: false }, s)).toBe(true);
    expect(otpChanged({ ...s, mode: 'all' }, s)).toBe(true);
    expect(otpChanged({ ...s, above: '700' }, s)).toBe(true);
  });
});

describe('settings page', () => {
  it('off: only the switch and the SMS count; on: when to ask', async () => {
    apiGet.mockResolvedValue(reply());
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByRole('switch')).not.toBeChecked();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByTestId('otp-usage')).toHaveTextContent('12 of 300 used · 288 left');
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByRole('radiogroup', { name: 'When to ask for the OTP' })).toBeInTheDocument();
    expect(screen.getByLabelText('Order amount')).toHaveValue(500);
  });

  it('saves the choice', async () => {
    apiGet.mockResolvedValue(reply());
    apiSend.mockResolvedValue(reply({}, { enabled: true, mode: 'all' }));
    render(<CodOtp shop={SHOP} />);
    fireEvent.click(await screen.findByRole('switch'));
    fireEvent.click(screen.getByRole('radio', { name: /All COD orders/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/cod-otp/${SHOP}`, 'PUT', { enabled: true, mode: 'all', above: 500 }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(screen.getByText('Live on COD form')).toBeInTheDocument();
  });

  it('Free plan: locked with a link to the plans', async () => {
    apiGet.mockResolvedValue(reply({ allowed: false, quota: 0, planName: 'Free' }));
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText(/included in the All-in-one plan\. You are on the Free plan/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See plan' })).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('no WhatsApp and no SMS: one line with a Connect WhatsApp link, still lets the seller save (W6c)', async () => {
    apiGet.mockResolvedValue(reply({ smsReady: false, channel: null, whatsapp: { connected: false, template: 'NOT_CREATED' } }, { enabled: true }));
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText(/WhatsApp is not connected/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connect WhatsApp' })).toHaveAttribute('href', `/admin/whatsapp?shop=${SHOP}&host=h`);
    expect(screen.getByText('Off')).toBeInTheDocument();
    expect(screen.queryByTestId('otp-usage')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Ask for a WhatsApp code before COD orders' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });
});

describe('SMS first, WhatsApp as the backup (phase 178)', () => {
  const wa = { connected: true, number: '+91 98250 31800', template: 'CREATE_FAILED', reason: 'Permissions error' };
  const on = { enabled: true, mode: 'all' };
  const usedUp = { used: 500, quota: 500 };
  const home = (otp) => apiGet.mockImplementation(async (url) => {
    if (url.startsWith('/api/cod-otp/')) return otp;
    if (url.startsWith('/api/partial-cod/')) return { settings: { enabled: false }, allowed: true, codFormSeenAt: null };
    return { settings: { enabled: false, discountType: 'percent', value: 5 }, allowed: true };
  });

  it('WhatsApp connected and SMS set up: the SMS count, nothing about WhatsApp', async () => {
    apiGet.mockResolvedValue(reply({ quota: 500, channel: 'sms', way: 'sms', whatsapp: wa }, on));
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText('Live on COD form')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Ask shoppers to verify their phone with an OTP' })).toBeChecked();
    expect(screen.getByTestId('otp-usage')).toHaveTextContent('12 of 500 used · 488 left');
    expect(screen.queryByTestId('otp-whatsapp')).toBeNull();
    expect(screen.queryByText(/WhatsApp/)).toBeNull();
  });

  it('the month is used up: live on WhatsApp, and the count shows why', async () => {
    apiGet.mockResolvedValue(reply({ ...usedUp, channel: 'whatsapp_in', way: 'whatsapp_in', whatsapp: wa }, on));
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText('Live on COD form')).toBeInTheDocument();
    expect(screen.getByTestId('otp-usage')).toHaveTextContent('500 of 500 used · 0 left');
    expect(screen.getByTestId('otp-whatsapp')).toHaveTextContent('Sent by the shopper on WhatsApp');
  });

  it('used up without WhatsApp: Paused, with the Connect WhatsApp link; the COD page row says so too', async () => {
    const otp = reply({ ...usedUp, channel: null, way: null, whatsapp: { connected: false, template: 'NOT_CREATED' } }, on);
    apiGet.mockResolvedValue(otp);
    const { unmount } = render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText('Paused')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connect WhatsApp' })).toBeInTheDocument();
    unmount();
    home(otp);
    render(<CodHome shop={SHOP} />);
    const row = await screen.findByRole('button', { name: 'Phone OTP and saved address' });
    await waitFor(() => expect(row).toHaveTextContent('Paused · 500 of 500 SMS used this month'));
    expect(row.querySelector('.cod-badge')).toBeNull();
  });
});

describe('WhatsApp code (W6c)', () => {
  const waReply = (wa = {}, over = {}, s = { enabled: true, mode: 'all' }) => reply({
    smsReady: false, channel: 'whatsapp', ...over,
    whatsapp: { connected: true, number: '+91 98250 31847', template: 'APPROVED', reason: null, ...wa },
  }, s);

  it('templateLine names every Meta status', () => {
    expect(templateLine('APPROVED')).toEqual({ text: 'Approved by Meta', retry: false });
    expect(templateLine('PENDING').text).toBe('Waiting for Meta');
    expect(templateLine('REJECTED', 'Bad format')).toEqual({ text: 'Rejected by Meta: Bad format', retry: false });
    expect(templateLine('CREATE_FAILED', 'Permissions error')).toEqual({ text: 'Could not add: Permissions error', retry: true });
    expect(templateLine('NOT_CREATED')).toEqual({ text: 'Not added yet', retry: true });
  });

  it('live: the number, Meta approved, the cost; no SMS count or helper text', async () => {
    apiGet.mockResolvedValue(waReply());
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText('Live on COD form')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Ask for a WhatsApp code before COD orders' })).toBeChecked();
    const list = screen.getByTestId('otp-whatsapp');
    expect(list).toHaveTextContent('Sent from+91 98250 31847');
    expect(list).toHaveTextContent('Code messageApproved by Meta');
    expect(list).toHaveTextContent('CostAbout ₹0.12 a code, billed to you by Meta');
    expect(screen.queryByTestId('otp-usage')).toBeNull();
    expect(screen.queryByText(/WhatsApp is not connected/)).toBeNull();
    expect(screen.queryByText(/Small orders stay quick|Fewer fake COD orders|by SMS/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('waiting for Meta: the pill and the row say so', async () => {
    apiGet.mockResolvedValue(waReply({ template: 'PENDING' }, { channel: null }));
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findAllByText('Waiting for Meta')).toHaveLength(2);
    expect(screen.queryByText('Live on COD form')).toBeNull();
  });

  it('could not add: Try again saves the saved settings again', async () => {
    apiGet.mockResolvedValue(waReply({ template: 'CREATE_FAILED', reason: 'Permissions error' }, { channel: null }));
    apiSend.mockResolvedValue(waReply());
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText(/Could not add: Permissions error/)).toBeInTheDocument();
    expect(screen.getByText('Off')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/cod-otp/${SHOP}`, 'PUT', { enabled: true, mode: 'all', above: 500 }));
    expect(await screen.findByText('Approved by Meta')).toBeInTheDocument();
    expect(screen.getByText('Live on COD form')).toBeInTheDocument();
  });

  it('off and not added yet: no Try again (the switch adds it)', async () => {
    apiGet.mockResolvedValue(waReply({ template: 'NOT_CREATED' }, { channel: null }, { enabled: false }));
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText('Not added yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByText('Off')).toBeInTheDocument();
  });
});

describe('a store that cannot send a code (phase 129)', () => {
  const load = (otp) => apiGet.mockImplementation(async (url) => {
    if (url.startsWith('/api/cod-otp/')) return otp;
    if (url.startsWith('/api/partial-cod/')) return { settings: { enabled: false }, allowed: true, codFormSeenAt: null };
    return { settings: { enabled: false, discountType: 'percent', value: 5 }, allowed: true };
  });

  it('gets no OTP row; the other rows stay', async () => {
    load(reply({ available: false }));
    render(<CodHome shop={SHOP} />);
    await screen.findByText(/Off · shoppers pay a small advance online/);
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith(`/api/cod-otp/${SHOP}`));
    expect(screen.queryByRole('button', { name: 'Phone OTP and saved address' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Fake order check' })).toBeInTheDocument();
  });

  it('?view=otp lands on the COD page instead', async () => {
    window.history.pushState({}, '', `/admin/cod?shop=${SHOP}&view=otp`);
    load(reply({ available: false }));
    render(<CodHome shop={SHOP} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Cash on delivery' })).toBeInTheDocument();
    expect(screen.queryByText(/WhatsApp/)).toBeNull();
  });
});

describe('COD page row', () => {
  it('shows when it asks and the SMS count, and opens the page', async () => {
    apiGet.mockImplementation(async (url) => {
      if (url.startsWith('/api/cod-otp/')) return reply({}, { enabled: true, mode: 'above', above: 700 });
      if (url.startsWith('/api/partial-cod/')) return { settings: { enabled: false }, allowed: true, codFormSeenAt: null };
      return { settings: { enabled: false, discountType: 'percent', value: 5 }, allowed: true };
    });
    render(<CodHome shop={SHOP} />);
    const row = await screen.findByRole('button', { name: 'Phone OTP and saved address' });
    await waitFor(() => expect(row).toHaveTextContent('orders of ₹700 and above · 12 of 300 SMS used this month'));
    fireEvent.click(row);
    expect(await screen.findByText('When to ask')).toBeInTheDocument();
  });

  it('W6c: says "on WhatsApp" instead of an SMS count; W6f: "Not live yet" and no On badge when no code goes out', async () => {
    let otp = reply({ channel: 'whatsapp', whatsapp: { connected: true, template: 'APPROVED' } }, { enabled: true, mode: 'all' });
    apiGet.mockImplementation(async (url) => {
      if (url.startsWith('/api/cod-otp/')) return otp;
      if (url.startsWith('/api/partial-cod/')) return { settings: { enabled: false }, allowed: true, codFormSeenAt: null };
      return { settings: { enabled: false, discountType: 'percent', value: 5 }, allowed: true };
    });
    const { unmount } = render(<CodHome shop={SHOP} />);
    const row = await screen.findByRole('button', { name: 'Phone OTP and saved address' });
    await waitFor(() => expect(row).toHaveTextContent('On · all COD orders · on WhatsApp'));
    unmount();
    otp = reply({ channel: null }, { enabled: true, mode: 'all' });
    render(<CodHome shop={SHOP} />);
    const row2 = await screen.findByRole('button', { name: 'Phone OTP and saved address' });
    await waitFor(() => expect(row2).toHaveTextContent('Not live yet · all COD orders'));
    expect(row2.querySelector('.cod-badge')).toBeNull();
  });

  it('W6f: the shopper sends the code: On, and says so with "free"', async () => {
    const otp = reply({ channel: 'whatsapp_in', whatsapp: { connected: true, number: '+91 98250 31800', template: 'CREATE_FAILED' } }, { enabled: true, mode: 'all' });
    apiGet.mockImplementation(async (url) => {
      if (url.startsWith('/api/cod-otp/')) return otp;
      if (url.startsWith('/api/partial-cod/')) return { settings: { enabled: false }, allowed: true, codFormSeenAt: null };
      return { settings: { enabled: false, discountType: 'percent', value: 5 }, allowed: true };
    });
    render(<CodHome shop={SHOP} />);
    const row = await screen.findByRole('button', { name: 'Phone OTP and saved address' });
    await waitFor(() => expect(row).toHaveTextContent('On · all COD orders · shopper sends a WhatsApp code · free'));
    expect(row.querySelector('.cod-badge')).toHaveTextContent('On');
    expect(row).not.toHaveTextContent(/SMS/);
  });
});

describe('phase 129 and W6f together (the merged admin reply)', () => {
  const load = (otp) => apiGet.mockImplementation(async (url) => {
    if (url.startsWith('/api/cod-otp/')) return otp;
    if (url.startsWith('/api/partial-cod/')) return { settings: { enabled: false }, allowed: true, codFormSeenAt: null };
    return { settings: { enabled: false, discountType: 'percent', value: 5 }, allowed: true };
  });
  const wa = { connected: true, number: '+91 98250 31800', template: 'CREATE_FAILED', reason: 'x' };

  it('WhatsApp connected, switch on: On with the shopper-sends line', async () => {
    load(reply({ available: true, channel: 'whatsapp_in', way: 'whatsapp_in', smsReady: false, whatsapp: wa }, { enabled: true, mode: 'all' }));
    render(<CodHome shop={SHOP} />);
    const row = await screen.findByRole('button', { name: 'Phone OTP and saved address' });
    await waitFor(() => expect(row).toHaveTextContent('On · all COD orders · shopper sends a WhatsApp code · free'));
    expect(row.querySelector('.cod-badge')).toHaveTextContent('On');
  });

  it('switch on with no way to send: Not live yet, no badge', async () => {
    load(reply({ available: true, channel: null, way: null, smsReady: false, whatsapp: { connected: false, number: null, template: 'NOT_CREATED' } }, { enabled: true, mode: 'all' }));
    render(<CodHome shop={SHOP} />);
    const row = await screen.findByRole('button', { name: 'Phone OTP and saved address' });
    await waitFor(() => expect(row).toHaveTextContent('Not live yet · all COD orders'));
    expect(row.querySelector('.cod-badge')).toBeNull();
  });

  it('available false: no OTP row and no OTP page', async () => {
    window.history.pushState({}, '', `/admin/cod?shop=${SHOP}&view=otp`);
    load(reply({ available: false, channel: null, way: null, smsReady: false, whatsapp: { connected: false, number: null, template: 'NOT_CREATED' } }));
    render(<CodHome shop={SHOP} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Cash on delivery' })).toBeInTheDocument();
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith(`/api/cod-otp/${SHOP}`));
    expect(screen.queryByRole('button', { name: 'Phone OTP and saved address' })).toBeNull();
    expect(screen.queryByText('When to ask')).toBeNull();
  });
});

describe('the shopper sends the code (W6f)', () => {
  const inReply = (wa = {}, over = {}, s = { enabled: true, mode: 'all' }) => reply({
    smsReady: false, channel: 'whatsapp_in', ...over,
    whatsapp: { connected: true, number: '+91 98250 31800', template: 'CREATE_FAILED', reason: 'Application does not have permission for this action', ...wa },
  }, s);

  it('live: says so, the number, free; Meta\'s refusal of the code message is not shown as a problem', async () => {
    apiGet.mockResolvedValue(inReply());
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText('Live on COD form')).toBeInTheDocument();
    const list = screen.getByTestId('otp-whatsapp');
    expect(list).toHaveTextContent('CodeSent by the shopper on WhatsApp');
    expect(list).toHaveTextContent('Sent to+91 98250 31800');
    expect(list).toHaveTextContent('CostFree');
    expect(screen.queryByText(/Could not add|permission|₹0.12|Waiting for Meta/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByText(/WhatsApp is not connected/)).toBeNull();
    expect(screen.queryByTestId('otp-usage')).toBeNull();
  });

  it('Meta approves the code message later: the card shows that way with its cost, as before', async () => {
    apiGet.mockResolvedValue(inReply({ template: 'APPROVED', reason: null }, { channel: 'whatsapp', way: 'whatsapp' }));
    render(<CodOtp shop={SHOP} />);
    const list = await screen.findByTestId('otp-whatsapp');
    expect(list).toHaveTextContent('Sent from+91 98250 31800');
    expect(list).toHaveTextContent('Code messageApproved by Meta');
    expect(list).toHaveTextContent('CostAbout ₹0.12 a code, billed to you by Meta');
    expect(list).not.toHaveTextContent('Free');
  });

  it('switched off: Off, and the way it would use (no Meta error either)', async () => {
    apiGet.mockResolvedValue(inReply({}, { channel: null, way: 'whatsapp_in' }, { enabled: false, mode: 'all' }));
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByText('Off')).toBeInTheDocument();
    expect(screen.getByTestId('otp-whatsapp')).toHaveTextContent('CostFree');
    expect(screen.queryByText(/Could not add|permission/)).toBeNull();
  });
});

describe('extra SMS (phase 179)', () => {
  const pack = (sms, amount) => ({ sms, amount, link: `upi://pay?pa=pay@okbank&am=${amount}.00`, qr: 'data:image/svg+xml;base64,eA==' });
  const packs = [pack(500, 300), pack(1000, 600), pack(2000, 1200)];
  const upi = (over = {}) => reply({
    used: 500, quota: 500, way: 'sms', channel: 'sms', planName: 'Early access',
    extra: { way: 'upi', price: 0.6, left: 320, packs, upiId: 'pay@okbank', note: 'SMS T007', pending: null, ...over },
  }, { enabled: true, mode: 'all' });
  const bill = (over = {}) => reply({
    used: 500, quota: 500, way: 'sms', channel: 'sms', planName: 'All-in-one',
    extra: { way: 'shopify', price: 0.6, left: 0, on: false, limit: 300, used: 0, max: 500, ...over },
  }, { enabled: true, mode: 'all' });

  it('early access: pick a pack, pay by UPI, tell us, then it waits for us', async () => {
    apiGet.mockResolvedValue(upi());
    apiSend.mockResolvedValue(upi({ packs: [], pending: { sms: 1000, amount: 600 } }));
    render(<CodOtp shop={SHOP} />);
    expect(await screen.findByTestId('otp-extra')).toHaveTextContent('320 extra SMS left');
    fireEvent.click(screen.getByRole('button', { name: 'Get more SMS' }));
    expect(screen.getByRole('radio', { name: '500 SMS · ₹300' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: '1,000 SMS · ₹600' }));
    const buy = screen.getByTestId('otp-buy');
    expect(buy).toHaveTextContent('pay@okbank');
    expect(buy).toHaveTextContent('SMS T007');
    expect(screen.getByAltText('UPI QR code for ₹600')).toBeInTheDocument();
    expect(screen.getByText('Open UPI app')).toHaveAttribute('href', packs[1].link);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull(); // the footer is the payment's
    fireEvent.click(screen.getByRole('button', { name: 'I have paid ₹600' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/cod-otp/${SHOP}/topup`, 'POST', { sms: 1000 }));
    expect(await screen.findByText(/1,000 SMS · ₹600 · checking your payment/)).toBeInTheDocument();
    expect(screen.queryByTestId('otp-buy')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Get more SMS' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('early access: Back closes it; an error stays on the payment', async () => {
    apiGet.mockResolvedValue(upi());
    apiSend.mockRejectedValue(new Error('We are still checking your last payment.'));
    render(<CodOtp shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Get more SMS' }));
    fireEvent.click(screen.getByRole('button', { name: 'I have paid ₹300' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('still checking');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByTestId('otp-buy')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('early access: not on sale and none left: nothing is shown', async () => {
    apiGet.mockResolvedValue(upi({ left: 0, packs: [], upiId: '' }));
    render(<CodOtp shop={SHOP} />);
    await screen.findByTestId('otp-usage');
    expect(screen.queryByTestId('otp-extra')).toBeNull();
    expect(screen.queryByTestId('otp-over')).toBeNull();
  });

  it('Shopify: the switch says the price; the limit is saved with the rest', async () => {
    apiGet.mockResolvedValue(bill());
    apiSend.mockResolvedValue(bill({ on: true, limit: 600, max: 1000, used: 70 }));
    render(<CodOtp shop={SHOP} />);
    const over = await screen.findByRole('switch', { name: 'Keep sending after 500 · about ₹0.60 each on your Shopify bill' });
    expect(screen.queryByLabelText('Monthly limit in rupees')).toBeNull();
    fireEvent.click(over);
    expect(screen.getByText('Unsaved changes.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Monthly limit in rupees'), { target: { value: '600' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/cod-otp/${SHOP}`, 'PUT', { enabled: true, mode: 'all', above: 500, overOn: true, overLimit: 600 }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(screen.getByTestId('otp-over')).toHaveTextContent('70 SMS, ₹42 so far');
    expect(screen.queryByText('Unsaved changes.')).toBeNull();
  });

  it('the COD page row says what is being used', async () => {
    apiGet.mockImplementation(async (url) => (url.includes('cod-otp') ? upi() : {}));
    render(<CodHome shop={SHOP} />);
    expect(await screen.findByText(/On · all COD orders · 320 extra SMS left/)).toBeInTheDocument();
  });
});
