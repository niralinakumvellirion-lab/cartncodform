/**
 * PlanGate (phase 161): a store without a plan sees the plan screen instead of the app until Shopify confirms the
 * plan; every other store goes straight in, with a banner while a limit is reached. Mocks: __mocks__/api.js (apiGet).
 */
import React, { useEffect } from 'react';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import PlanGate, { limitMessage, CHECK_TIMEOUT_MS, CONFIRM_EVERY_MS, CONFIRM_TRIES } from '../app/admin/components/PlanGate';

// The router answers with the address it was sent to, like Next.js after a replace().
const mockNav = { path: '/admin/dashboard', replace: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: (to) => mockNav.replace(to) }), usePathname: () => mockNav.path }));

const SHOP = 'gate.myshopify.com';
const SHOPIFY = 'https://admin.shopify.com/store/gate/charges/cartncod-form/pricing_plans';
const OFFER = { id: 'all-in-one', name: 'All-in-one', price: 21.5, limits: { codOrders: null, subscribers: null, messages: null, emails: 10000 }, aiCopy: true, prepaidOffer: true, prioritySupport: true };

const paid = (over = {}) => ({ tier: 'all-in-one', plan: OFFER, reached: [], needsPlanChoice: false, offer: OFFER, upgradeUrl: SHOPIFY, ...over });
const noPlan = (over = {}) => paid({ tier: 'none', plan: { id: 'none', name: 'No plan' }, needsPlanChoice: true, ...over });
const oldFree = (over = {}) => paid({ tier: 'free', plan: { id: 'free', name: 'Free' }, ...over });

const appBox = () => screen.getByText('APP CONTENT').parentElement;
const planScreen = () => screen.findByRole('heading', { name: 'All-in-one' });
const at = (path) => { mockNav.path = path.split('?')[0]; window.history.pushState({}, '', path); };

let loads = 0;
function Page() {
  useEffect(() => { loads += 1; }, []);
  return <div>APP CONTENT</div>;
}
const renderGate = () => render(<PlanGate><Page /></PlanGate>);

beforeEach(() => {
  jest.clearAllMocks();
  apiGet.mockReset();
  loads = 0;
  window.open = jest.fn();
  at(`/admin/dashboard?shop=${SHOP}&host=abc`);
});
afterEach(() => jest.useRealTimers());

describe('a store with a plan', () => {
  it.each([['All-in-one', paid()], ['an older Free plan', oldFree()]])('%s: the app shows, with no banner', async (_what, answer) => {
    apiGet.mockResolvedValue(answer);
    renderGate();
    await waitFor(() => expect(appBox()).not.toHaveStyle({ visibility: 'hidden' }));
    expect(apiGet).toHaveBeenCalledWith(`/api/billing/${SHOP}/usage`);
    expect(screen.queryByRole('status')).toBeNull();
    expect(loads).toBe(1);
  });

  it('the page loads during the check but stays hidden, so it never flashes before the plan screen', async () => {
    let answer;
    apiGet.mockReturnValue(new Promise((r) => { answer = r; }));
    renderGate();
    expect(appBox()).toHaveStyle({ visibility: 'hidden' });
    await act(async () => { answer(paid()); });
    expect(appBox()).not.toHaveStyle({ visibility: 'hidden' });
  });

  it('a slow or failed check never blocks the app', async () => {
    jest.useFakeTimers();
    apiGet.mockReturnValue(new Promise(() => {}));
    const { unmount } = renderGate();
    act(() => { jest.advanceTimersByTime(CHECK_TIMEOUT_MS); });
    expect(appBox()).not.toHaveStyle({ visibility: 'hidden' });
    unmount();
    jest.useRealTimers();
    apiGet.mockRejectedValue(new Error('network'));
    renderGate();
    await waitFor(() => expect(appBox()).not.toHaveStyle({ visibility: 'hidden' }));
  });

  it('a reached limit shows a banner that links to the plan (keeping shop and host)', async () => {
    apiGet.mockResolvedValue(paid({ reached: ['emails'] }));
    renderGate();
    expect(await screen.findByRole('status')).toHaveTextContent('You have reached a limit of the All-in-one plan: emails to your customers are paused.');
    expect(screen.getByRole('link', { name: 'See plan' })).toHaveAttribute('href', `/admin/plans?shop=${SHOP}&host=abc`);
  });

  it('no banner on the Plans page, which shows the same itself', async () => {
    at(`/admin/plans?shop=${SHOP}`);
    apiGet.mockResolvedValue(paid({ reached: ['emails'] }));
    renderGate();
    expect(await screen.findByText('APP CONTENT')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
    expect(mockNav.replace).not.toHaveBeenCalled();
  });

  it('an older server without the plan offer never blocks the app', async () => {
    apiGet.mockResolvedValue({ needsPlanChoice: true, plans: [{ id: 'free' }] });
    renderGate();
    await waitFor(() => expect(appBox()).not.toHaveStyle({ visibility: 'hidden' }));
  });
});

describe('a store without a plan', () => {
  it.each(['/admin/dashboard', '/admin/plans'])('%s: only the plan screen: logo, name, price, features, one button', async (path) => {
    at(`${path}?shop=${SHOP}`);
    apiGet.mockResolvedValue(noPlan());
    renderGate();
    await planScreen();
    expect(screen.queryByText('APP CONTENT')).toBeNull();
    expect(screen.getByRole('img', { name: 'ShopiReachBoost AI' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent('$21.50/month');
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual(['Every app included', 'Unlimited COD orders', 'Unlimited push subscribers', 'Unlimited automated messages', '10,000 emails / month', 'Priority support']);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('main').textContent).not.toMatch(/Free\b|Starter|Growth|popular|Upgrade|UPI|bank/);
  });

  it('the button opens Shopify\'s plan page in the top window; coming back without a plan, it works again', async () => {
    apiGet.mockResolvedValue(noPlan());
    renderGate();
    fireEvent.click(await screen.findByRole('button', { name: 'Start plan' }));
    expect(window.open).toHaveBeenCalledWith(SHOPIFY, '_top');
    expect(screen.getByRole('button', { name: 'Opening Shopify…' })).toBeDisabled();
    await act(async () => { window.dispatchEvent(new Event('pageshow')); });
    expect(screen.getByRole('button', { name: 'Start plan' })).toBeEnabled();
    expect(apiSend).not.toHaveBeenCalled();
  });

  it('no free trial is promised (phase 164)', async () => {
    apiGet.mockResolvedValue(noPlan());
    renderGate();
    expect(await screen.findByRole('button', { name: 'Start plan' })).toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveTextContent(/trial/i);
  });

  it('shown again after Shopify confirmed the plan → the app opens and says so once', async () => {
    apiGet.mockResolvedValueOnce(noPlan());
    renderGate();
    await planScreen();
    apiGet.mockResolvedValueOnce(paid());
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(apiGet).toHaveBeenLastCalledWith(`/api/billing/${SHOP}/usage?refresh=1`);
    expect(await screen.findByText('APP CONTENT')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Your All-in-one plan is active.');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('a failed check keeps the plan screen usable', async () => {
    apiGet.mockResolvedValueOnce(noPlan()).mockRejectedValue(new Error('down'));
    renderGate();
    await planScreen();
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(screen.getByRole('button', { name: 'Start plan' })).toBeEnabled();
  });
});

describe('back from Shopify\'s plan page', () => {
  it.each(['plan_handle=all-in-one', 'charge_id=9'])('%s: asks Shopify first, then loads the page', async (param) => {
    at(`/admin/dashboard?shop=${SHOP}&${param}`);
    let answer;
    apiGet.mockReturnValue(new Promise((r) => { answer = r; }));
    renderGate();
    expect(apiGet).toHaveBeenCalledWith(`/api/billing/${SHOP}/usage?refresh=1`);
    expect(loads).toBe(0);
    await act(async () => { answer(paid()); });
    expect(loads).toBe(1);
    expect(screen.getByRole('status')).toHaveTextContent('Your All-in-one plan is active.');
  });

  // Phase 181: Shopify's welcome link opens /admin/plans.
  it.each(['charge_id=9&plan_handle=all-in-one', 'charge_id=9'])('on the Plans page with %s: straight on to Home, and Plans never shows', async (params) => {
    at(`/admin/plans?shop=${SHOP}&host=abc&${params}`);
    apiGet.mockResolvedValue(paid());
    const { rerender } = renderGate();
    await waitFor(() => expect(mockNav.replace).toHaveBeenCalledTimes(1));
    expect(mockNav.replace).toHaveBeenCalledWith(`/admin/dashboard?shop=${SHOP}&host=abc`);
    expect(loads).toBe(0);
    at(`/admin/dashboard?shop=${SHOP}&host=abc`);
    rerender(<PlanGate><Page /></PlanGate>);
    expect(await screen.findByText('APP CONTENT')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
    expect(mockNav.replace).toHaveBeenCalledTimes(1);
  });

  it('on the Plans page, but Shopify shows the plan a moment later → Home then', async () => {
    jest.useFakeTimers();
    at(`/admin/plans?shop=${SHOP}&charge_id=9&plan_handle=all-in-one`);
    apiGet.mockResolvedValueOnce(noPlan()).mockResolvedValue(paid());
    renderGate();
    await act(async () => {});
    expect(mockNav.replace).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(CONFIRM_EVERY_MS); });
    expect(mockNav.replace).toHaveBeenCalledWith(`/admin/dashboard?shop=${SHOP}`);
    expect(loads).toBe(0);
  });

  it('a store on an older plan whose switch is not confirmed yet stays on Plans, which says so', async () => {
    at(`/admin/plans?shop=${SHOP}&plan_handle=all-in-one`);
    apiGet.mockResolvedValue(paid({ tier: 'starter' }));
    renderGate();
    expect(await screen.findByText('APP CONTENT')).toBeInTheDocument();
    expect(mockNav.replace).not.toHaveBeenCalled();
  });

  it('Shopify does not show the plan yet → keeps asking by itself until it does', async () => {
    jest.useFakeTimers();
    at(`/admin/dashboard?shop=${SHOP}&plan_handle=all-in-one`);
    apiGet.mockResolvedValueOnce(noPlan()).mockResolvedValueOnce(noPlan()).mockResolvedValue(paid());
    renderGate();
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Checking with Shopify…' })).toBeDisabled();
    await act(async () => { jest.advanceTimersByTime(CONFIRM_EVERY_MS); });
    expect(screen.queryByText('APP CONTENT')).toBeNull();
    await act(async () => { jest.advanceTimersByTime(CONFIRM_EVERY_MS); });
    expect(screen.getByText('APP CONTENT')).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledTimes(3);
  });

  it('it stops asking after a while and gives the button back', async () => {
    jest.useFakeTimers();
    at(`/admin/dashboard?shop=${SHOP}&plan_handle=all-in-one`);
    apiGet.mockResolvedValue(noPlan());
    renderGate();
    await act(async () => {});
    for (let i = 0; i < CONFIRM_TRIES + 4; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await act(async () => { jest.advanceTimersByTime(CONFIRM_EVERY_MS); });
    }
    expect(screen.getByRole('button', { name: 'Start plan' })).toBeEnabled();
    expect(apiGet).toHaveBeenCalledTimes(1 + CONFIRM_TRIES);
  });

  it('back with Shopify\'s $0 plan → the plan screen, and Free is never saved', async () => {
    at(`/admin/dashboard?shop=${SHOP}&plan_handle=free`);
    apiGet.mockResolvedValue(noPlan());
    renderGate();
    expect(await screen.findByRole('button', { name: 'Start plan' })).toBeEnabled();
    expect(apiSend).not.toHaveBeenCalled();
  });
});

describe('the server refuses a call because the store has no plan', () => {
  const refused = () => act(async () => { window.dispatchEvent(new Event('ccf:plan-required')); });

  it('the plan ended while the app was open → the plan screen', async () => {
    apiGet.mockResolvedValueOnce(paid());
    renderGate();
    await waitFor(() => expect(appBox()).not.toHaveStyle({ visibility: 'hidden' }));
    apiGet.mockResolvedValueOnce(noPlan());
    await refused();
    await planScreen();
    expect(screen.queryByText('APP CONTENT')).toBeNull();
  });

  it('the plan is there after all → the page loads again', async () => {
    apiGet.mockResolvedValue(paid());
    renderGate();
    await waitFor(() => expect(appBox()).not.toHaveStyle({ visibility: 'hidden' }));
    await refused();
    await waitFor(() => expect(loads).toBe(2));
  });

  it('refused while the first check was still running → the page loads again once the plan is confirmed', async () => {
    let answer;
    apiGet.mockReturnValue(new Promise((r) => { answer = r; }));
    renderGate();
    await refused();
    expect(apiGet).toHaveBeenCalledTimes(1);
    await act(async () => { answer(paid()); });
    expect(loads).toBe(2);
  });
});

describe('limitMessage', () => {
  it('lists every paused feature in plain words', () => {
    expect(limitMessage('Starter', ['codOrders', 'subscribers', 'messages'])).toBe(
      'You have reached a limit of the Starter plan: the COD form is paused, new push sign-ups are paused and automated messages are paused.'
    );
    expect(limitMessage('Free', [])).toBe('');
    expect(limitMessage('Free', ['unknown'])).toBe('');
  });
});
