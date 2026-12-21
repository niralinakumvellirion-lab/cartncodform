/**
 * Phase 78 — Built for Shopify quick fixes: nav without a duplicate Dashboard item, App Bridge in <head>,
 * setup guide that checks the storefront embed itself.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import { embedActiveFrom, readEmbedActive } from '../app/admin/lib/embedStatus';

jest.mock('../app/admin/lib/onboardingApi', () => ({
  getOnboarding: jest.fn(() => Promise.resolve({ steps: { embed: false } })),
  saveOnboardingStep: jest.fn(() => Promise.resolve({})),
}));
jest.mock('../lib/themeEditor', () => ({ activateEmbedUrl: () => 'https://example.test/editor' }));
const onboarding = require('../app/admin/lib/onboardingApi');
const SetupGuideCard = require('../app/admin/components/SetupGuideCard').default;

const root = (p) => path.join(__dirname, '..', p);
function walk(d, out = []) {
  for (const n of fs.readdirSync(d)) {
    const p = path.join(d, n);
    if (fs.statSync(p).isDirectory()) walk(p, out); else if (n === 'page.js') out.push(p);
  }
  return out;
}

describe('4.1.4 nav menu', () => {
  it('no admin page lists a separate "Dashboard" item next to Home', () => {
    const bad = walk(root('app/admin')).filter((f) => />Dashboard<\/a>/.test(fs.readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});

describe('3.1.1 App Bridge in <head>', () => {
  it('root layout renders AdminHead inside <head>; AdminHead has the plain (sync) App Bridge script', () => {
    // AdminHead alone in <head>; it takes the store's App Bridge key (early-access stores, phase 84a)
    expect(fs.readFileSync(root('app/layout.js'), 'utf8')).toMatch(/<head>\s*<AdminHead(\s+\w+=\{\w+\})*\s*\/>\s*<\/head>/);
    const head = fs.readFileSync(root('app/components/AdminHead.js'), 'utf8');
    expect(head).toContain('<script src="https://cdn.shopify.com/shopifycloud/app-bridge.js" />');
    expect(head).toContain("segment !== 'admin'");
    expect(fs.readFileSync(root('app/admin/layout.js'), 'utf8')).not.toContain('app-bridge.js');
  });
});

describe('4.2.3 embed status from app.extensions()', () => {
  const ext = (activations, status = 'active') => [{ handle: 'cartncodform-push', type: 'theme_app_extension', status, activations }];
  it('reads on / off / unknown', () => {
    expect(embedActiveFrom(ext([{ handle: 'push-notifications', target: 'body' }]))).toBe(true);
    expect(embedActiveFrom(ext([{ handle: 'size-finder', target: 'section' }]))).toBe(false);
    expect(embedActiveFrom(ext([], 'available'))).toBe(false);
    expect(embedActiveFrom([])).toBeNull();
    expect(embedActiveFrom(undefined)).toBeNull();
  });
  it('readEmbedActive: null without App Bridge or on an error', async () => {
    expect(await readEmbedActive({})).toBeNull();
    expect(await readEmbedActive({ shopify: { app: { extensions: () => Promise.reject(new Error('x')) } } })).toBeNull();
  });

  afterEach(() => { delete window.shopify; });

  it('setup card hides itself and records the step when the embed is on', async () => {
    window.shopify = { app: { extensions: () => Promise.resolve(ext([{ handle: 'push-notifications', target: 'body' }])) } };
    const { container } = render(<SetupGuideCard shop="demo.myshopify.com" />);
    await waitFor(() => expect(onboarding.saveOnboardingStep).toHaveBeenCalledWith('demo.myshopify.com', 'embed', true));
    expect(container.textContent).not.toMatch(/Turn on the storefront block/);
  });

  it('embed off or unknown → the card and the manual button stay', async () => {
    onboarding.saveOnboardingStep.mockClear();
    window.shopify = { app: { extensions: () => Promise.resolve(ext([])) } };
    render(<SetupGuideCard shop="demo.myshopify.com" />);
    expect(await screen.findByText('Turn on the storefront block')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: "I've turned it on" })).toBeInTheDocument();
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(onboarding.saveOnboardingStep).not.toHaveBeenCalled();
  });
});
