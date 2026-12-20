/**
 * Phase W4: the Connect WhatsApp button (Meta Embedded Signup) in Messages > WhatsApp: our own sign-in
 * window with a fixed return page, the popup's session info messages, and the warning before Meta ends a
 * 60-day connection.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { apiSend } from '../../../lib/api';
import { WhatsAppSettingsCard, whatsappSummary } from '../app/admin/screens/WhatsAppSettings';
import {
  isFacebookOrigin, parseSignupMessage, tokenExpiryNote, buildSignupUrl, newState, signinReplyFromQuery,
  parseSigninReply, SIGNIN_REPLY,
} from '../app/admin/lib/whatsappEmbeddedSignup';

jest.mock('@shopify/polaris', () => ({
  Banner: ({ title, children }) => <div>{title}{children}</div>,
  Button: ({ children, onClick, submit, disabled }) => (
    <button type={submit ? 'submit' : 'button'} onClick={onClick} disabled={disabled}>{children}</button>
  ),
}));

const SHOP = 'test.myshopify.com';
const WA = `/api/whatsapp-cloud/${SHOP}`;
const REDIRECT = 'https://app.shopireachboost.com/whatsapp-connected';
const ES = { appId: '2205743563355364', configId: '29556832653958576', graphVersion: 'v25.0', redirectUri: REDIRECT };
const STATE = 'a'.repeat(32);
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

let popup;
const realOpen = window.open;

beforeEach(() => {
  jest.clearAllMocks();
  apiSend.mockResolvedValue({ connected: true });
  popup = { closed: false };
  window.open = jest.fn(() => popup);
});

afterEach(() => {
  window.open = realOpen;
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

  it("W4b: reads Meta's v5 finish message (messaging_account_ids, is_on_biz_app) and a Business app finish without a number", () => {
    expect(parseSignupMessage(fb, { type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { messaging_account_ids: ['777777'], phone_number_id: '888888', is_on_biz_app: true } }))
      .toEqual({ kind: 'finish', wabaId: '777777', phoneNumberId: '888888', flow: 'business_app' });
    expect(parseSignupMessage(fb, { type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { messaging_account_ids: [], phone_number_id: '888888', is_on_biz_app: false } }))
      .toEqual({ kind: 'finish', wabaId: '', phoneNumberId: '888888', flow: 'cloud' });
    expect(parseSignupMessage(fb, { type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', data: { waba_id: '777777' } }))
      .toEqual({ kind: 'finish', wabaId: '777777', phoneNumberId: '', flow: 'business_app' });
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

describe('sign-in window helpers', () => {
  it("builds Meta's Embedded Signup dialog with our configuration, fixed return page and state", () => {
    const u = new URL(buildSignupUrl({ ...ES, state: STATE }));
    expect(`${u.origin}${u.pathname}`).toBe('https://www.facebook.com/v25.0/dialog/oauth');
    expect(Object.fromEntries(u.searchParams)).toEqual({
      client_id: ES.appId, config_id: ES.configId, response_type: 'code', override_default_response_type: 'true',
      extras: '{"setup":{},"featureType":"whatsapp_business_app_onboarding","sessionInfoVersion":"3"}',
      display: 'popup', redirect_uri: REDIRECT, state: STATE,
    });
  });

  it('W4b: asks Meta for WhatsApp Business app onboarding with session logging', () => {
    const extras = JSON.parse(new URL(buildSignupUrl({ ...ES, state: STATE })).searchParams.get('extras'));
    expect(extras).toEqual({ setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' });
  });

  it('makes a fresh 32-hex state each time', () => {
    const a = newState();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(newState()).not.toBe(a);
  });

  it("reads the return page's query: code, Meta's error, or nothing without a proper state", () => {
    expect(signinReplyFromQuery(`?code=AQB-1&state=${STATE}`)).toEqual({ type: SIGNIN_REPLY, state: STATE, code: 'AQB-1' });
    expect(signinReplyFromQuery(`?error=access_denied&error_reason=user_denied&error_description=Permissions+error&state=${STATE}`))
      .toEqual({ type: SIGNIN_REPLY, state: STATE, error: 'access_denied', reason: 'user_denied', description: 'Permissions error' });
    expect(signinReplyFromQuery('?code=AQB-1')).toBeNull();
    expect(signinReplyFromQuery('?code=AQB-1&state=<script>')).toBeNull();
    expect(signinReplyFromQuery(`?state=${STATE}&error_description=${'x'.repeat(500)}`).description).toHaveLength(200);
  });

  it('accepts a reply only from our own origin with the same state', () => {
    const opts = { expectedOrigin: 'https://app.shopireachboost.com', state: STATE };
    const msg = { type: SIGNIN_REPLY, state: STATE, code: 'AQB-1' };
    expect(parseSigninReply('https://app.shopireachboost.com', msg, opts)).toEqual({ kind: 'code', code: 'AQB-1' });
    expect(parseSigninReply('https://evil.example', msg, opts)).toBeNull();
    expect(parseSigninReply('https://app.shopireachboost.com', { ...msg, state: 'b'.repeat(32) }, opts)).toBeNull();
    expect(parseSigninReply('https://app.shopireachboost.com', JSON.stringify(msg), opts)).toBeNull();
    expect(parseSigninReply('https://app.shopireachboost.com', msg, { ...opts, state: '' })).toBeNull();
    expect(parseSigninReply('https://app.shopireachboost.com', { type: SIGNIN_REPLY, state: STATE, error: 'access_denied' }, opts)).toEqual({ kind: 'cancel' });
    expect(parseSigninReply('https://app.shopireachboost.com', { type: SIGNIN_REPLY, state: STATE, error: 'server_error', description: 'Try later' }, opts))
      .toEqual({ kind: 'error', message: 'Try later' });
  });
});

describe('Connect WhatsApp button', () => {
  const stateOf = (call = 0) => new URL(window.open.mock.calls[call][0]).searchParams.get('state');
  const reply = (data, origin = window.location.origin) => act(async () => {
    window.dispatchEvent(new MessageEvent('message', { origin, data }));
  });
  async function clickConnect(reload = jest.fn().mockResolvedValue()) {
    render(<WhatsAppSettingsCard shop={SHOP} data={NOT_CONNECTED} reload={reload} setData={jest.fn()} />);
    const btn = await screen.findByRole('button', { name: 'Connect WhatsApp' });
    fireEvent.click(btn);
    return { btn, reload };
  }

  it("opens Meta's sign-in window itself, straight from the click", async () => {
    await clickConnect();
    expect(window.open).toHaveBeenCalledWith(expect.any(String), 'srb_wa_signin', 'popup,width=640,height=780');
    const u = new URL(window.open.mock.calls[0][0]);
    expect(u.searchParams.get('redirect_uri')).toBe(REDIRECT);
    expect(u.searchParams.get('config_id')).toBe(ES.configId);
    expect(stateOf()).toMatch(/^[0-9a-f]{32}$/);
  });

  it('sends the code from the return page with the account and number Meta named, then reloads', async () => {
    const { reload } = await clickConnect();
    await act(async () => { window.dispatchEvent(finishMessage()); });
    await reply({ type: SIGNIN_REPLY, state: stateOf(), code: 'AQBx-code' });
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/connect-embedded`, 'POST', {
      code: 'AQBx-code', wabaId: '1920206902685580', phoneNumberId: '1469284262945449', flow: 'cloud',
    }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it('sends the code alone when Meta names no account, so the server reads it', async () => {
    await clickConnect();
    await reply({ type: SIGNIN_REPLY, state: stateOf(), code: 'AQBx-code' });
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/connect-embedded`, 'POST', {
      code: 'AQBx-code', wabaId: '', phoneNumberId: '', flow: 'cloud',
    }), { timeout: 4500 });
    expect(screen.queryByRole('alert')).toBeNull();
  }, 10000);

  it('ignores replies with another state or from another site, and look-alike Meta messages', async () => {
    await clickConnect();
    await reply({ type: SIGNIN_REPLY, state: 'b'.repeat(32), code: 'AQB-other' });
    await reply({ type: SIGNIN_REPLY, state: stateOf(), code: 'AQB-evil' }, 'https://evil.example');
    await act(async () => { window.dispatchEvent(finishMessage('https://evilfacebook.com')); });
    await new Promise((r) => setTimeout(r, 50));
    expect(apiSend).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it("says when the seller cancelled, shows Meta's reason, and the backend's when connecting fails", async () => {
    const { btn, reload } = await clickConnect();
    await reply({ type: SIGNIN_REPLY, state: stateOf(0), error: 'access_denied', reason: 'user_denied' });
    expect(await screen.findByRole('alert')).toHaveTextContent('The WhatsApp setup was closed before the end. Nothing changed.');

    fireEvent.click(btn);
    await reply({ type: SIGNIN_REPLY, state: stateOf(1), error: 'server_error', description: 'Number is already registered' });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Meta stopped the setup: Number is already registered'));

    fireEvent.click(btn);
    await act(async () => { window.dispatchEvent(finishMessage()); });
    apiSend.mockRejectedValueOnce(new Error('This WhatsApp number is already connected to another store.'));
    await reply({ type: SIGNIN_REPLY, state: stateOf(2), code: 'AQBx-code' });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('already connected to another store'));
    expect(reload).toHaveBeenCalled();
  });

  it('says so when the browser blocks the window', async () => {
    window.open = jest.fn(() => null);
    await clickConnect();
    expect(await screen.findByRole('alert')).toHaveTextContent('Your browser blocked the Meta window. Allow pop-ups for this page');
    expect(apiSend).not.toHaveBeenCalled();
  });

  it('notices a window closed without a reply, but still takes a reply that comes late', async () => {
    await clickConnect();
    popup.closed = true;
    expect(await screen.findByRole('alert', {}, { timeout: 3500 })).toHaveTextContent('The WhatsApp setup was closed before the end.');
    await reply({ type: SIGNIN_REPLY, state: stateOf(), code: 'AQBx-late' });
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/connect-embedded`, 'POST', expect.objectContaining({ code: 'AQBx-late' })), { timeout: 4500 });
  }, 12000);

  it('stays off until the server gives the return page', async () => {
    render(<WhatsAppSettingsCard shop={SHOP} data={{ ...NOT_CONNECTED, embeddedSignup: { ...ES, redirectUri: undefined } }} reload={jest.fn()} setData={jest.fn()} />);
    expect(await screen.findByRole('button', { name: 'Connect WhatsApp' })).toBeDisabled();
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
