/**
 * Phase 180 — the setup guide: what do you want from the app, then only the steps for that.
 * Mocks: __mocks__/api.js, Shopify's app.extensions() (which of our blocks are in the theme).
 */
import React, { useState } from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Guide from '../app/admin/guide/Guide';
import { APPS, appsOn, goalsLeft, stepsFor, tourStops } from '../app/admin/guide/guideData';
import { NEW_GUIDE } from './guideFixture';

const SHOP = 'demo.myshopify.com';
let inTheme; // handles of our blocks the theme has
let server; // the guide as the server has it
let account;
let onEnd;

function Host({ start, mode }) {
  const [guide, setGuide] = useState(start);
  return <Guide shop={SHOP} guide={guide} setGuide={setGuide} mode={mode} onEnd={onEnd} />;
}
const flush = async (ms = 0) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
async function open(guide = {}, mode = 'first') {
  server = NEW_GUIDE(guide);
  render(<Host start={server} mode={mode} />);
  await flush();
}
const click = async (name) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); await flush(); };
const heading = () => screen.getByRole('heading', { level: 1 }).textContent.replace(/\s+/g, ' ');
const sent = (part) => apiSend.mock.calls.filter(([url]) => url.includes(part)).map(([, , body]) => body);
const inShopify = async (handle) => { inTheme.push(handle); await flush(2600); };

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  inTheme = [];
  account = { status: 'disconnected' };
  onEnd = jest.fn();
  window.open = jest.fn();
  document.head.innerHTML = '<meta name="shopify-api-key" content="key1">';
  window.shopify = { app: { extensions: async () => [{ handle: 'ccf', type: 'theme_app_extension', activations: ['push-notifications', 'cod-button', 'quantity-tiers', 'product-reviews', 'pincode-checker', 'size-finder'].map((handle) => ({ handle, status: inTheme.includes(handle) ? 'active' : 'available' })) }] } };
  apiGet.mockImplementation(async (url) => (url.includes('/whatsapp-cloud/') ? { available: true, account, embeddedSignup: { appId: '1', configId: '2' } } : {}));
  apiSend.mockImplementation(async (url, method, body) => {
    if (url.endsWith('/goals')) server = { ...server, goals: body.goals, other: body.other, picked: true };
    else if (url.includes('/guide/steps/')) {
      const id = url.split('/').pop();
      server = { ...server, values: { ...server.values, ...body.values }, done: body.finish ? [...new Set([...server.done, id])] : server.done };
    } else if (url.endsWith('/close')) server = { ...server, closed: true };
    return server;
  });
});
afterEach(() => { jest.useRealTimers(); delete window.shopify; });

describe('what do you want from the app', () => {
  test('only the logo and one card; Continue waits for a pick', async () => {
    await open();
    expect(heading()).toBe('What do you want from the app?');
    expect(screen.getAllByRole('checkbox')).toHaveLength(8);
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Get prepaid orders' }));
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  test('"Something else" opens its own line; both are saved', async () => {
    await open();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Take COD orders' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Something else' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Tell us what you need' }), { target: { value: 'Loyalty points' } });
    await click('Continue');
    expect(sent('/goals')).toEqual([{ goals: ['cod'], other: 'Loyalty points', something: true }]);
    expect(heading()).toBe('Switch the app on in your theme.');
  });

  test('Skip closes it for good', async () => {
    await open();
    await click('Skip');
    expect(apiSend).toHaveBeenCalledWith(`/api/onboarding/${SHOP}/guide/close`, 'POST', {});
    expect(onEnd).toHaveBeenCalledWith(false);
  });

  test('a failed save says so and stays', async () => {
    await open();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Build trust' }));
    apiSend.mockRejectedValueOnce(new Error('No connection.'));
    await click('Continue');
    expect(screen.getByRole('alert')).toHaveTextContent('No connection.');
    expect(heading()).toBe('What do you want from the app?');
  });
});

describe('the steps', () => {
  const picked = (goals, over = {}) => ({ goals, picked: true, ...over });

  test('the theme step opens the editor, sees Save by itself and goes on', async () => {
    await open(picked(['cod']));
    await click('Open my theme');
    expect(window.open.mock.calls[0][0]).toContain('activateAppId=key1%2Fpush-notifications');
    expect(screen.getByRole('button', { name: 'Press Save in your theme' })).toBeInTheDocument();
    await inShopify('push-notifications');
    expect(screen.getByRole('status')).toHaveTextContent('The app is on');
    await flush(1800);
    expect(heading()).toBe('Cash on delivery, on your product page.');
    await click('Add the button');
    expect(window.open.mock.calls[1][0]).toContain('addAppBlockId=key1%2Fcod-button');
    await inShopify('cod-button');
    await flush(1800);
    expect(sent('/steps/cod')).toEqual([{ values: {}, finish: true }]);
    expect(server.closed).toBe(true);
    expect(onEnd).toHaveBeenCalledWith(true);
  });

  test('Shopify can’t tell: the seller says they pressed Save', async () => {
    delete window.shopify;
    await open(picked(['back']));
    await click('Open my theme');
    await click('I pressed Save');
    await flush(1800);
    expect(heading()).toBe('Bring back shoppers who left.');
  });

  test('it continues where it was left, and Back does not run ahead', async () => {
    inTheme = ['push-notifications', 'cod-button'];
    await open(picked(['cod', 'back'], { done: ['theme', 'cod'] }));
    expect(heading()).toBe('Bring back shoppers who left.');
    await click('Back');
    expect(heading()).toBe('Cash on delivery, on your product page.');
    await flush(5000);
    expect(heading()).toBe('Cash on delivery, on your product page.');
  });

  test('switches and sliders are saved together; the advance shows only when it is on', async () => {
    inTheme = ['push-notifications', 'cod-button'];
    await open(picked(['fake', 'prepaid'], { done: ['theme', 'cod'] }));
    expect(heading()).toBe('Stop fake orders before you ship.');
    expect(screen.queryByRole('slider')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Ask a small advance' }));
    fireEvent.change(screen.getByRole('slider', { name: /Advance/ }), { target: { value: '149' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Check phones by code' }));
    await click('Next');
    expect(sent('/steps/fake')).toEqual([{ values: { flag: true, otp: false, adv: true, advance: 149 }, finish: true }]);
    expect(heading()).toBe('More orders paid online.');
  });

  test('buying 3 always saves more than buying 2; Later still saves, without finishing the step', async () => {
    inTheme = ['push-notifications'];
    await open(picked(['more', 'back'], { done: ['theme', 'back'] }));
    fireEvent.change(screen.getByRole('slider', { name: /Buy 2/ }), { target: { value: '20' } });
    expect(screen.getByRole('slider', { name: /Buy 3/ })).toHaveValue('21');
    await click('Later');
    expect(sent('/steps/more')).toEqual([{ values: { two: 20, three: 21 }, finish: false }]);
    expect(onEnd).toHaveBeenCalledWith(true);
  });

  test('trust: the delivery date goes on the page before the reviews, which are long', async () => {
    inTheme = ['push-notifications'];
    await open(picked(['trust'], { done: ['theme'] }));
    await click('Add delivery date');
    expect(window.open.mock.calls[0][0]).toContain('addAppBlockId=key1%2Fpincode-checker');
    await inShopify('pincode-checker');
    expect(screen.getByRole('button', { name: 'Add reviews' })).toBeInTheDocument();
  });

  test('trust: one block after the other, and Find my size asks what they sell', async () => {
    inTheme = ['push-notifications', 'product-reviews'];
    await open(picked(['trust'], { done: ['theme'] }));
    expect(screen.getByRole('button', { name: 'Add delivery date' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Delivery date' }));
    expect(screen.getByRole('button', { name: 'Finish' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Find my size' }));
    const kinds = within(screen.getByRole('radiogroup', { name: 'What do you sell?' }));
    expect(kinds.getByRole('radio', { name: 'Clothing' })).toBeChecked();
    fireEvent.click(kinds.getByRole('radio', { name: 'Shoes' }));
    await click('Add Find my size');
    expect(sent('/steps/trust')).toEqual([{ values: { stars: true, pin: false, size: true, sizeType: 'shoes' }, finish: false }]);
  });

  test('an offer the seller set up in another way is left alone', async () => {
    inTheme = ['push-notifications', 'cod-button'];
    await open(picked(['prepaid'], { done: ['theme', 'cod'], own: { prepaid: true, more: false } }));
    expect(screen.getByRole('status')).toHaveTextContent('Your offer is on');
    expect(screen.queryByRole('slider')).toBeNull();
  });

  test('a save the server refuses stays on the step', async () => {
    inTheme = ['push-notifications'];
    await open(picked(['back'], { done: ['theme'] }));
    apiSend.mockRejectedValueOnce(new Error('Could not switch it on.'));
    await click('Finish');
    expect(screen.getByRole('alert')).toHaveTextContent('Could not switch it on.');
    expect(onEnd).not.toHaveBeenCalled();
  });
});

describe('WhatsApp', () => {
  const wa = { goals: ['wa'], picked: true, done: ['theme'] };
  beforeEach(() => { inTheme = ['push-notifications']; });

  test('not connected: Connect or Later; Later leaves the step open', async () => {
    await open(wa);
    expect(screen.getByRole('button', { name: 'Connect WhatsApp' })).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();
    await click('Later');
    expect(sent('/steps/wa')).toEqual([]);
    expect(onEnd).toHaveBeenCalledWith(true);
  });

  test('connected: the two messages, saved at the end', async () => {
    account = { status: 'connected' };
    await open(wa);
    fireEvent.click(screen.getByRole('switch', { name: 'Cart reminder' }));
    await click('Finish');
    expect(sent('/steps/wa')).toEqual([{ values: { order: true, cart: false }, finish: true }]);
  });

  test('Meta still checks the number: go on, the step stays open', async () => {
    account = { status: 'in_review' };
    await open(wa);
    expect(screen.getByRole('status')).toHaveTextContent('Meta is checking your number');
    await click('Finish');
    expect(sent('/steps/wa')).toEqual([]);
  });

  test('the number needs its code: six digits, then Verify', async () => {
    account = { status: 'needs_code', verify: { phone: '+91 •••• 1847', codeSent: true, codeSentAt: null } };
    await open(wa);
    const verify = screen.getByRole('button', { name: 'Verify' });
    expect(verify).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Code' }), { target: { value: '482915' } });
    expect(verify).toBeEnabled();
  });
});

describe('from Home', () => {
  test('one goal: only its step, and Back returns', async () => {
    inTheme = ['push-notifications'];
    await open({ goals: ['cod'], picked: true, closed: true, done: ['theme', 'cod'] }, 'back');
    expect(screen.queryByRole('progressbar')).toBeNull();
    await click('Back');
    expect(onEnd).toHaveBeenCalledWith(false);
  });

  test('adding goals: only the steps that are not done yet', async () => {
    inTheme = ['push-notifications', 'cod-button'];
    await open({ goals: ['cod'], picked: true, closed: true, done: ['theme', 'cod'] }, 'add');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bring shoppers back' }));
    await click('Continue');
    expect(heading()).toBe('Bring back shoppers who left.');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});

describe('what the guide knows', () => {
  test('fake orders and prepaid bring the COD form along; the app itself comes first', () => {
    expect(stepsFor(['prepaid'], { themeOn: false, codOn: false })).toEqual(['theme', 'cod', 'prepaid']);
    expect(stepsFor(['back', 'fake'], { themeOn: true, codOn: true })).toEqual(['fake', 'back']);
  });

  test('21 apps; none is on before the app is on in the theme', () => {
    expect(APPS).toHaveLength(21);
    expect(appsOn(NEW_GUIDE())).toEqual([]);
    expect(appsOn(NEW_GUIDE({ done: ['theme'] }))).toEqual(['fake', 'automation', 'popup', 'reviews']);
  });

  test('goals to add: not the picked ones, nor what already runs', () => {
    const left = goalsLeft(NEW_GUIDE({ goals: ['cod'], status: { prepaid: true, upsell: true } })).map((g) => g.id);
    expect(left).toEqual(['fake', 'back', 'wa', 'trust']);
  });

  test('the walkthrough shows only pages they have a use for', () => {
    expect(tourStops(NEW_GUIDE()).map((s) => s.mark)).toEqual(['results', 'features']);
    expect(tourStops(NEW_GUIDE({ goals: ['fake', 'trust'] })).map((s) => s.mark)).toEqual(['results', 'cod', 'reviews', 'features', 'setup']);
  });
});
