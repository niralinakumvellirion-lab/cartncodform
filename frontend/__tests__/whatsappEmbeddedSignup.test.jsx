/**
 * Phase W4: the Connect WhatsApp button (Meta Embedded Signup) in Settings > WhatsApp, the popup's
 * session info messages, and the warning before Meta ends a 60-day connection.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { apiSend } from '../../../lib/api';
import { WhatsAppSettingsCard, whatsappSummary } from '../app/admin/screens/WhatsAppSettings';
import {
  isFacebookOrigin, parseSignupMessage, tokenExpiryNote, resetFacebookSdkForTests,
} from '../app/admin/lib/whatsappEmbeddedSignup';

jest.mock('@shopify/polaris', () => ({
  Banner: ({ title, children }) => <div>{title}{children}</div>,
  Button: ({ children, onClick, submit, disabled }) => (
    <button type={submit ? 'submit' : 'button'} onClick={onClick} disabled={disabled}>{children}</button>
  ),
}));

const SHOP = 'test.myshopify.com';
const WA = `/api/whatsapp-cloud/${SHOP}`;
const ES = { appId: '2205743563355364', configId: '29556832653958576', graphVersion: 'v25.0' };
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2027-01-01T09:00:00Z');

const NOT_CONNECTED = {
  available: true,
  connectWithToken: true,
  embeddedSignup: ES,
  account: { status: 'disconnected' },
  messages: { orderConfirmation: false, abandonedCart: false, backInStock: false },
  templates: {},
  stats: {},
  optOuts: 0,
};
const connectedUntil = (at) => ({
  ...NOT_CONNECTED,
  account: { status: 'connected', displayPhoneNumber: '+91 98765 43210', connectedVia: 'embedded_signup', tokenExpiresAt: at },
});

function finishMessage(origin = 'https://www.facebook.com') {
  return new MessageEvent('message', {
    origin,
    data: JSON.stringify({
      type: 'WA_EMBEDDED_SIGNUP',
      event: 'FINISH',
      data: { waba_id: '1920206902685580', phone_number_id: '1469284262945449', business_id: '77' },
    }),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetFacebookSdkForTests();
  apiSend.mockResolvedValue({ connected: true });
  window.FB = { init: jest.fn(), login: jest.fn() };
});

afterEach(() => {
  delete window.FB;
});

describe('isFacebookOrigin', () => {
  it('accepts facebook.com and its subdomains over https only', () => {
    expect(isFacebookOrigin('https://www.facebook.com')).toBe(true);
    expect(isFacebookOrigin('https://facebook.com')).toBe(true);
    expect(isFacebookOrigin('https://web.facebook.com')).toBe(true);
    expect(isFacebookOrigin('https://evilfacebook.com')).toBe(false);
    expect(isFacebookOrigin('https://facebook.com.evil.io')).toBe(false);
    expect(isFacebookOrigin('http://www.facebook.com')).toBe(false);
    expect(isFacebookOrigin('null')).toBe(false);
  });
});

describe('parseSignupMessage', () => {
  const fb = 'https://www.facebook.com';
  it('reads the finished flow, cancel and error', () => {
    expect(parseSignupMessage(fb, finishMessage().data)).toEqual({
      kind: 'finish', wabaId: '1920206902685580', phoneNumberId: '1469284262945449', flow: 'cloud',
    });
    expect(parseSignupMessage(fb, { type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', data: { waba_id: 1, phone_number_id: 2 } }))
      .toEqual({ kind: 'finish', wabaId: '1', phoneNumberId: '2', flow: 'business_app' });
    expect(parseSignupMessage(fb, JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'CANCEL', data: { current_step: 'PHONE_NUMBER_VERIFICATION' } })))
      .toEqual({ kind: 'cancel', step: 'PHONE_NUMBER_VERIFICATION' });
    expect(parseSignupMessage(fb, { type: 'WA_EMBEDDED_SIGNUP', event: 'ERROR', data: { error_message: 'Number already in use' } }))
      .toEqual({ kind: 'error', message: 'Number already in use' });
  });

  it('ignores other origins, other message types and junk', () => {
    expect(parseSignupMessage('https://evil.example', finishMessage().data)).toBeNull();
    expect(parseSignupMessage(fb, '{"type":"OTHER"}')).toBeNull();
    expect(parseSignupMessage(fb, 'not json')).toBeNull();
    expect(parseSignupMessage(fb, null)).toBeNull();
  });
});

describe('tokenExpiryNote', () => {
  it('says nothing for a token that never ends or ends in more than 14 days', () => {
    expect(tokenExpiryNote({ status: 'connected', tokenExpiresAt: null }, NOW)).toBeNull();
    expect(tokenExpiryNote({ status: 'connected', tokenExpiresAt: new Date(NOW + 20 * DAY).toISOString() }, NOW)).toBeNull();
    expect(tokenExpiryNote({ status: 'disconnected', tokenExpiresAt: new Date(NOW - DAY).toISOString() }, NOW)).toBeNull();
  });

  it('warns within 14 days and says when it has ended', () => {
    const soon = tokenExpiryNote({ status: 'connected', tokenExpiresAt: '2027-01-10T09:00:00Z' }, NOW);
    expect(soon).toMatchObject({ tone: 'warning', ended: false });
    expect(soon.text).toBe('Meta ends this connection on 10 January 2027. Reconnect before then to keep sending; it takes a minute.');
    const ended = tokenExpiryNote({ status: 'connected', tokenExpiresAt: '2026-12-30T09:00:00Z' }, NOW);
    expect(ended).toMatchObject({ tone: 'critical', ended: true });
    expect(ended.text).toMatch(/ended this connection on 30 December 2026, so WhatsApp messages stopped/);
  });
});

describe('Connect WhatsApp button', () => {
  it('initialises the SDK with our app and opens Embedded Signup with our configuration', async () => {
    render(<WhatsAppSettingsCard shop={SHOP} data={NOT_CONNECTED} reload={jest.fn()} setData={jest.fn()} />);
    const btn = await screen.findByRole('button', { name: 'Connect WhatsApp' });
    await waitFor(() => expect(btn).not.toBeDisabled());
    expect(window.FB.init).toHaveBeenCalledWith({ appId: ES.appId, autoLogAppEvents: true, xfbml: false, version: 'v25.0' });
    fireEvent.click(btn);
    expect(window.FB.login).toHaveBeenCalledWith(expect.any(Function), {
      config_id: ES.configId, response_type: 'code', override_default_response_type: true, extras: { setup: {} },
    });
  });

  it('sends the code with the WABA and number the popup reported, then reloads', async () => {
    window.FB.login.mockImplementation((cb) => {
      window.dispatchEvent(finishMessage());
      cb({ authResponse: { code: 'AQBx-code' } });
    });
    const reload = jest.fn().mockResolvedValue();
    render(<WhatsAppSettingsCard shop={SHOP} data={NOT_CONNECTED} reload={reload} setData={jest.fn()} />);
    const btn = await screen.findByRole('button', { name: 'Connect WhatsApp' });
    await waitFor(() => expect(btn).not.toBeDisabled());
    fireEvent.click(btn);
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/connect-embedded`, 'POST', {
      code: 'AQBx-code', wabaId: '1920206902685580', phoneNumberId: '1469284262945449', flow: 'cloud',
      pageUrl: window.location.href,
    }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it('waits for session info that arrives after the code', async () => {
    window.FB.login.mockImplementation((cb) => {
      cb({ authResponse: { code: 'AQBx-code' } });
      setTimeout(() => window.dispatchEvent(finishMessage()), 150);
    });
    render(<WhatsAppSettingsCard shop={SHOP} data={NOT_CONNECTED} reload={jest.fn()} setData={jest.fn()} />);
    const btn = await screen.findByRole('button', { name: 'Connect WhatsApp' });
    await waitFor(() => expect(btn).not.toBeDisabled());
    fireEvent.click(btn);
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/connect-embedded`, 'POST', expect.objectContaining({ code: 'AQBx-code' })));
  });

  it('sends the code alone when Meta sends no session info, so the server reads the account', async () => {
    window.FB.login.mockImplementation((cb) => cb({ authResponse: { code: 'AQBx-code' } }));
    render(<WhatsAppSettingsCard shop={SHOP} data={NOT_CONNECTED} reload={jest.fn().mockResolvedValue()} setData={jest.fn()} />);
    const btn = await screen.findByRole('button', { name: 'Connect WhatsApp' });
    await waitFor(() => expect(btn).not.toBeDisabled());
    fireEvent.click(btn);
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/connect-embedded`, 'POST', {
      code: 'AQBx-code', wabaId: '', phoneNumberId: '', flow: 'cloud', pageUrl: window.location.href,
    }), { timeout: 4500 });
    expect(screen.queryByText(/did not say/)).toBeNull();
  }, 10000);

  it('ignores a look-alike message from another site', async () => {
    window.FB.login.mockImplementation((cb) => {
      window.dispatchEvent(finishMessage('https://evilfacebook.com'));
      cb({ authResponse: null });
    });
    render(<WhatsAppSettingsCard shop={SHOP} data={NOT_CONNECTED} reload={jest.fn()} setData={jest.fn()} />);
    const btn = await screen.findByRole('button', { name: 'Connect WhatsApp' });
    await waitFor(() => expect(btn).not.toBeDisabled());
    fireEvent.click(btn);
    expect(await screen.findByRole('alert')).toHaveTextContent('The WhatsApp setup was closed before the end. Nothing changed.');
    expect(apiSend).not.toHaveBeenCalled();
  });

  it("shows Meta's reason when the flow errors, and the backend's when connecting fails", async () => {
    window.FB.login.mockImplementationOnce((cb) => {
      window.dispatchEvent(new MessageEvent('message', {
        origin: 'https://www.facebook.com',
        data: JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'ERROR', data: { error_message: 'Number is already registered' } }),
      }));
      cb({});
    });
    const reload = jest.fn().mockResolvedValue();
    render(<WhatsAppSettingsCard shop={SHOP} data={NOT_CONNECTED} reload={reload} setData={jest.fn()} />);
    const btn = await screen.findByRole('button', { name: 'Connect WhatsApp' });
    await waitFor(() => expect(btn).not.toBeDisabled());
    fireEvent.click(btn);
    expect(await screen.findByRole('alert')).toHaveTextContent('Meta stopped the setup: Number is already registered');

    window.FB.login.mockImplementationOnce((cb) => {
      window.dispatchEvent(finishMessage());
      cb({ authResponse: { code: 'AQBx-code' } });
    });
    apiSend.mockRejectedValueOnce(new Error('This WhatsApp number is already connected to another store.'));
    await act(async () => { fireEvent.click(btn); });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('already connected to another store'));
    expect(reload).toHaveBeenCalled();
  });

  it('keeps the access-token form behind a link while the button is offered', () => {
    render(<WhatsAppSettingsCard shop={SHOP} data={NOT_CONNECTED} reload={jest.fn()} setData={jest.fn()} />);
    expect(screen.queryByLabelText('Access token')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Connect with an access token instead' }));
    expect(screen.getByLabelText('Access token')).toHaveAttribute('type', 'password');
  });

  it('a page without Embedded Signup set up shows only the token form, as before', () => {
    render(<WhatsAppSettingsCard shop={SHOP} data={{ ...NOT_CONNECTED, embeddedSignup: null }} reload={jest.fn()} setData={jest.fn()} />);
    expect(screen.queryByRole('button', { name: 'Connect WhatsApp' })).toBeNull();
    expect(screen.getByLabelText('Access token')).toBeInTheDocument();
  });
});

describe('connection end date', () => {
  it('asks to reconnect within 14 days, with a Reconnect button', async () => {
    const soon = new Date(Date.now() + 5 * DAY).toISOString();
    render(<WhatsAppSettingsCard shop={SHOP} data={connectedUntil(soon)} reload={jest.fn()} setData={jest.fn()} />);
    expect(screen.getByText('Reconnect WhatsApp soon')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Reconnect WhatsApp' })).toBeInTheDocument();
    expect(whatsappSummary(connectedUntil(soon))).toMatch(/^Connected/);
  });

  it('says messages stopped once Meta ended it, in the screen and the summary', () => {
    const past = new Date(Date.now() - DAY).toISOString();
    render(<WhatsAppSettingsCard shop={SHOP} data={connectedUntil(past)} reload={jest.fn()} setData={jest.fn()} />);
    expect(screen.getByText('WhatsApp stopped sending')).toBeInTheDocument();
    expect(screen.getByText(/so WhatsApp messages stopped/)).toBeInTheDocument();
    expect(whatsappSummary(connectedUntil(past))).toBe('Needs attention · connect again');
  });

  it('says nothing for a connection far from its end', () => {
    const later = new Date(Date.now() + 50 * DAY).toISOString();
    render(<WhatsAppSettingsCard shop={SHOP} data={connectedUntil(later)} reload={jest.fn()} setData={jest.fn()} />);
    expect(screen.queryByText('Reconnect WhatsApp soon')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reconnect WhatsApp' })).toBeNull();
  });
});
