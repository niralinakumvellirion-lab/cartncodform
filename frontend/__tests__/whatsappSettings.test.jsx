/**
 * Phase W2/W3: Settings > WhatsApp. Hidden unless the backend says available; connection status,
 * automatic-message switches, test send, beta connect with an access token, disconnect.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Settings from '../app/admin/screens/Settings';
import { WhatsAppSettingsCard, whatsappSummary, templateStatusText } from '../app/admin/screens/WhatsAppSettings';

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
  templates: {
    orderConfirmation: { status: 'NOT_CREATED', reason: null, category: 'UTILITY' },
    abandonedCart: { status: 'PENDING', reason: null, category: 'MARKETING' },
  },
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
    // Back in stock is not counted until it sends automatically (phase W3b).
    expect(whatsappSummary(CONNECTED)).toBe('Connected · +1 555-645-8925 · 1 of 2 messages on');
    expect(whatsappSummary(NOT_CONNECTED)).toBe('Not connected · send from your own WhatsApp Business number');
    expect(whatsappSummary({ available: true, account: { status: 'error' } })).toBe('Needs attention · connect again');
    expect(whatsappSummary({ available: true, account: { status: 'in_review' } })).toBe('Meta is reviewing your WhatsApp account');
    expect(whatsappSummary({ available: true, account: { status: 'needs_code', verify: { phone: '+91 •••• 6322', codeSent: true } } }))
      .toBe('Needs attention · verify your number');
  });
});

describe('Settings screen', () => {
  it('has no WhatsApp section when the backend says it is not available', async () => {
    settingsGets({ available: false });
    render(<Settings shop={SHOP} />);
    await screen.findByRole('button', { name: 'Channels' });
    // Phase 110c: Settings no longer asks for WhatsApp status at all.
    expect(apiGet.mock.calls.map((c) => c[0])).not.toContain(WA);
    expect(screen.queryByRole('button', { name: 'WhatsApp' })).toBeNull();
  });

  // Phase 110c: no WhatsApp row in Settings at all (it lives in Messages → WhatsApp).
  it('Settings has no WhatsApp row, even for a beta shop', async () => {
    settingsGets(CONNECTED);
    render(<Settings shop={SHOP} />);
    await screen.findByRole('button', { name: /Your voice/ });
    expect(screen.queryByRole('button', { name: 'WhatsApp' })).toBeNull();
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

  it('shows counts and the switches as saved; back in stock is locked until it ships', () => {
    renderCard();
    expect(screen.getByText(/4 sent · 3 delivered · 2 read · 1 failed · 1 replied STOP/)).toBeInTheDocument();
    expect(screen.getByLabelText('Order confirmation')).not.toBeChecked();
    expect(screen.getByLabelText('Abandoned cart')).toBeChecked();
    expect(screen.getByLabelText('Back in stock')).not.toBeChecked();
    expect(screen.getByLabelText('Back in stock')).toBeDisabled();
    expect(screen.getByText(/Coming in a later update/)).toBeInTheDocument();
  });

  it("shows Meta's review of each message (phase W3)", () => {
    renderCard();
    expect(screen.getByTestId('wa-template-abandonedCart')).toHaveTextContent('Waiting for Meta to approve this message');
    // Off and never created: nothing to say.
    expect(screen.queryByTestId('wa-template-orderConfirmation')).toBeNull();
    expect(screen.queryByTestId('wa-template-backInStock')).toBeNull();
  });

  it('saves a switch at once and keeps the template status the server sends back', async () => {
    const templates = { ...CONNECTED.templates, orderConfirmation: { status: 'PENDING', reason: null, category: 'UTILITY' } };
    apiSend.mockResolvedValueOnce({ messages: { ...CONNECTED.messages, orderConfirmation: true }, templates });
    const { setData } = renderCard();
    fireEvent.click(screen.getByLabelText('Order confirmation'));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/messages`, 'PUT', { orderConfirmation: true }));
    await waitFor(() => expect(setData).toHaveBeenCalled());
    const next = setData.mock.calls[0][0](CONNECTED);
    expect(next.messages.orderConfirmation).toBe(true);
    expect(next.templates).toBe(templates);
  });

  it('shows the error when a switch does not save', async () => {
    apiSend.mockRejectedValueOnce(new Error('Connect WhatsApp first.'));
    renderCard();
    fireEvent.click(screen.getByLabelText('Abandoned cart'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Connect WhatsApp first.');
  });

  const TEST_READY = {
    ...CONNECTED,
    templates: { ...CONNECTED.templates, orderConfirmation: { status: 'APPROVED', reason: null, category: 'UTILITY' } },
  };

  it('Send test stays off with one line until Meta approves one of our messages (phase W4d)', () => {
    renderCard();
    expect(screen.getByText('Test available once Meta approves your messages')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send test' })).toBeDisabled();
    expect(screen.queryByLabelText('Your WhatsApp number')).toBeNull();
    expect(screen.queryByText(/hello_world/)).toBeNull();
  });

  it('sends a test message to the number typed', async () => {
    renderCard(TEST_READY);
    expect(screen.queryByText('Test available once Meta approves your messages')).toBeNull();
    expect(screen.queryByText(/hello_world/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Your WhatsApp number'), { target: { value: '+91 98765 43210' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send test' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/test`, 'POST', { phone: '+91 98765 43210' }));
    expect(await screen.findByText('Sent. Check WhatsApp on that phone.')).toBeInTheDocument();
  });

  it("shows Meta's refusal in plain words", async () => {
    apiSend.mockRejectedValueOnce(new Error("Meta's test number can only message numbers you added as recipients in the Meta dashboard."));
    renderCard(TEST_READY);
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

describe('templateStatusText', () => {
  it('explains each Meta status in plain words', () => {
    expect(templateStatusText({ status: 'APPROVED' }, true)).toBe('Approved by Meta. Sending.');
    expect(templateStatusText({ status: 'APPROVED' }, false)).toBe('Approved by Meta.');
    expect(templateStatusText({ status: 'PENDING' }, true)).toMatch(/^Waiting for Meta/);
    expect(templateStatusText({ status: 'REJECTED', reason: 'INVALID_FORMAT' }, true)).toBe(
      'Meta rejected this message. INVALID_FORMAT. Contact support and we will fix it.'
    );
    expect(templateStatusText({ status: 'CREATE_FAILED', reason: 'Permissions error.' }, true)).toBe(
      'Could not add this message to your WhatsApp account. Permissions error. Turn it off and on to try again.'
    );
    expect(templateStatusText({ status: 'PAUSED' }, true)).toMatch(/paused/);
    expect(templateStatusText(undefined, false)).toBe('');
    expect(templateStatusText(undefined, true)).toMatch(/Not added to your WhatsApp account yet/);
    expect(templateStatusText({ status: 'LIMIT_EXCEEDED' }, true)).toBe('Meta status: limit exceeded.');
  });
});

describe('WhatsAppSettingsCard: verify the number with an SMS code (phase W4c)', () => {
  const ES = { appId: '2205743563355364', configId: '29556832653958576', graphVersion: 'v25.0', redirectUri: 'https://app.shopireachboost.com/whatsapp-connected' };
  function waiting(verify, status = 'needs_code', extra = {}) {
    return {
      ...NOT_CONNECTED,
      embeddedSignup: ES,
      account: { status, displayPhoneNumber: '+91 98988 16322', lastError: null, verify, ...extra },
    };
  }

  afterEach(() => {
    jest.useRealTimers();
  });

  it('a number whose code could not be sent offers Send code, with no error banner', async () => {
    const reload = jest.fn().mockResolvedValue();
    render(
      <WhatsAppSettingsCard
        shop={SHOP}
        data={waiting({ phone: '+91 •••• 6322', codeSent: false, codeSentAt: null })}
        reload={reload}
        setData={jest.fn()}
      />
    );
    expect(screen.queryByText('WhatsApp stopped sending')).toBeNull();
    expect(screen.getByText('Not connected yet')).toBeInTheDocument();
    expect(screen.getByText('Verify +91 •••• 6322')).toBeInTheDocument();
    expect(screen.queryByText(/Connect with an access token instead/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Connect a different number' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/resend-code`, 'POST', {}));
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it('a Send code refusal is shown under the line', async () => {
    apiSend.mockRejectedValueOnce(new Error('Wait 30 seconds before asking for another code.'));
    render(
      <WhatsAppSettingsCard shop={SHOP} data={waiting({ phone: '+91 •••• 6322', codeSent: false, codeSentAt: null })} reload={jest.fn()} setData={jest.fn()} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wait 30 seconds before asking for another code.');
  });

  it('a sent code: one line, the field and Verify, then the page reloads', async () => {
    const reload = jest.fn().mockResolvedValue();
    render(
      <WhatsAppSettingsCard
        shop={SHOP}
        data={waiting({ phone: '+91 •••• 6322', codeSent: true, codeSentAt: new Date().toISOString() })}
        reload={reload}
        setData={jest.fn()}
      />
    );
    expect(screen.getByText('Enter the code sent to +91 •••• 6322')).toBeInTheDocument();
    expect(screen.queryByText(/Log in with Facebook/)).toBeNull();
    const verifyBtn = screen.getByRole('button', { name: 'Verify' });
    expect(verifyBtn).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '48291' } });
    expect(verifyBtn).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '482913' } });
    expect(verifyBtn).not.toBeDisabled();
    fireEvent.click(verifyBtn);
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/verify-code`, 'POST', { code: '482913' }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it("a wrong code shows Meta's plain reason", async () => {
    apiSend.mockRejectedValueOnce(new Error("That code didn't work. Check the SMS and try again."));
    render(
      <WhatsAppSettingsCard
        shop={SHOP}
        data={waiting({ phone: '+91 •••• 6322', codeSent: true, codeSentAt: new Date().toISOString() })}
        reload={jest.fn().mockResolvedValue()}
        setData={jest.fn()}
      />
    );
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '111111' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("That code didn't work.");
  });

  it('Resend code shows only after 30 seconds', async () => {
    jest.useFakeTimers();
    const reload = jest.fn().mockResolvedValue();
    render(
      <WhatsAppSettingsCard
        shop={SHOP}
        data={waiting({ phone: '+91 •••• 6322', codeSent: true, codeSentAt: new Date().toISOString() })}
        reload={reload}
        setData={jest.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: 'Resend code' })).toBeNull();
    act(() => {
      jest.advanceTimersByTime(29 * 1000);
    });
    expect(screen.queryByRole('button', { name: 'Resend code' })).toBeNull();
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Resend code' }));
    jest.useRealTimers();
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/resend-code`, 'POST', {}));
  });

  it('a code sent more than 30 seconds ago can be resent at once', () => {
    render(
      <WhatsAppSettingsCard
        shop={SHOP}
        data={waiting({ phone: '+91 •••• 6322', codeSent: true, codeSentAt: new Date(Date.now() - 45 * 1000).toISOString() })}
        reload={jest.fn()}
        setData={jest.fn()}
      />
    );
    expect(screen.getByRole('button', { name: 'Resend code' })).toBeInTheDocument();
  });
});

describe("WhatsAppSettingsCard: Meta is reviewing the new WhatsApp account (phase W4d)", () => {
  const ES = { appId: '2205743563355364', configId: '29556832653958576', graphVersion: 'v25.0', redirectUri: 'https://app.shopireachboost.com/whatsapp-connected' };
  const held = {
    ...NOT_CONNECTED,
    embeddedSignup: ES,
    account: { status: 'in_review', displayPhoneNumber: '+91 98988 16322', lastError: null, connectedVia: 'embedded_signup' },
  };

  it('one line and Connect a different number: no Send code, no banner, no Connect again', () => {
    render(<WhatsAppSettingsCard shop={SHOP} data={held} reload={jest.fn()} setData={jest.fn()} />);
    expect(screen.getByText('Meta is reviewing your WhatsApp account')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect a different number' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send code' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Connect WhatsApp' })).toBeNull();
    expect(screen.queryByText('WhatsApp stopped sending')).toBeNull();
    expect(screen.queryByText(/Connect again/)).toBeNull();
    expect(screen.queryByText('Connect your WhatsApp number')).toBeNull();
    expect(screen.queryByText(/Log in with Facebook/)).toBeNull();
    expect(screen.queryByText(/Connect with an access token instead/)).toBeNull();
    expect(screen.queryByText(/Automatic messages/)).toBeNull();
  });
});

describe('WhatsAppSettingsCard: Meta still setting up the number (phase W4d)', () => {
  const ES = { appId: '2205743563355364', configId: '29556832653958576', graphVersion: 'v25.0', redirectUri: 'https://app.shopireachboost.com/whatsapp-connected' };
  const settingUp = {
    ...NOT_CONNECTED,
    embeddedSignup: ES,
    account: { status: 'in_review', settingUp: true, displayPhoneNumber: '+91 98988 16322', lastError: null },
  };

  afterEach(() => jest.useRealTimers());

  it('one line, no error, and the page looks again every 10 seconds for a while', () => {
    jest.useFakeTimers();
    const reload = jest.fn().mockResolvedValue();
    render(<WhatsAppSettingsCard shop={SHOP} data={settingUp} reload={reload} setData={jest.fn()} />);
    expect(screen.getByText('Meta is still setting up your number')).toBeInTheDocument();
    expect(screen.queryByText('Meta is reviewing your WhatsApp account')).toBeNull();
    expect(screen.queryByText(/did not finish setting up/)).toBeNull();
    expect(screen.queryByText('WhatsApp stopped sending')).toBeNull();
    expect(screen.getByRole('button', { name: 'Connect a different number' })).toBeInTheDocument();
    act(() => { jest.advanceTimersByTime(10000); });
    expect(reload).toHaveBeenCalledTimes(1);
    act(() => { jest.advanceTimersByTime(5 * 60 * 1000); });
    expect(reload.mock.calls.length).toBeLessThanOrEqual(18); // stops after 3 minutes
    const n = reload.mock.calls.length;
    act(() => { jest.advanceTimersByTime(60 * 1000); });
    expect(reload).toHaveBeenCalledTimes(n);
  });

  it('a review hold does not refresh by itself', () => {
    jest.useFakeTimers();
    const reload = jest.fn().mockResolvedValue();
    const held = { ...settingUp, account: { ...settingUp.account, settingUp: undefined } };
    render(<WhatsAppSettingsCard shop={SHOP} data={held} reload={reload} setData={jest.fn()} />);
    act(() => { jest.advanceTimersByTime(60 * 1000); });
    expect(reload).not.toHaveBeenCalled();
  });

  it('summary line', () => {
    expect(whatsappSummary({ available: true, account: { status: 'in_review', settingUp: true } })).toBe('Meta is still setting up your number');
  });
});
