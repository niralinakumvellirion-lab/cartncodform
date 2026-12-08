/**
 * Phase 34 — first-time sellers see what will appear and one thing to do, not a bare "No … yet".
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { apiGet } from '../../../lib/api';
import EmptyState, { adminHref } from '../app/admin/components/EmptyState';
import ReviewsManage from '../app/admin/screens/ReviewsManage';
import CodOrders from '../app/admin/screens/CodOrders';
import Messages from '../app/admin/screens/Messages';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), useSearchParams: () => new URLSearchParams() }));

const SHOP = 'test.myshopify.com';
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

beforeEach(() => {
  jest.clearAllMocks();
  window.history.replaceState(null, '', `/admin/x?shop=${SHOP}&host=abc&other=1`);
});

describe('EmptyState', () => {
  it('admin links keep shop and host, drop the rest, and keep their own params', () => {
    expect(adminHref('/admin/automation', '?shop=s.myshopify.com&host=h&x=1')).toBe('/admin/automation?shop=s.myshopify.com&host=h');
    expect(adminHref('/admin/discounts?tab=popup', '?shop=s&host=h')).toBe('/admin/discounts?shop=s&host=h&tab=popup');
    expect(adminHref('https://s.myshopify.com', '?shop=s')).toBe('https://s.myshopify.com');
  });

  it('shows the title, the line and one action', () => {
    render(<EmptyState title="Nothing yet" text="Things show up here." action={{ label: 'Do it', href: '/admin/automation' }} />);
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
    expect(screen.getByText('Things show up here.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Do it' })).toHaveAttribute('href', `/admin/automation?shop=${SHOP}&host=abc`);
  });

  it('external actions open a new tab; onClick actions are buttons', () => {
    const onClick = jest.fn();
    const { rerender } = render(<EmptyState title="t" action={{ label: 'Open your store', href: `https://${SHOP}`, external: true }} />);
    expect(screen.getByRole('link', { name: /Open your store/ })).toHaveAttribute('target', '_blank');
    rerender(<EmptyState title="t" action={{ label: 'Review settings', onClick }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Review settings' }));
    expect(onClick).toHaveBeenCalled();
  });
});

describe('screens', () => {
  it('Reviews: guidance and a way to the settings when nothing is waiting', async () => {
    apiGet.mockResolvedValue({ reviews: [], items: [], counts: { pending: 0, approved: 0, hidden: 0, all: 0 }, total: 0 });
    const onOpenSettings = jest.fn();
    render(<ReviewsManage shop={SHOP} onOpenSettings={onOpenSettings} />);
    expect(await screen.findByText('No reviews are waiting for you')).toBeInTheDocument();
    expect(screen.getByText(/When a customer writes a review on a product page/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review settings' }));
    expect(onOpenSettings).toHaveBeenCalled();
  });

  it('COD orders: what shows here and a link to the store', async () => {
    apiGet.mockResolvedValue({ orders: [], total: 0, stats: {} });
    render(<CodOrders shop={SHOP} />);
    expect(await screen.findByText('No COD orders yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open your store/ })).toHaveAttribute('href', `https://${SHOP}`);
  });

  it('Messages: points to Automation when there are none', async () => {
    apiGet.mockResolvedValue({ messages: [], total: 0 });
    render(<Messages shop={SHOP} />);
    expect(await screen.findByText('No messages in this period')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Set up Automation' }).getAttribute('href')).toMatch(/^\/admin\/automation\?shop=/);
  });

  it.each([
    ['app/admin/activity/ActivityScreen.jsx', 'No activity in this period', 'Open your store'],
    ['app/admin/screens/Customers.jsx', 'No customers in this period', 'Set up the popup offer'],
    ['app/admin/screens/Journey.jsx', 'Nobody to act on right now', 'See automatic messages'],
  ])('%s uses EmptyState with guidance and an action', (file, title, action) => {
    const src = read(file);
    expect(src).toMatch(/import EmptyState from '\.\.\/components\/EmptyState'/);
    expect(src).toContain(title);
    expect(src).toContain(action);
  });

  it('Customers subtitle says who is listed', () => {
    const src = read('app/admin/screens/Customers.jsx');
    expect(src).toContain('subtitle="Shoppers who visited, signed up or bought. Anonymous visitors have no email yet."');
    expect(src).not.toContain('All push notification subscribers');
  });
});

describe('Email templates and Queue polish', () => {
  it('Email templates has a title, opens the first template, and the list wraps', () => {
    const src = read('app/admin/screens/EmailTemplates.jsx');
    expect(src).toContain('>Email templates</h1>');
    expect(src).toMatch(/_doSelectTemplate\(templates\[0\]\)/);
    const picker = read('app/admin/screens/emailStudio/TemplatePicker.jsx');
    expect(picker).toContain("gridTemplateColumns: 'repeat(auto-fill");
    expect(picker).not.toMatch(/overflowX: 'auto'/);
    expect(picker).not.toMatch(/#4f46e5/i);
  });

  it('Queue shows festival names in the cell and opens Sent notifications when there are any', () => {
    const src = read('app/admin/queue/QueueScreen.jsx');
    expect(src).toContain('data-testid="festival-name"');
    expect(src).toMatch(/if \(!sentAutoOpened\.current && \(data\.total \|\| 0\) > 0\)/);
    expect(src).toContain('Sent notifications{total > 0');
  });
});
