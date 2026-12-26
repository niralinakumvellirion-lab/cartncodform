/**
 * Phase 193: forms are saved in Shopify's own bar at the top of the admin (a rule of "Built for Shopify"), which also
 * keeps the seller on the page while something is not saved. Outside Shopify our own two buttons stand under the form.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { apiGet, apiSend } from '../__mocks__/api';
import { SaveBar, leaveFirst } from '../app/admin/look';
import FakeOrderCheck from '../app/admin/screens/FakeOrderCheck';
import CodHome from '../app/admin/screens/CodHome';

jest.mock('../app/admin/screens/CodOrders', () => () => <div>ORDERS LIST</div>);

const SHOP = 'demo.myshopify.com';

/** Shopify's bar as its docs describe it: the element shows and hides, and leaving waits for ever while it shows. */
class Bar extends HTMLElement {
  show() { this.showing = true; }
  hide() { this.showing = false; }
}
customElements.define('ui-save-bar', Bar);
const bar = () => document.querySelector('ui-save-bar');
const button = (name) => [...bar().querySelectorAll('button')].find((b) => b.textContent === name);
const toast = jest.fn();
const inShopify = () => {
  window.shopify = {
    toast: { show: toast },
    saveBar: { show: jest.fn(), leaveConfirmation: () => (bar() && bar().showing ? new Promise(() => {}) : Promise.resolve()) },
  };
};
beforeEach(() => { toast.mockReset(); apiGet.mockReset(); apiSend.mockReset(); });
afterEach(() => { delete window.shopify; });

const props = (extra = {}) => ({ dirty: false, saving: false, saved: false, error: '', onSave: jest.fn(), onDiscard: jest.fn(), ...extra });

describe('SaveBar', () => {
  it('in Shopify: its bar comes with a change, has Save and Discard, and goes when saved', () => {
    inShopify();
    const p = props();
    const { rerender, container } = render(<SaveBar {...p} />);
    expect(bar().showing).toBe(false);
    rerender(<SaveBar {...p} dirty />);
    expect(bar().showing).toBe(true);
    expect(container.querySelector('.lo-foot')).toBeNull(); // no second Save on the page
    expect(button('Save')).toHaveAttribute('variant', 'primary');
    button('Save').click();
    button('Discard').click();
    expect([p.onSave.mock.calls, p.onDiscard.mock.calls]).toEqual([[[]], [[]]]); // no click event handed on
    rerender(<SaveBar {...p} dirty saving />);
    expect(button('Save')).toBeDisabled();
    expect(button('Save')).toHaveAttribute('loading');
    rerender(<SaveBar {...p} saved />);
    expect(bar().showing).toBe(false);
    expect(toast).toHaveBeenCalledWith('Saved');
  });

  it('in Shopify: what went wrong stays on the page, and nothing says "Saved"', () => {
    inShopify();
    render(<SaveBar {...props({ dirty: true, saved: true, error: 'Could not save. Try again.' })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save. Try again.');
    expect(bar().showing).toBe(true);
    expect(toast).not.toHaveBeenCalled();
  });

  it('a form that can\'t be saved yet: Save is off, Discard is not', () => {
    inShopify();
    render(<SaveBar {...props({ dirty: true, disabled: true })} />);
    expect(button('Save')).toBeDisabled();
    expect(button('Discard')).toBeEnabled();
  });

  it('outside Shopify: our own two buttons, then "Saved."', () => {
    const p = props({ dirty: true });
    const { rerender } = render(<SaveBar {...p} />);
    expect(bar()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(p.onSave).toHaveBeenCalledTimes(1);
    expect(p.onDiscard).toHaveBeenCalledTimes(1);
    rerender(<SaveBar {...p} dirty={false} saved />);
    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('leaving', () => {
  const FAKE = (settings = {}) => ({ settings: { enabled: true, action: 'warn', ...settings }, flagged: [] });
  const answers = () => apiGet.mockImplementation(async (url) => {
    if (url.endsWith('/switch')) return { on: true };
    if (url.startsWith('/api/fake-order-check/')) return FAKE();
    if (url.startsWith('/api/cod-otp/')) return { allowed: true, available: true, channel: 'sms', settings: { enabled: true, mode: 'all', above: 0 } };
    return {};
  });

  it('goes at once outside Shopify and when nothing changed', async () => {
    const go = jest.fn();
    leaveFirst(go);
    expect(go).toHaveBeenCalledTimes(1);
    inShopify();
    render(<SaveBar {...props()} />);
    await act(async () => leaveFirst(go));
    expect(go).toHaveBeenCalledTimes(2);
  });

  it('a tab of the COD page waits while its form is not saved, and opens after Discard', async () => {
    inShopify();
    answers();
    render(<CodHome shop={SHOP} />);
    const tab = (name) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
    const press = async (name) => { await act(async () => { fireEvent.click(tab(name)); }); };
    await act(async () => {});
    await press('Fake order check');
    fireEvent.click(await screen.findByRole('radio', { name: /Block cash on delivery/ }));
    expect(bar().showing).toBe(true);
    await press('Orders');
    expect(tab('Fake order check')).toHaveAttribute('aria-pressed', 'true');
    act(() => button('Discard').click());
    expect(screen.getByRole('radio', { name: /Only warn me/ })).toBeChecked();
    await press('Orders');
    expect(screen.getByText('ORDERS LIST')).toBeInTheDocument();
  });

  it('saving through the bar sends what was picked', async () => {
    inShopify();
    answers();
    apiSend.mockResolvedValue(FAKE({ action: 'block' }));
    render(<FakeOrderCheck shop={SHOP} />);
    fireEvent.click(await screen.findByRole('radio', { name: /Block cash on delivery/ }));
    await act(async () => button('Save').click());
    expect(apiSend).toHaveBeenCalledWith(`/api/fake-order-check/${SHOP}`, 'PUT', { enabled: true, action: 'block' });
    expect(bar().showing).toBe(false);
    expect(toast).toHaveBeenCalledWith('Saved');
  });
});

// A tab may only change what is below it: nothing above the tabs is written for one tab.
it('no page picks its title line or the note above the tabs by the open tab', () => {
  const dir = path.join(__dirname, '../app/admin');
  const files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.jsx'));
  expect(files.length).toBeGreaterThan(50);
  const bad = files.filter((f) => /\b(right|note|beside)=\{(tab|view|at|row)\b\s*(===|!==|\?|&&)/.test(fs.readFileSync(path.join(dir, f), 'utf8')));
  expect(bad).toEqual([]);
});
