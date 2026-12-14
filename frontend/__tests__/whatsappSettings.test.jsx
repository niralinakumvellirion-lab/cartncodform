/**
 * Phase W2: Settings > WhatsApp. Hidden unless the backend says available; connection status,
 * automatic-message switches, test send, beta connect with an access token, disconnect.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Settings from '../app/admin/screens/Settings';
import { WhatsAppSettingsCard, whatsappSummary } from '../app/admin/screens/WhatsAppSettings';

jest.mock('@shopify/polaris', () => ({
  Banner: ({ title, children }) => <div>{title}{children}</div>,
  Button: ({ children, onClick, submit, disabled }) => (
    <button type={submit ? 'submit' : 'button'} onClick={onClick} disabled={disabled}>{children}</button>
  ),
}));

const SHOP = 'test.myshopify.com';
const WA = `/api/whatsapp-cloud/${SHOP}`;

const CONNECTED = {
  available: true,
  connectWithToken: true,
  account: { status: 'connected', displayPhoneNumber: '+1 555-645-8925', verifiedName: 'Test Number' },
  messages: { orderConfirmation: false, abandonedCart: true, backInStock: true },
  stats: { sent: 4, delivered: 3, read: 2, failed: 1 },
  optOuts: 1,
};
const NOT_CONNECTED = { ...CONNECTED, account: { status: 'disconnected' }, messages: { orderConfirmation: false, abandonedCart: false, backInStock: false } };

function settingsGets(waAnswer) {
  apiGet.mockImplementation((url) => {
    if (url.startsWith('/api/whatsapp-cloud/')) return Promise.resolve(waAnswer);
    if (url.endsWith('/settings')) {
      return Promise.resolve({ voice: { tone: 'friendly', lang: 'english' }, caps: {}, quietHours: {}, timezone: 'Asia/Kolkata' });
    }
    if (url.endsWith('/popup')) return Promise.resolve({ popup: { styleId: 'classic', layout: 'split' }, mobilePopup: {} });
    return Promise.resolve({});
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  window.innerWidth = 1280;
  apiSend.mockResolvedValue({});
});

describe('whatsappSummary', () => {
  it('reads plainly for each state', () => {
    expect(whatsappSummary(null)).toBe('');
    expect(whatsappSummary({ available: false })).toBe('');
    expect(whatsappSummary(CONNECTED)).toBe('Connected · +1 555-645-8925 · 2 of 3 messages on');
    expect(whatsappSummary(NOT_CONNECTED)).toBe('Not connected · send from your own WhatsApp Business number');
    expect(whatsappSummary({ available: true, account: { status: 'error' } })).toBe('Needs attention · connect again');
  });
});

describe('Settings screen', () => {
  it('has no WhatsApp section when the backend says it is not available', async () => {
    settingsGets({ available: false });
    render(<Settings shop={SHOP} />);
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith(WA));
    await screen.findByRole('button', { name: 'Channels' });
    expect(screen.queryByRole('button', { name: 'WhatsApp' })).toBeNull();
  });

  it('shows the WhatsApp section with its summary for a beta shop', async () => {
    settingsGets(CONNECTED);
    render(<Settings shop={SHOP} />);
    const head = await screen.findByRole('button', { name: 'WhatsApp' });
    expect(head).toHaveTextContent('Connected · +1 555-645-8925 · 2 of 3 messages on');
    fireEvent.click(head);
    expect(await screen.findByText('Connected: +1 555-645-8925 (Test Number)')).toBeInTheDocument();
  });

  it('does not ask for WhatsApp status on the popup page', async () => {
    settingsGets(CONNECTED);
    render(<Settings shop={SHOP} mode="popup" />);
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    expect(apiGet.mock.calls.map((c) => c[0]).filter((u) => u.startsWith('/api/whatsapp-cloud/'))).toHaveLength(0);
  });
});

describe('WhatsAppSettingsCard when connected', () => {
  function renderCard(data = CONNECTED) {
    const reload = jest.fn().mockResolvedValue();
    const setData = jest.fn();
    render(<WhatsAppSettingsCard shop={SHOP} data={data} reload={reload} setData={setData} />);
    return { reload, setData };
  }

  it('shows counts and the three switches as saved', () => {
    renderCard();
    expect(screen.getByText(/4 sent · 3 delivered · 2 read · 1 failed · 1 replied STOP/)).toBeInTheDocument();
    expect(screen.getByLabelText('Order confirmation')).not.toBeChecked();
    expect(screen.getByLabelText('Abandoned cart')).toBeChecked();
    expect(screen.getByLabelText('Back in stock')).toBeChecked();
  });

  it('saves a switch at once', async () => {
    apiSend.mockResolvedValueOnce({ messages: { ...CONNECTED.messages, orderConfirmation: true } });
    const { setData } = renderCard();
    fireEvent.click(screen.getByLabelText('Order confirmation'));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/messages`, 'PUT', { orderConfirmation: true }));
    await waitFor(() => expect(setData).toHaveBeenCalled());
  });

  it('shows the error when a switch does not save', async () => {
    apiSend.mockRejectedValueOnce(new Error('Connect WhatsApp first.'));
    renderCard();
    fireEvent.click(screen.getByLabelText('Back in stock'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Connect WhatsApp first.');
  });

  it('sends a test message to the number typed', async () => {
    renderCard();
    fireEvent.change(screen.getByLabelText('Your WhatsApp number'), { target: { value: '+91 98765 43210' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send test' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/test`, 'POST', { phone: '+91 98765 43210' }));
    expect(await screen.findByText('Sent. Check WhatsApp on that phone.')).toBeInTheDocument();
  });

  it("shows Meta's refusal in plain words", async () => {
    apiSend.mockRejectedValueOnce(new Error("Meta's test number can only message numbers you added as recipients in the Meta dashboard."));
    renderCard();
    fireEvent.change(screen.getByLabelText('Your WhatsApp number'), { target: { value: '+91 98765 43210' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send test' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/added as recipients/);
  });

  it('asks before disconnecting, then disconnects', async () => {
    const { reload } = renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(apiSend).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, disconnect' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/disconnect`, 'POST', {}));
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });
});

describe('WhatsAppSettingsCard when not connected', () => {
  it('connects with an access token and clears the token from the page', async () => {
    const reload = jest.fn().mockResolvedValue();
    render(<WhatsAppSettingsCard shop={SHOP} data={NOT_CONNECTED} reload={reload} setData={jest.fn()} />);
    expect(screen.queryByLabelText('Order confirmation')).toBeNull();

    const connectBtn = screen.getByRole('button', { name: 'Connect' });
    expect(connectBtn).toBeDisabled();
    fireEvent.change(screen.getByLabelText('WhatsApp Business Account ID'), { target: { value: '1920206902685580' } });
    fireEvent.change(screen.getByLabelText('Phone number ID'), { target: { value: '1469284262945449' } });
    const token = screen.getByLabelText('Access token');
    expect(token).toHaveAttribute('type', 'password');
    fireEvent.change(token, { target: { value: 'EAAG-secret-token' } });
    fireEvent.click(connectBtn);

    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/connect-token`, 'POST', {
      wabaId: '1920206902685580', phoneNumberId: '1469284262945449', accessToken: 'EAAG-secret-token',
    }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByLabelText('Access token')).toHaveValue(''));
  });

  it('keeps the IDs but clears the token when Meta refuses', async () => {
    apiSend.mockRejectedValueOnce(new Error('Meta says this access token is not valid or has expired.'));
    render(<WhatsAppSettingsCard shop={SHOP} data={NOT_CONNECTED} reload={jest.fn()} setData={jest.fn()} />);
    fireEvent.change(screen.getByLabelText('WhatsApp Business Account ID'), { target: { value: '1920206902685580' } });
    fireEvent.change(screen.getByLabelText('Phone number ID'), { target: { value: '1469284262945449' } });
    fireEvent.change(screen.getByLabelText('Access token'), { target: { value: 'EAAG-old-token' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/not valid or has expired/);
    expect(screen.getByLabelText('Access token')).toHaveValue('');
    expect(screen.getByLabelText('Phone number ID')).toHaveValue('1469284262945449');
  });

  it('shows what went wrong when the token stopped working', () => {
    render(
      <WhatsAppSettingsCard
        shop={SHOP}
        data={{ ...NOT_CONNECTED, account: { status: 'error', lastError: 'Access token is no longer valid' } }}
        reload={jest.fn()}
        setData={jest.fn()}
      />
    );
    expect(screen.getByText('WhatsApp stopped sending')).toBeInTheDocument();
    expect(screen.getByText(/Access token is no longer valid/)).toBeInTheDocument();
  });
});
