/**
 * Plans screen (phase 161): the store's plan, its usage, and one button. The app sells one plan, All-in-one; a
 * store on an older plan also sees that one. Mocks: __mocks__/api.js (apiGet), window.open.
 */
import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { apiGet } from '../../../lib/api';
import Plans, { planFeatures, priceLabel, tierFromHandle } from '../app/admin/screens/Plans';

const SHOP = 'plans.myshopify.com';
const MANAGE = 'https://admin.shopify.com/store/plans/charges/cartncod-form/pricing_plans';

const ALL_IN_ONE = { id: 'all-in-one', name: 'All-in-one', price: 21.5, limits: { codOrders: null, subscribers: null, messages: null, emails: 10000 }, aiCopy: true, prepaidOffer: true, prioritySupport: true };
const FREE = { id: 'free', name: 'Free', price: 0, limits: { codOrders: 50, subscribers: 500, messages: 500 } };
const GROWTH = { id: 'growth', name: 'Growth', price: 24.99, limits: { codOrders: null, subscribers: 25000, messages: 25000 } };
const UNLIMITED = { codOrders: { used: 1240, limit: null }, subscribers: { used: 900, limit: null }, messages: { used: 2100, limit: null }, emails: { used: 1860, limit: 10000 } };

const reply = (over = {}) => ({
  tier: 'all-in-one', plan: ALL_IN_ONE, usage: UNLIMITED, reached: [], resetsAt: '2027-01-01T00:00:00.000Z',
  offer: ALL_IN_ONE, needsPlanChoice: false, upgradeUrl: MANAGE, ...over,
});
const free = (over = {}) => reply({
  tier: 'free', plan: FREE,
  usage: { codOrders: { used: 12, limit: 50 }, subscribers: { used: 40, limit: 500 }, messages: { used: 0, limit: 500 } }, ...over,
});
const early = (over = {}) => reply({ tier: 'pro', earlyAccess: true, plan: { id: 'pro', name: 'Early access', price: null }, offer: null, upgradeUrl: null, ...over });
const buttons = () => screen.getAllByRole('button').map((b) => b.textContent);

beforeEach(() => {
  jest.clearAllMocks();
  window.open = jest.fn();
  window.history.pushState({}, '', `/admin/plans?shop=${SHOP}`);
});

describe('a store on All-in-one', () => {
  it('shows the plan, the price, every limit with emails, and one button that opens Shopify', async () => {
    apiGet.mockResolvedValue(reply());
    render(<Plans shop={SHOP} />);
    const plan = await screen.findByRole('region', { name: 'All-in-one' });
    expect(apiGet).toHaveBeenCalledWith(`/api/billing/${SHOP}/usage?refresh=1`);
    expect(plan).toHaveTextContent('$21.50/month');
    expect([...plan.querySelectorAll('[data-usage]')].map((r) => r.textContent)).toEqual([
      'COD orders this month1,240Unlimited',
      'Push subscribers900Unlimited',
      'Automated messages this month2,100Unlimited',
      'Emails this month1,860 of 10,0008,140 left · resets January 1',
    ]);
    expect(screen.getByRole('progressbar', { name: 'Emails this month' })).toHaveAttribute('aria-valuenow', '1860');
    expect(buttons()).toEqual(['Manage on Shopify']);
    fireEvent.click(screen.getByRole('button', { name: 'Manage on Shopify' }));
    expect(window.open).toHaveBeenCalledWith(MANAGE, '_top');
    expect(document.body.textContent).not.toMatch(/Free|Starter|Growth|Pro\b|Upgrade|Most popular|Every plan/);
  });

  it('emails used up → says what is paused', async () => {
    apiGet.mockResolvedValue(reply({ usage: { ...UNLIMITED, emails: { used: 10000, limit: 10000 } }, reached: ['emails'] }));
    render(<Plans shop={SHOP} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('You have reached a limit of the All-in-one plan. Emails to your customers are paused.');
    expect(screen.getByText('Limit reached · resets January 1')).toBeInTheDocument();
  });
});

describe('a store on an older plan', () => {
  it('Free: its own plan and limits, then All-in-one with no trial; one button in all', async () => {
    apiGet.mockResolvedValue(free());
    render(<Plans shop={SHOP} />);
    const mine = await screen.findByRole('region', { name: 'Free' });
    expect(mine).toHaveTextContent('$0/month');
    expect(mine).toHaveTextContent('12 of 50');
    expect(within(mine).queryByText('Emails this month')).toBeNull();
    const offer = screen.getByRole('region', { name: 'All-in-one' });
    expect(offer).toHaveTextContent('$21.50/month');
    expect(offer).toHaveTextContent('10,000 emails / month');
    expect(buttons()).toEqual(['Switch to All-in-one']);
    expect(document.body).not.toHaveTextContent(/trial/i);
    fireEvent.click(screen.getByRole('button'));
    expect(window.open).toHaveBeenCalledWith(MANAGE, '_top');
  });

  it('Growth: its own plan, and "Switch to All-in-one"', async () => {
    apiGet.mockResolvedValue(reply({ tier: 'growth', plan: GROWTH, usage: { codOrders: { used: 3, limit: null }, subscribers: { used: 40, limit: 25000 }, messages: { used: 0, limit: 25000 } } }));
    render(<Plans shop={SHOP} />);
    expect(await screen.findByRole('region', { name: 'Growth' })).toHaveTextContent('$24.99/month');
    expect(buttons()).toEqual(['Switch to All-in-one']);
  });

  it('a reached limit is called out, with what is paused', async () => {
    apiGet.mockResolvedValue(free({ usage: { ...free().usage, codOrders: { used: 50, limit: 50 } }, reached: ['codOrders'] }));
    render(<Plans shop={SHOP} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The COD form is paused.');
  });
});

describe('an early access store', () => {
  it('sees its usage, and no Shopify plan, price or button', async () => {
    apiGet.mockResolvedValue(early());
    render(<Plans shop={SHOP} />);
    expect(await screen.findByRole('heading', { name: 'Early access' })).toBeInTheDocument();
    expect(screen.getByText('Emails this month').closest('li')).toHaveTextContent('1,860 of 10,000');
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.body.textContent).not.toMatch(/Shopify|\$|All-in-one/);
  });
});

describe('back from Shopify\'s plan page', () => {
  it('confirmed → "Your All-in-one plan is active."', async () => {
    window.history.pushState({}, '', `/admin/plans?shop=${SHOP}&plan_handle=all-in-one`);
    apiGet.mockResolvedValue(reply());
    render(<Plans shop={SHOP} />);
    expect(await screen.findByText('Your All-in-one plan is active.')).toBeInTheDocument();
  });

  it('not confirmed yet → says so, and Check again asks Shopify again', async () => {
    window.history.pushState({}, '', `/admin/plans?shop=${SHOP}&plan_handle=all-in-one`);
    apiGet.mockResolvedValueOnce(free()).mockResolvedValueOnce(reply());
    render(<Plans shop={SHOP} />);
    expect(await screen.findByText(/Shopify has not confirmed your new plan yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('Your All-in-one plan is active.')).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledTimes(2);
  });

  it('no plan_handle → no message', async () => {
    apiGet.mockResolvedValue(reply());
    render(<Plans shop={SHOP} />);
    await screen.findByRole('region', { name: 'All-in-one' });
    expect(screen.queryByText(/plan is active|not confirmed/)).toBeNull();
  });
});

it('an error shows a message, and Try again loads again', async () => {
  apiGet.mockRejectedValueOnce(new Error('Could not load your plan usage')).mockResolvedValueOnce(reply());
  render(<Plans shop={SHOP} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your plan usage');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('region', { name: 'All-in-one' })).toBeInTheDocument();
});

describe('words and prices', () => {
  it('what the plan gives', () => {
    expect(planFeatures(ALL_IN_ONE)).toEqual(['Every app included', 'Unlimited COD orders', 'Unlimited push subscribers', 'Unlimited automated messages', '10,000 emails / month', 'Priority support']);
    expect([priceLabel(0), priceLabel(9.99), priceLabel(21.5), priceLabel(49)]).toEqual(['$0', '$9.99', '$21.50', '$49']);
  });

  it('reads the plan from Shopify\'s handle', () => {
    expect(['all-in-one', 'growth', 'shopireach-starter', 'PRO', 'free', 'production', ''].map(tierFromHandle))
      .toEqual(['all-in-one', 'growth', 'starter', 'pro', 'free', null, null]);
  });

  it('uses the admin font (Inter)', async () => {
    apiGet.mockResolvedValue(reply());
    const { container } = render(<Plans shop={SHOP} />);
    await screen.findByRole('region', { name: 'All-in-one' });
    expect(container.querySelector('style').textContent).toContain('font-family: Inter,');
  });
});
