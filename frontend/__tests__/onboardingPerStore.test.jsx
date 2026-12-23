/**
 * Setup kept per store on the server (not in the browser): /admin opens the Dashboard, and the dashboard's setup
 * card. The first visit itself: dashboardHome.test.jsx. Mocks: __mocks__/api.js, next/navigation.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';

const replace = jest.fn();
let params = new URLSearchParams('shop=demo.myshopify.com&host=abc');
// Polaris needs window.matchMedia (missing in jsdom); its wrapper is not what is tested here.
jest.mock('@shopify/polaris', () => ({ AppProvider: ({ children }) => children }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: jest.fn() }),
  useSearchParams: () => params,
}));

import AdminHome from '../app/admin/page';
import SetupGuideCard from '../app/admin/components/SetupGuideCard';

const SHOP = 'demo.myshopify.com';
const STEPS = (over = {}) => ({ embed: false, voice: false, signals: false, storefront: false, ...over });
const state = (over = {}) => ({ steps: STEPS(), doneCount: 0, total: 4, completed: false, ...over });

beforeEach(() => {
  jest.clearAllMocks();
  params = new URLSearchParams(`shop=${SHOP}&host=abc`);
  window.history.pushState({}, '', `/admin?shop=${SHOP}&host=abc`);
  window.open = jest.fn();
  apiSend.mockResolvedValue(state());
});

describe('/admin', () => {
  it('opens the Dashboard at once, shop and host kept (a new store is welcomed there)', async () => {
    render(<AdminHome />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/admin/dashboard?shop=${SHOP}&host=abc`));
    expect(apiGet).not.toHaveBeenCalled();
  });
});

describe('dashboard Setup guide card', () => {
  it('shown while the storefront step is not done; opens the editor with the embed on; "I\'ve turned it on" hides it', async () => {
    apiGet.mockResolvedValue(state());
    render(<SetupGuideCard shop={SHOP} />);
    expect(await screen.findByRole('heading', { name: 'Turn on the storefront block' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Turn on in theme editor/ }));
    expect(window.open.mock.calls[0][0]).toContain(`https://${SHOP}/admin/themes/current/editor?context=apps`);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: "I've turned it on" })); });
    expect(apiSend).toHaveBeenCalledWith(`/api/onboarding/${SHOP}/steps/embed`, 'PUT', { done: true });
    expect(screen.queryByRole('heading', { name: 'Turn on the storefront block' })).not.toBeInTheDocument();
  });

  it('hidden once the step is done, or when the state cannot be loaded', async () => {
    apiGet.mockResolvedValue(state({ steps: STEPS({ embed: true }) }));
    const { container, unmount } = render(<SetupGuideCard shop={SHOP} />);
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();
    apiGet.mockRejectedValue(new Error('down'));
    const second = render(<SetupGuideCard shop={SHOP} />);
    await waitFor(() => expect(apiGet).toHaveBeenCalledTimes(2));
    expect(second.container).toBeEmptyDOMElement();
  });

  it('a failed save keeps the card and says so', async () => {
    apiGet.mockResolvedValue(state());
    apiSend.mockRejectedValueOnce(new Error('down'));
    render(<SetupGuideCard shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: "I've turned it on" }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
    expect(screen.getByRole('heading', { name: 'Turn on the storefront block' })).toBeInTheDocument();
  });

  it('is on the dashboard', () => {
    const src = fs.readFileSync(path.join(__dirname, '../app/admin/dashboard/DashboardHome.jsx'), 'utf8');
    expect(src).toContain("import SetupGuideCard from '../components/SetupGuideCard';");
    expect(src).toContain('<SetupGuideCard shop={shop} />');
  });
});
