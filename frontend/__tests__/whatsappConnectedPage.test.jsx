/**
 * Phase W4: the return page of Meta's Connect WhatsApp sign-in window (app/whatsapp-connected). It hands
 * the code to the WhatsApp page that opened it, for our own origin only, and wipes the code from the URL.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import SigninReply from '../app/whatsapp-connected/SigninReply';

const STATE = 'c'.repeat(32);
const realClose = window.close;

beforeEach(() => {
  window.close = jest.fn();
});

afterEach(() => {
  delete window.opener;
  window.close = realClose;
  window.history.replaceState(null, '', '/');
});

function openWith(search, opener) {
  window.history.replaceState(null, '', `/whatsapp-connected${search}`);
  Object.defineProperty(window, 'opener', { configurable: true, writable: true, value: opener });
}

it('hands the code to the opening WhatsApp page on our own origin, wipes it from the URL and closes', async () => {
  const opener = { postMessage: jest.fn() };
  openWith(`?code=AQBx-code&state=${STATE}`, opener);
  render(<SigninReply />);
  expect(await screen.findByText('Done. You can close this window.')).toBeInTheDocument();
  expect(opener.postMessage).toHaveBeenCalledWith({ type: 'SRB_WA_SIGNIN', state: STATE, code: 'AQBx-code' }, window.location.origin);
  expect(window.location.search).toBe('');
  expect(window.close).toHaveBeenCalled();
});

it("passes Meta's refusal on too", async () => {
  const opener = { postMessage: jest.fn() };
  openWith(`?error=access_denied&error_reason=user_denied&state=${STATE}`, opener);
  render(<SigninReply />);
  await screen.findByText('Done. You can close this window.');
  expect(opener.postMessage.mock.calls[0][0]).toMatchObject({ state: STATE, error: 'access_denied', reason: 'user_denied' });
});

it('says to start again when the admin window is gone', async () => {
  openWith(`?code=AQBx-code&state=${STATE}`, null);
  render(<SigninReply />);
  expect(await screen.findByText(/could not reach your Shopify admin/)).toBeInTheDocument();
  expect(window.location.search).toBe('');
  expect(window.close).not.toHaveBeenCalled();
});

it('does nothing for an address without a proper state', async () => {
  const opener = { postMessage: jest.fn() };
  openWith('?code=AQBx-code', opener);
  render(<SigninReply />);
  expect(await screen.findByText(/only works from the Connect WhatsApp button/)).toBeInTheDocument();
  expect(opener.postMessage).not.toHaveBeenCalled();
});
