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
    expect(matchesQuery(FEATURES.find((f) => f.id === 'otp'), 'whatsapp code')).toBe(true);
    // W6f: true whether the shopper gets the code or sends it
    expect(FEATURES.find((f) => f.id === 'otp').steps.slice(1, 3)).toEqual(['They verify it on WhatsApp, with your own number.', 'Verified: their saved address fills in.']);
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

  test('a list in groups: On/Off from the store, a short line, Manage keeps shop', async () => {
    render(<Features shop={SHOP} search={`shop=${SHOP}&host=abc&id_token=x`} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Features' })).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledWith(`/api/feature-status/${SHOP}`);
    const cod = screen.getByRole('region', { name: 'Cash on delivery' });
    await waitFor(() => expect(cod.querySelector('[data-id="cod"] .ft-pill.is-on')).not.toBeNull());
    expect(cod.querySelector('[data-id="otp"] .ft-pill.is-off')).not.toBeNull();
    expect(within(cod).getByText('A discount for paying online instead of cash.')).toBeInTheDocument();
    expect(within(cod).getByRole('link', { name: 'Manage Prepaid offer' })).toHaveAttribute('href', `/admin/cod?shop=${SHOP}&host=abc&view=prepaid`);
    // Pages with no switch show no On/Off.
    const reports = screen.getByRole('region', { name: 'Customers & reports' });
    expect(reports.querySelector('.ft-pill')).toBeNull();
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('data-sec')).filter(Boolean))
      .toEqual(['cod', 'offers', 'messages', 'widgets', 'reports', 'settings']);
  });

  test('Quick stats count the switches that are on; Most popular opens a preview', async () => {
    render(<Features shop={SHOP} search="" />);
    const stats = screen.getByRole('region', { name: 'Quick stats' });
    await waitFor(() => expect(within(stats).getByText('Turned on').nextSibling).toHaveTextContent('8'));
    expect(within(stats).getByText('Can be turned on').nextSibling).toHaveTextContent('20');
    expect(within(stats).getByText('All features').nextSibling).toHaveTextContent('33');
    const pop = screen.getByRole('region', { name: 'Most popular' });
    fireEvent.click(within(pop).getByRole('button', { name: /WhatsApp/ }));
    expect(screen.getByRole('group', { name: 'WhatsApp preview' })).toBeInTheDocument();
  });

  test('Preview opens under the feature: Next moves the step, the last says Done, Escape closes', async () => {
    render(<Features shop={SHOP} search={`shop=${SHOP}`} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview Cash on delivery' }));
    const dlg = screen.getByRole('group', { name: 'Cash on delivery preview' });
    expect(dlg.closest('[data-id]')).toHaveAttribute('data-id', 'cod');
    const current = () => dlg.querySelector('[aria-current="step"]').textContent;
    expect(current()).toContain('Add the COD button');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Next' }));
    expect(current()).toContain('Shoppers fill a short form');
    fireEvent.click(within(dlg).getByRole('button', { name: /See every COD order/ }));
    expect(within(dlg).queryByRole('button', { name: 'Next' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Manage Cash on delivery' })).toHaveAttribute('href', `/admin/cod?shop=${SHOP}`);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('group', { name: / preview$/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Preview Fake order check' }));
    expect(screen.getByRole('group', { name: 'Fake order check preview' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('group', { name: / preview$/ })).toBeNull();
  });

  test('no status from the server: no On/Off, the page still works', async () => {
    apiGet.mockImplementation((p) => (p.includes('/feature-status/') ? Promise.reject(new Error('x')) : Promise.resolve({ available: false })));
    render(<Features shop={SHOP} search="" />);
    await waitFor(() => expect(apiGet).toHaveBeenCalledTimes(2));
    expect(document.querySelector('.ft-pill')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Preview WhatsApp' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Preview Popup' })).toBeInTheDocument();
  });

  test('no match: empty state, Clear search brings everything back', async () => {
    render(<Features shop={SHOP} search="" />);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search features' }), { target: { value: 'invoice' } });
    expect(screen.getByText('No features match “invoice”')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByRole('region', { name: 'Cash on delivery' })).toBeInTheDocument();
  });
});

describe('smart search (phase 150)', () => {
  const type = (value) => fireEvent.change(screen.getByRole('searchbox', { name: 'Search features' }), { target: { value } });
  const rows = () => [...document.querySelectorAll('[data-sec="results"] [data-id]')].map((r) => r.getAttribute('data-id'));

  test('a misspelt name says what it searched for; a problem lists what helps, best first; clearing brings the groups back', () => {
    render(<Features shop={SHOP} search="" />);
    type('reveiw');
    expect(rows()[0]).toBe('reviews');
    expect(screen.getByRole('status')).toHaveTextContent('Showing results for review');
    type('customers refuse parcel');
    expect(screen.getByRole('region', { name: 'Features that can help' })).toBeInTheDocument();
    expect(rows()[0]).toBe('fake');
    expect(screen.queryByRole('region', { name: 'Cash on delivery' })).toBeNull();
    type('');
    expect(screen.getByRole('region', { name: 'Cash on delivery' })).toBeInTheDocument();
  });

  test('one letter marks the letter in the name; no match offers problems to tap', () => {
    render(<Features shop={SHOP} search="" />);
    type('s');
    expect(screen.getByRole('region', { name: 'Features with “S”' })).toBeInTheDocument();
    expect(document.querySelector('[data-id="sticky"] mark')).toHaveTextContent('S');
    type('zzzz');
    fireEvent.click(screen.getByRole('button', { name: 'Out of stock' }));
    expect(rows()[0]).toBe('bis');
  });
});

describe('preview under the feature (phase 154)', () => {
  const item = (id) => document.querySelector(`.ft-main-col [data-id="${id}"]`);
  const click = (name) => fireEvent.click(screen.getByRole('button', { name: `Preview ${name}` }));

  test('the others stay in the list, lightly shaded; one preview at a time; clicking again closes it', () => {
    render(<Features shop={SHOP} search="" />);
    const before = document.querySelectorAll('.ft-item').length;
    click('Popup');
    expect(document.querySelectorAll('.ft-item')).toHaveLength(before);
    expect(document.querySelectorAll('.ft-item.is-dim')).toHaveLength(before - 1);
    expect(item('popup')).toHaveClass('is-open');
    expect(screen.getByRole('button', { name: 'Preview Popup' })).toHaveAttribute('aria-expanded', 'true');
    click('Play & win');
    expect(document.querySelectorAll('.ft-panel')).toHaveLength(1);
    expect(item('playwin').querySelector('.ft-panel')).not.toBeNull();
    click('Play & win');
    expect(document.querySelector('.ft-panel')).toBeNull();
    expect(document.querySelector('.is-dim')).toBeNull();
  });

  test('closing from inside returns to the row; a search that hides it removes the shade; Most popular brings it back', () => {
    render(<Features shop={SHOP} search="" />);
    click('Popup');
    const x = screen.getByRole('button', { name: 'Close preview' });
    x.focus();
    fireEvent.click(x);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Preview Popup' }));
    click('Popup');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search features' }), { target: { value: 'birthday gift' } });
    expect(document.querySelector('.is-dim')).toBeNull();
    fireEvent.click(within(screen.getByRole('region', { name: 'Most popular' })).getByRole('button', { name: /Upsell offers/ }));
    expect(screen.getByRole('searchbox', { name: 'Search features' })).toHaveValue('');
    expect(item('upsell').querySelector('.ft-panel')).not.toBeNull();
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
