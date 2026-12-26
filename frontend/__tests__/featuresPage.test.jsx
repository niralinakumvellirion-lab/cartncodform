/**
 * Phase F1 — Features page: every feature with a picture, How it works and an Open link. Most popular first
 * (approved order), then the menu groups; a feature shows once; WhatsApp only when sending is on for the store.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, fireEvent, within, act } from '@testing-library/react';
import { apiGet } from '../../../lib/api';
import Features from '../app/admin/screens/Features';
import { FEATURES, POPULAR, featureSections, listGroups, matchesQuery, FEATURE_GROUPS, DESC, LIST_GROUPS, SWITCH_IDS } from '../app/admin/components/featureCatalog';
import { V, S, VISUAL_CSS } from '../app/admin/components/featureVisuals';
import { initialView } from '../app/admin/screens/CodHome';
import { NAV_GROUPS } from '../app/admin/components/navGroups';

jest.mock('@shopify/app-bridge-react', () => ({ NavMenu: () => null }));

const SHOP = 'test.myshopify.com';
const ADMIN = path.join(__dirname, '../app/admin');
const ids = (sec) => sec.items.map((f) => f.id);

beforeEach(() => {
  jest.clearAllMocks();
  window.history.replaceState(null, '', `/admin/features?shop=${SHOP}`);
  apiGet.mockResolvedValue({ available: true });
});

describe('catalog', () => {
  test('list: every feature once, with a short line; switches match the backend', () => {
    const ids = LIST_GROUPS.flatMap((g) => g.ids);
    expect(ids.sort()).toEqual(FEATURES.map((f) => f.id).sort());
    FEATURES.forEach((f) => expect(DESC[f.id]).toMatch(/\.$/));
    const back = fs.readFileSync(path.join(__dirname, '../../backend/utils/featureStatus.js'), 'utf8');
    const list = back.match(/SWITCH_IDS = \[([^\]]*)\]/)[1].match(/'([a-z]+)'/g).map((x) => x.slice(1, -1));
    expect([...SWITCH_IDS].sort()).toEqual(list.sort());
  });

  test('33 features, unique ids, each in a menu group with 2–4 steps', () => {
    expect(FEATURES).toHaveLength(33);
    expect(new Set(FEATURES.map((f) => f.id)).size).toBe(33);
    const groups = FEATURE_GROUPS.map((g) => g[0]);
    FEATURES.forEach((f) => {
      expect(groups).toContain(f.g);
      expect(f.steps.length).toBeGreaterThanOrEqual(2);
      expect(f.steps.length).toBeLessThanOrEqual(4);
    });
  });

  test('every Open link goes to a screen that exists, and COD / Discounts parts open directly', () => {
    FEATURES.forEach((f) => {
      const p = f.to.split('?')[0].replace(/^\/admin\//, '');
      expect(fs.existsSync(path.join(ADMIN, p, 'page.js'))).toBe(true);
    });
    const to = Object.fromEntries(FEATURES.map((f) => [f.id, f.to]));
    expect(to.prepaid).toBe('/admin/cod?view=prepaid');
    expect(to.fake).toBe('/admin/cod?view=fake');
    expect(to.upsell).toBe('/admin/discounts?tab=tiers');
    expect(to.priceeditor).toBe('/admin/discounts?tab=prices');
  });

  test('every feature has a picture; step pictures match the step count', () => {
    FEATURES.forEach((f) => expect(typeof V[f.id]).toBe('function'));
    Object.keys(S).forEach((id) => expect(S[id]).toHaveLength(FEATURES.find((f) => f.id === id).steps.length));
  });

  test('Most popular: the approved six, in order, then the groups; nothing twice', () => {
    expect(POPULAR).toEqual(['cod', 'whatsapp', 'automation', 'prepaid', 'fake', 'upsell']);
    const secs = featureSections({ whatsappAvailable: true });
    expect(secs[0]).toMatchObject({ key: 'popular', label: 'Most popular' });
    expect(ids(secs[0])).toEqual(POPULAR);
    expect(secs.slice(1).map((s) => s.label)).toEqual(FEATURE_GROUPS.map((g) => g[1]));
    const all = secs.flatMap(ids);
    expect(all).toHaveLength(33);
    expect(new Set(all).size).toBe(33);
    // New first inside a group.
    expect(ids(secs.find((s) => s.key === 'orders'))[0]).toBe('otp');
  });

  test('WhatsApp only when sending is on for the store', () => {
    const off = featureSections({ whatsappAvailable: false });
    expect(off.flatMap(ids)).not.toContain('whatsapp');
    expect(off.flatMap(ids)).not.toContain('otp'); // its code goes on WhatsApp (phase 129)
    const sub = (whatsappAvailable) => listGroups({ whatsappAvailable }).find((g) => g.key === 'messages').sub;
    expect(sub(true)).toBe('Bring shoppers back with push, email and WhatsApp');
    expect(sub(false)).toBe('Bring shoppers back with push and email');
    expect(ids(off[0])).toEqual(['cod', 'automation', 'prepaid', 'fake', 'upsell']);
  });

  test('search matches name, steps or group; no Most popular while searching', () => {
    expect(matchesQuery(FEATURES.find((f) => f.id === 'otp'), 'sms code')).toBe(true);
    expect(FEATURES.find((f) => f.id === 'otp').steps.slice(1, 3)).toEqual(['They type the code we send by SMS.', 'Verified: their saved address fills in.']);
    const secs = featureSections({ q: 'whatsapp', whatsappAvailable: true });
    expect(secs.map((s) => s.key)).not.toContain('popular');
    expect(secs.flatMap(ids)).toContain('whatsapp');
    expect(featureSections({ q: 'invoice' })).toEqual([]);
  });
});

describe('page', () => {
  const STATUS = { cod: true, otp: false, prepaid: true, partial: false, fake: true, upsell: true, popupoffer: false, birthday: false,
    whatsapp: false, automation: true, popup: true, playwin: false, sticky: false, size: false, bis: true, pricedrop: false, reviews: true };
  beforeEach(() => {
    apiGet.mockImplementation((p) => Promise.resolve(p.includes('/feature-status/') ? { status: STATUS } : { available: true }));
  });

  const tab = (name) => fireEvent.click(within(screen.getByRole('group', { name: 'Features' })).getByRole('button', { name }));
  const row = (id) => document.querySelector(`[data-id="${id}"]`);

  test('Most popular first, then a tab per group: On/Off from the store, a short line, Manage keeps shop', async () => {
    render(<Features shop={SHOP} search={`shop=${SHOP}&host=abc&id_token=x`} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Features' })).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledWith(`/api/feature-status/${SHOP}`);
    await waitFor(() => expect(row('whatsapp')).not.toBeNull());
    expect([...document.querySelectorAll('[data-sec="popular"] [data-id]')].map((r) => r.dataset.id)).toEqual(POPULAR);
    await waitFor(() => expect(row('cod')).toHaveTextContent('On'));
    expect(screen.getByText('8 of 20 turned on')).toBeInTheDocument();
    expect([...document.querySelectorAll('.lo-tb')].map((t) => t.textContent))
      .toEqual(['Most popular', 'Cash on delivery', 'Offers', 'Messages', 'Store widgets', 'Customers', 'Settings']);
    tab('Cash on delivery');
    expect(row('otp').querySelector('.lo-ch')).toHaveTextContent('Off');
    expect(screen.getByText('A discount for paying online instead of cash.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage Prepaid offer' })).toHaveAttribute('href', `/admin/cod?shop=${SHOP}&host=abc&view=prepaid`);
    // Pages with no switch show no On/Off.
    tab('Customers');
    expect(document.querySelectorAll('[data-sec="reports"] [data-id]')).toHaveLength(4);
    expect(document.querySelector('[data-sec="reports"] .lo-ch')).toBeNull();
  });

  test('the first feature plays at once; another one, a step and another tab move it', () => {
    render(<Features shop={SHOP} search={`shop=${SHOP}`} />);
    const now = () => document.querySelector('[aria-current="step"]').textContent;
    expect(screen.getByRole('group', { name: 'Cash on delivery preview' })).toBeInTheDocument();
    expect(now()).toContain('Add the COD button');
    fireEvent.click(screen.getByRole('button', { name: /See every COD order/ }));
    expect(now()).toContain('See every COD order');
    fireEvent.click(screen.getByRole('button', { name: 'Preview Fake order check' }));
    expect(screen.getByRole('group', { name: 'Fake order check preview' })).toBeInTheDocument();
    expect(now()).toContain('Tap Parcel refused');
    expect(row('fake')).toHaveClass('is-now');
    expect(row('cod')).not.toHaveClass('is-now');
    tab('Store widgets');
    expect(screen.getByRole('group', { name: 'Popup preview' })).toBeInTheDocument();
  });

  test('on a phone nothing plays until a feature is tapped; it opens in a window', () => {
    window.matchMedia = () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} });
    try {
      render(<Features shop={SHOP} search="" />);
      expect(screen.queryByRole('group', { name: / preview$/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Preview Fake order check' }));
      expect(within(screen.getByRole('dialog', { name: 'Fake order check' })).getByRole('group', { name: 'Fake order check preview' })).toBeInTheDocument();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
    } finally {
      delete window.matchMedia;
    }
  });

  test('no status from the server: no On/Off, the page still works', async () => {
    apiGet.mockImplementation((p) => (p.includes('/feature-status/') ? Promise.reject(new Error('x')) : Promise.resolve({ available: false })));
    render(<Features shop={SHOP} search="" />);
    await waitFor(() => expect(apiGet).toHaveBeenCalledTimes(2));
    expect(document.querySelector('.lo-ch')).toBeNull();
    expect(screen.queryByText(/turned on/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Preview WhatsApp' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Preview Automation' })).toBeInTheDocument();
  });

  test('no match: empty state, Clear search brings everything back', async () => {
    render(<Features shop={SHOP} search="" />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search features' }), { target: { value: 'invoice' } });
    expect(screen.getByText('No features match “invoice”')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(document.querySelector('[data-sec="popular"]')).not.toBeNull();
  });
});

describe('smart search (phase 150)', () => {
  const type = (value) => fireEvent.change(screen.getByRole('searchbox', { name: 'Search features' }), { target: { value } });
  const rows = () => [...document.querySelectorAll('[data-sec="results"] [data-id]')].map((r) => r.getAttribute('data-id'));

  test('a misspelt name says what it searched for; a problem lists what helps, best first; clearing brings the tab back', () => {
    render(<Features shop={SHOP} search="" />);
    type('reveiw');
    expect(rows()[0]).toBe('reviews');
    expect(screen.getByRole('status')).toHaveTextContent('Showing results for review');
    type('customers refuse parcel');
    expect(screen.getByRole('status')).toHaveTextContent('Features that can help');
    expect(rows()[0]).toBe('fake');
    expect(screen.getByRole('group', { name: 'Fake order check preview' })).toBeInTheDocument();
    expect(document.querySelector('.lo-tb.on')).toBeNull();
    type('');
    expect(document.querySelector('[data-sec="popular"]')).not.toBeNull();
    type('customers refuse parcel');
    fireEvent.click(screen.getByRole('button', { name: 'Offers' })); // a tab ends the search
    expect(screen.getByRole('searchbox', { name: 'Search features' })).toHaveValue('');
    expect(document.querySelector('[data-sec="offers"]')).not.toBeNull();
  });

  test('one letter marks the letter in the name; no match offers problems to tap', () => {
    render(<Features shop={SHOP} search="" />);
    type('s');
    expect(screen.getByRole('status')).toHaveTextContent('Features with “S”');
    expect(document.querySelector('[data-id="sticky"] mark')).toHaveTextContent('S');
    type('zzzz');
    fireEvent.click(screen.getByRole('button', { name: 'Out of stock' }));
    expect(rows()[0]).toBe('bis');
  });
});

describe('around the page', () => {
  test('Features is first in the menu after Home, with no tab bar', () => {
    expect(NAV_GROUPS.map((g) => g.id).slice(0, 2)).toEqual(['home', 'features']);
    expect(NAV_GROUPS.find((g) => g.id === 'features').tabs).toEqual([['/admin/features', 'Features']]);
  });

  test('COD opens a part from the link (?view=), anything else opens the COD home', () => {
    window.history.replaceState(null, '', `/admin/cod?shop=${SHOP}&view=otp`);
    expect(initialView()).toBe('otp');
    window.history.replaceState(null, '', `/admin/cod?shop=${SHOP}&view=orders`);
    expect(initialView()).toBe('home');
  });

  test('picture CSS is scoped to the page and its keyframes are prefixed', () => {
    const rules = VISUAL_CSS.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
      .replace(/@media[^{]+\{/g, '').split('}').map((r) => r.split('{')[0].trim()).filter(Boolean);
    rules.forEach((sel) => sel.split(',').forEach((s) => expect(s.trim()).toMatch(/^\.ccf-ft /)));
    expect((VISUAL_CSS.match(/@keyframes (?!ccfft-)/g) || [])).toEqual([]);
  });
});
