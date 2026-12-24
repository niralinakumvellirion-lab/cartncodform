/**
 * Prepaid offer settings (COD page, "Prepaid offer" tab): load, live preview, save, plan lock, numbers.
 * Mocks: __mocks__/api.js (apiGet, apiSend).
 */
import React from 'react';
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import PrepaidOffer, { previewAmount, money, explainSaving, hasChanges } from '../app/admin/screens/PrepaidOffer';
import CodHome from '../app/admin/screens/CodHome';
import { STEP_MS } from '../app/admin/screens/PrepaidTour';
import CORE from '../lib/prepaidButton';

jest.mock('../app/admin/screens/CodOrders', () => () => <div>ORDERS LIST</div>);

const SHOP = 'pp.myshopify.com';
const SETTINGS = { enabled: false, discountType: 'percent', value: 5, maxDiscount: 100, minOrder: 0, heading: 'Pay online and save', buttonText: 'Pay online', accentColor: '#4F46E5' };
const reply = (over = {}) => ({
  settings: SETTINGS,
  stats: { offersTaken: 12, prepaidOrders: 7, usedWithCod: 1, discountGiven: 350, prepaidRevenue: 6643.5 },
  allowed: true,
  planName: 'Starter',
  upgradeUrl: 'https://admin.shopify.com/store/pp/charges/cartncod-form/pricing_plans',
  upgradePlan: { id: 'starter', name: 'Starter', price: 9.99, limits: { codOrders: 500, subscribers: 5000, messages: 5000 }, aiCopy: false, prepaidOffer: true, prioritySupport: false },
  trialDays: 30,
  ...over,
});
const FREE = { allowed: false, planName: 'Free' };

beforeEach(() => {
  jest.clearAllMocks();
  window.history.pushState({}, '', `/admin/cod?shop=${SHOP}&host=h`);
});

describe('Prepaid offer screen', () => {
  it('loads the settings and this month numbers (money in whole rupees on the cards)', async () => {
    apiGet.mockResolvedValue(reply());
    render(<PrepaidOffer shop={SHOP} />);
    expect(await screen.findByText('Prepaid orders')).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledWith(`/api/prepaid-offer/${SHOP}`);
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('₹6,644')).toBeInTheDocument();
    expect(screen.getByText('₹350')).toBeInTheDocument();
    expect(screen.getByText('Off')).toBeInTheDocument();
  });

  it('the status pill says when the offer is live', async () => {
    apiGet.mockResolvedValue(reply({ settings: { ...SETTINGS, enabled: true } }));
    render(<PrepaidOffer shop={SHOP} />);
    expect(await screen.findByText('Live on COD form')).toBeInTheDocument();
  });

  it('the preview matches the COD form: 5% of ₹999 → "Save ₹49.95", button ₹949.05 with ₹999 struck out', async () => {
    apiGet.mockResolvedValue(reply());
    render(<PrepaidOffer shop={SHOP} />);
    const offer = await screen.findByTestId('preview-offer');
    expect(offer).toHaveTextContent('Save ₹49.95');
    expect(offer).toHaveTextContent('Pay online · ₹949.05');
    expect(within(offer).getByText('₹999', { selector: 's' })).toBeInTheDocument();
    expect(offer).toHaveTextContent('Secure checkout by Shopify');

    fireEvent.click(screen.getByLabelText(/Fixed amount/));
    expect(screen.getByLabelText('Discount (₹)')).toHaveValue(50);
    fireEvent.change(screen.getByLabelText('Discount (₹)'), { target: { value: '75' } });
    fireEvent.change(screen.getByLabelText('Heading'), { target: { value: 'Save with UPI' } });
    expect(screen.getByTestId('preview-offer')).toHaveTextContent('Save with UPI');
    expect(screen.getByTestId('preview-offer')).toHaveTextContent('Save ₹75');
    expect(screen.queryByLabelText(/Maximum discount/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Percentage'));
    expect(screen.getByLabelText('Discount (%)')).toHaveValue(5);
  });

  it('only the preview sticks while the page scrolls; the column runs the full height; no explanations around the settings', async () => {
    apiGet.mockResolvedValue(reply());
    render(<PrepaidOffer shop={SHOP} />);
    const sticky = await screen.findByTestId('preview-sticky');
    expect(sticky).toHaveStyle({ position: 'sticky', top: '16px' });
    expect(within(sticky).getByTestId('preview-offer')).toBeInTheDocument();
    const column = screen.getByRole('complementary', { name: 'Preview' });
    expect(column).toHaveStyle({ alignSelf: 'stretch' });
    expect(column).not.toHaveStyle({ position: 'sticky' });
    expect(screen.queryByText(/How the code works|Prepaid orders are rarely refused/)).not.toBeInTheDocument();
  });

  it('a minimum above the sample order hides the offer in the preview and says why', async () => {
    apiGet.mockResolvedValue(reply());
    render(<PrepaidOffer shop={SHOP} />);
    fireEvent.change(await screen.findByLabelText(/Minimum order/), { target: { value: '1500' } });
    expect(screen.queryByTestId('preview-offer')).not.toBeInTheDocument();
    expect(screen.getByText(/below your minimum of ₹1,500/)).toBeInTheDocument();
  });

  it('Save sends the whole form with numbers, and shows Saved', async () => {
    apiGet.mockResolvedValue(reply());
    apiSend.mockResolvedValue(reply({ settings: { ...SETTINGS, enabled: true, value: 8 } }));
    render(<PrepaidOffer shop={SHOP} />);
    fireEvent.click(await screen.findByRole('switch'));
    fireEvent.change(screen.getByLabelText('Discount (%)'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(apiSend).toHaveBeenCalledWith(`/api/prepaid-offer/${SHOP}`, 'PUT', { ...SETTINGS, ...CORE.DEFAULTS, enabled: true, value: 8 });
  });

  it('a refused save shows the reason', async () => {
    apiGet.mockResolvedValue(reply());
    apiSend.mockRejectedValue(new Error('The discount must be a whole number from 1 to 90%.'));
    render(<PrepaidOffer shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('1 to 90%');
  });


  it('a load error is shown', async () => {
    apiGet.mockRejectedValue(new Error('Could not load the prepaid offer'));
    render(<PrepaidOffer shop={SHOP} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the prepaid offer');
  });
});

describe('Free plan: animated tour first, then the locked page', () => {
  beforeEach(() => { window.open = jest.fn(); });
  afterEach(() => { jest.useRealTimers(); });
  const tour = () => screen.queryByRole('dialog', { name: /Prepaid offer/ });
  const stepNo = () => Number(screen.getByTestId('tour-step').getAttribute('data-step'));

  it('opens straight away on step 1 of 7, explaining the offer, with Next focused', async () => {
    apiGet.mockResolvedValue(reply(FREE));
    render(<PrepaidOffer shop={SHOP} />);
    const d = await screen.findByRole('dialog', { name: 'How the Prepaid offer works' });
    expect(d).toHaveAttribute('aria-modal', 'true');
    expect(stepNo()).toBe(1);
    expect(d).toHaveTextContent('Step 1 of 7');
    expect(d).toHaveTextContent('Turn COD orders into prepaid orders');
    expect(d).toHaveTextContent('1 / 7');
    expect(within(d).getByRole('button', { name: 'Next' })).toHaveFocus();
    expect(within(d).queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
  });

  it('walks every part of the offer with Next and Back', async () => {
    apiGet.mockResolvedValue(reply(FREE));
    render(<PrepaidOffer shop={SHOP} />);
    await screen.findByRole('dialog');
    const titles = ['Turn COD orders into prepaid orders', 'Choose the discount', 'Set a maximum and a minimum',
      'The customer pays online', 'Safe one-time codes', 'See the results', 'Unlock it with Starter'];
    titles.forEach((t, i) => {
      expect(stepNo()).toBe(i + 1);
      expect(within(tour()).getByRole('heading', { name: t })).toBeInTheDocument();
      if (i < titles.length - 1) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(stepNo()).toBe(6);
    // Quick repeated clicks each count.
    const back = screen.getByRole('button', { name: 'Back' });
    act(() => { back.click(); back.click(); back.click(); });
    expect(stepNo()).toBe(3);
  });

  it('plays by itself every 6 seconds, pauses under the pointer, and stops on the last step', async () => {
    jest.useFakeTimers();
    apiGet.mockResolvedValue(reply(FREE));
    render(<PrepaidOffer shop={SHOP} />);
    await screen.findByRole('dialog');
    act(() => { jest.advanceTimersByTime(STEP_MS); });
    expect(stepNo()).toBe(2);

    fireEvent.mouseEnter(tour());
    act(() => { jest.advanceTimersByTime(STEP_MS * 3); });
    expect(stepNo()).toBe(2);
    fireEvent.mouseLeave(tour());
    act(() => { jest.advanceTimersByTime(STEP_MS); });
    expect(stepNo()).toBe(3);

    for (let i = 0; i < 6; i++) act(() => { jest.advanceTimersByTime(STEP_MS); });
    expect(stepNo()).toBe(7);
    act(() => { jest.advanceTimersByTime(STEP_MS * 2); });
    expect(stepNo()).toBe(7);
  });

  it('the last step shows the real plan from the server and its button opens Shopify plan page', async () => {
    apiGet.mockResolvedValue(reply(FREE));
    render(<PrepaidOffer shop={SHOP} />);
    await screen.findByRole('dialog');
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const d = screen.getByRole('dialog', { name: 'Unlock the Prepaid offer' });
    expect(d).toHaveTextContent('$9.99');
    expect(d).toHaveTextContent('500 COD orders / month');
    expect(d).toHaveTextContent('Prepaid offer on the COD form');
    expect(d).toHaveTextContent('Upgrade to Starter to turn the offer on');
    // The popup asks to upgrade; it does not mention a free trial.
    expect(d).not.toHaveTextContent(/free trial/i);
    fireEvent.click(within(d).getByRole('button', { name: 'Upgrade to Starter' }));
    expect(window.open).toHaveBeenCalledWith(reply().upgradeUrl, '_top');
  });

  it('arrow keys move between steps; Escape, ×, Skip tour, Maybe later and a click outside close it', async () => {
    apiGet.mockResolvedValue(reply(FREE));
    render(<PrepaidOffer shop={SHOP} />);
    await screen.findByRole('dialog');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(stepNo()).toBe(3);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(stepNo()).toBe(2);
    for (let i = 0; i < 9; i++) fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(stepNo()).toBe(7);
    for (let i = 0; i < 9; i++) fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(stepNo()).toBe(1);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(tour()).not.toBeInTheDocument();

    const reopen = () => fireEvent.click(screen.getByRole('button', { name: 'See what is included' }));
    reopen();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(tour()).not.toBeInTheDocument();

    reopen();
    fireEvent.click(screen.getByRole('button', { name: 'Maybe later' }));
    expect(tour()).not.toBeInTheDocument();

    reopen();
    fireEvent.mouseDown(tour().parentElement);
    expect(tour()).not.toBeInTheDocument();

    reopen();
    fireEvent.mouseDown(tour());
    expect(tour()).toBeInTheDocument();
  });

  it('"See what is included" opens the tour on the plan step; Skip tour on step 1 closes it', async () => {
    apiGet.mockResolvedValue(reply(FREE));
    render(<PrepaidOffer shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip tour' }));
    expect(tour()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'See what is included' }));
    expect(stepNo()).toBe(7);
    expect(screen.getByRole('button', { name: 'Maybe later' })).toBeInTheDocument();
  });

  it('step 2 switches between percentage and fixed amount on its own', async () => {
    jest.useFakeTimers();
    apiGet.mockResolvedValue(reply(FREE));
    render(<PrepaidOffer shop={SHOP} />);
    await screen.findByRole('dialog');
    fireEvent.mouseEnter(tour());
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const sw = screen.getByTestId('tour-discount');
    expect(sw).toHaveAttribute('data-mode', 'pct');
    act(() => { jest.advanceTimersByTime(1800); });
    expect(sw).toHaveAttribute('data-mode', 'fix');
  });

  it('after the tour, the page explains the offer, shows a locked preview, and has no settings to change', async () => {
    apiGet.mockResolvedValue(reply(FREE));
    render(<PrepaidOffer shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip tour' }));
    expect(screen.getByRole('heading', { name: 'Turn COD orders into prepaid orders' })).toBeInTheDocument();
    const locked = screen.getByRole('img', { name: 'Locked preview' });
    expect(locked).toHaveTextContent('Unlocks on Starter ($9.99/month)');
    expect(locked).toHaveTextContent('Pay online and save');
    expect(screen.getByRole('heading', { name: 'How it works' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Available on Starter and above');
    // The page asks to upgrade; it does not mention a free trial.
    expect(screen.getByRole('status')).not.toHaveTextContent(/free trial/i);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();

    expect(screen.queryByText(/free trial/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade plan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade to Starter' }));
    expect(window.open).toHaveBeenCalledTimes(2);
    expect(window.open).toHaveBeenLastCalledWith(reply().upgradeUrl, '_top');
    expect(screen.getByRole('link', { name: 'Compare plans' })).toHaveAttribute('href', `/admin/plans?shop=${SHOP}&host=h`);
  });

  it('reduced motion: nothing plays by itself; numbers show their final values', async () => {
    const mm = window.matchMedia;
    window.matchMedia = (q) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} });
    try {
      jest.useFakeTimers();
      apiGet.mockResolvedValue(reply(FREE));
      render(<PrepaidOffer shop={SHOP} />);
      await screen.findByRole('dialog');
      act(() => { jest.advanceTimersByTime(STEP_MS * 3); });
      expect(stepNo()).toBe(1);
      for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByText('₹28,741')).toBeInTheDocument();
      // and they stay there (no count-up from zero)
      act(() => { jest.advanceTimersByTime(700); });
      expect(screen.getByText('₹28,741')).toBeInTheDocument();
    } finally {
      window.matchMedia = mm;
    }
  });

  it('no plan details from the server: the popup button says Upgrade plan', async () => {
    apiGet.mockResolvedValue(reply({ ...FREE, upgradePlan: null }));
    render(<PrepaidOffer shop={SHOP} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Skip tour' }));
    fireEvent.click(screen.getByRole('button', { name: 'See what is included' }));
    expect(within(tour()).getByRole('button', { name: 'Upgrade plan' })).toBeInTheDocument();
    expect(tour()).toHaveTextContent('Upgrade to a paid plan to turn the offer on');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('button', { name: 'Upgrade to unlock' })).toBeInTheDocument();
  });

  it('on a paid plan there is no tour and no lock', async () => {
    apiGet.mockResolvedValue(reply());
    render(<PrepaidOffer shop={SHOP} />);
    await screen.findByText('Prepaid orders');
    expect(tour()).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Locked preview' })).not.toBeInTheDocument();
  });
});

describe('every change shows in the preview before saving', () => {
  it('a bigger sample order makes the maximum visible, and changing the maximum changes the preview', async () => {
    apiGet.mockResolvedValue(reply());
    render(<PrepaidOffer shop={SHOP} />);
    expect(await screen.findByTestId('preview-explain')).toHaveTextContent('5% of ₹999 = ₹49.95 off.');
    fireEvent.change(screen.getByLabelText('Sample order amount'), { target: { value: '3000' } });
    expect(screen.getByTestId('preview-offer')).toHaveTextContent('Save ₹100');
    expect(screen.getByTestId('preview-explain')).toHaveTextContent('5% of ₹3,000 is ₹150, limited to your maximum of ₹100.');
    fireEvent.change(screen.getByLabelText(/Maximum discount/), { target: { value: '60' } });
    expect(screen.getByTestId('preview-offer')).toHaveTextContent('Save ₹60');
    expect(screen.getByTestId('preview-offer')).toHaveTextContent('Pay online · ₹2,940');
    expect(apiSend).not.toHaveBeenCalled();
  });

  it('a minimum order above the sample amount says so; lowering it brings the offer back', async () => {
    apiGet.mockResolvedValue(reply());
    render(<PrepaidOffer shop={SHOP} />);
    fireEvent.change(await screen.findByLabelText(/Minimum order/), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Sample order amount'), { target: { value: '400' } });
    expect(screen.queryByTestId('preview-offer')).not.toBeInTheDocument();
    expect(screen.getByTestId('preview-explain')).toHaveTextContent('A ₹400 order is below your minimum of ₹500');
    fireEvent.change(screen.getByLabelText(/Minimum order/), { target: { value: '300' } });
    expect(screen.getByTestId('preview-offer')).toHaveTextContent('Save ₹20');
  });

  it('an unfinished colour code keeps the last colour and says what to type; a full one shows at once', async () => {
    apiGet.mockResolvedValue(reply());
    render(<PrepaidOffer shop={SHOP} />);
    const code = await screen.findByLabelText('Button colour code');
    const colour = () => screen.getByTestId('preview-offer').querySelector('.ccf-pp').style.getPropertyValue('--pp-c');
    fireEvent.change(code, { target: { value: '#12' } });
    expect(code).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Type a full colour code, like #15803D.')).toBeInTheDocument();
    expect(colour()).toBe('#4F46E5');
    fireEvent.change(code, { target: { value: '#16A34A' } });
    expect(code).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByText(/Type a full colour code/)).not.toBeInTheDocument();
    expect(colour()).toBe('#16A34A');
  });

  it('"Unsaved changes" shows after an edit and goes after saving; the status follows what is saved', async () => {
    apiGet.mockResolvedValue(reply());
    apiSend.mockResolvedValue(reply({ settings: { ...SETTINGS, enabled: true } }));
    render(<PrepaidOffer shop={SHOP} />);
    expect(await screen.findByText('Off')).toBeInTheDocument();
    expect(screen.queryByText(/Unsaved changes/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByText(/Unsaved changes/)).toBeInTheDocument();
    expect(screen.getByText('Off')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(screen.queryByText(/Unsaved changes/)).not.toBeInTheDocument();
    expect(screen.getByText('Live on COD form')).toBeInTheDocument();
  });

  it('helpers: changes compare numbers typed as text; the saving explained for each case', () => {
    expect(hasChanges({ ...SETTINGS, value: '5' }, SETTINGS)).toBe(false);
    expect(hasChanges({ ...SETTINGS, value: '6' }, SETTINGS)).toBe(true);
    expect(hasChanges({ ...SETTINGS, heading: 'x' }, SETTINGS)).toBe(true);
    const fixed = { ...SETTINGS, discountType: 'fixed', value: 50 };
    expect(explainSaving(fixed, 999)).toBe('₹50 off every order.');
    expect(explainSaving({ ...fixed, minOrder: 500 }, 999)).toBe('₹50 off every order of ₹500 or more.');
    expect(explainSaving({ ...fixed, value: 2000 }, 999)).toMatch(/would cover this whole ₹999 order/);
  });
});

describe('Cash on delivery page (phase 52): Prepaid offer row', () => {
  it('Free plan: the row names the plan; opening it shows what is included; the data is loaded once', async () => {
    apiGet.mockResolvedValue(reply(FREE));
    render(<CodHome shop={SHOP} />);
    const row = screen.getByRole('button', { name: 'Prepaid offer' });
    await waitFor(() => expect(row).toHaveTextContent('Starter plan'));
    expect(row).toHaveTextContent('Included in the Starter plan and above');
    fireEvent.click(row);
    expect(await screen.findByRole('dialog', { name: 'How the Prepaid offer works' })).toBeInTheDocument();
    // Once for the offer (the page also loads Partial COD for its own row, Phase 111).
    expect(apiGet.mock.calls.filter(([url]) => url.startsWith('/api/prepaid-offer/'))).toHaveLength(1);
  });

  it('paid plan, offer off: the row says Off; the checklist offers Set up', async () => {
    apiGet.mockResolvedValue(reply());
    render(<CodHome shop={SHOP} />);
    const row = screen.getByRole('button', { name: 'Prepaid offer' });
    await waitFor(() => expect(row).toHaveTextContent('Off · give shoppers a discount for paying online'));
    expect(within(screen.getByRole('region', { name: 'Setup checklist' })).getByRole('button', { name: 'Set up' })).toBeInTheDocument();
  });

  it('offer on: the row says On with the discount; the checklist step is done', async () => {
    apiGet.mockResolvedValue(reply({ settings: { ...SETTINGS, enabled: true } }));
    render(<CodHome shop={SHOP} />);
    const row = screen.getByRole('button', { name: 'Prepaid offer' });
    await waitFor(() => expect(row).toHaveTextContent('On · 5% off when they pay online'));
    expect(screen.getByRole('region', { name: 'Setup checklist' })).toHaveTextContent('Offer a discount for paying online optional (done)');
  });
});

describe('Cash on delivery page (phase 52)', () => {
  it('checklist, settings rows and the orders; the offer opens as its own page with a way back', async () => {
    apiGet.mockResolvedValue(reply());
    render(<CodHome shop={SHOP} />);
    expect(screen.getByRole('heading', { name: 'Cash on delivery' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Setup checklist' })).toHaveTextContent('Add the COD button to your product page');
    expect(screen.getByText('ORDERS LIST')).toBeInTheDocument();
    expect(screen.queryByRole('tab')).toBeNull();
    // the COD button row opens the setup (theme editor or Canvas, phase 112)
    fireEvent.click(screen.getByRole('button', { name: 'COD button on your store' }));
    expect(screen.getByRole('heading', { name: 'Put the COD button on your store' })).toBeInTheDocument();
    // the offer opens as its own page
    fireEvent.click(screen.getByRole('button', { name: 'Prepaid offer' }));
    expect(await screen.findByText('Prepaid orders')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Prepaid offer' })).toBeInTheDocument();
    expect(screen.queryByText('ORDERS LIST')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '← Cash on delivery' }));
    expect(screen.getByText('ORDERS LIST')).toBeInTheDocument();
  });

  it('Free plan (locked page): the back link is there too and goes back', async () => {
    apiGet.mockResolvedValue(reply(FREE));
    render(<CodHome shop={SHOP} />);
    const row = screen.getByRole('button', { name: 'Prepaid offer' });
    await waitFor(() => expect(row).toHaveTextContent('Starter plan'));
    fireEvent.click(row);
    await screen.findByRole('dialog', { name: 'How the Prepaid offer works' });
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
    fireEvent.click(screen.getByRole('button', { name: '← Cash on delivery' }));
    expect(screen.getByText('ORDERS LIST')).toBeInTheDocument();
  });

  it('the preview shows the new COD form', async () => {
    apiGet.mockResolvedValue(reply());
    render(<PrepaidOffer shop={SHOP} />);
    const pv = await screen.findByLabelText('Preview of the COD form');
    expect(pv).toHaveTextContent('Cash on Delivery');
    expect(pv).toHaveTextContent('Pay in cash when your order arrives.');
    expect(pv).toHaveTextContent('Place order · Pay on delivery');
    expect(pv).not.toHaveTextContent('Cash on Delivery Order');
  });
});

describe('button looks, settings and movement (phase 162)', () => {
  const open = async (over = {}) => {
    apiGet.mockResolvedValue(reply({ settings: { ...SETTINGS, ...over } }));
    const view = render(<PrepaidOffer shop={SHOP} />);
    await screen.findByText('Ready-made looks');
    const offer = () => screen.getByTestId('preview-offer');
    return { ...view, offer, btn: () => offer().querySelector('.ccf-pp-btn'), css: () => [...view.container.querySelectorAll('style')].map((x) => x.textContent).join('\n') };
  };
  const group = (name) => within(screen.getByRole('radiogroup', { name }));

  it('settings saved before this phase load with today\'s look, and nothing counts as changed', async () => {
    const { btn } = await open();
    expect(group('Ready-made looks').getByLabelText('Solid')).toBeChecked();
    expect(group('Movement').getByLabelText('None')).toBeChecked();
    expect(group('Position').getByLabelText('At the top of the form')).toBeChecked();
    expect(btn().className).toBe('ccf-pp-btn ccf-pp-b--solid ccf-pp-s--rounded ccf-pp-z--normal');
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
  });

  it.each(CORE.LOOKS.map((l) => [l.label, l.values]))('look "%s": one tap fills in every setting, and the preview is the store\'s own markup and CSS', async (label, values) => {
    const { offer, css } = await open({ heading: 'Mine', showBadge: false });
    fireEvent.click(group('Ready-made looks').getByLabelText(label));
    expect(group('Ready-made looks').getByLabelText(label)).toBeChecked();
    expect(screen.getByLabelText('Style')).toHaveValue(values.buttonStyle);
    expect(screen.getByLabelText('Button colour code')).toHaveValue(values.accentColor);
    const s = { ...SETTINGS, ...CORE.DEFAULTS, heading: 'Mine', showBadge: false, ...values }; // words and badge stay
    const box = document.createElement('div');
    box.innerHTML = CORE.html(s, CORE.texts(s, { saving: '₹49.95', now: '₹949.05', was: '₹999' }), { preview: true });
    expect(offer().innerHTML).toBe(box.innerHTML);
    expect(css()).toContain(CORE.css(s));
  });

  it('changing one setting after a look keeps the rest and leaves no look picked', async () => {
    const { btn } = await open();
    fireEvent.click(group('Ready-made looks').getByLabelText('Glow'));
    fireEvent.click(group('Shape').getByLabelText('Square'));
    expect(btn().className).toContain('ccf-pp-b--glow ccf-pp-s--square');
    expect(screen.getByRole('radiogroup', { name: 'Ready-made looks' }).querySelector('input:checked')).toBeNull();
  });

  it('the preview shows the movement; None stops it and hides "Repeat every"', async () => {
    const { btn, css } = await open();
    expect(screen.queryByText(/Repeat every/)).not.toBeInTheDocument();
    fireEvent.click(group('Movement').getByLabelText('Heartbeat'));
    expect(btn().className).toContain('ccf-pp-fx--heartbeat');
    fireEvent.change(screen.getByLabelText(/Repeat every 6 seconds/), { target: { value: '12' } });
    expect(css()).toContain('ccf-pp-heartbeat 12s');
    fireEvent.click(group('Movement').getByLabelText('None'));
    expect(btn().className).not.toContain('ccf-pp-fx');
    expect(screen.queryByText(/Repeat every/)).not.toBeInTheDocument();
  });

  it('second colour only where it is used; Auto brings the automatic colour back', async () => {
    await open();
    expect(screen.queryByLabelText('Second colour code')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Style'), { target: { value: 'gradient' } });
    fireEvent.change(screen.getByLabelText('Second colour code'), { target: { value: '#db2777' } });
    fireEvent.click(screen.getByRole('button', { name: 'Second colour: automatic' }));
    expect(screen.getByLabelText('Second colour code')).toHaveValue('');
    expect(screen.getByLabelText('Text colour code')).toHaveAttribute('aria-invalid', 'false'); // empty = automatic
  });

  it('text: "Add saving" puts the real amount in; the price and the badge can be hidden', async () => {
    const { offer } = await open();
    fireEvent.click(screen.getByRole('button', { name: 'Add saving to the button text' }));
    expect(screen.getByLabelText('Button text')).toHaveValue('Pay online, save {saving}');
    expect(offer()).toHaveTextContent('Pay online, save ₹49.95 · ₹949.05');
    expect(screen.queryByRole('button', { name: 'Add saving to the button text' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Price on the button'));
    fireEvent.click(screen.getByLabelText('Savings badge'));
    expect(offer().querySelector('.ccf-pp-btn')).toHaveTextContent('Pay online, save ₹49.95');
    expect(offer()).not.toHaveTextContent('₹949.05');
    expect(offer().querySelector('.ccf-pp-badge')).toBeNull();
    expect(screen.queryByLabelText('Badge text')).not.toBeInTheDocument();
  });

  it('"Button only" takes the card away in the preview and its Heading field; a look keeps the choice', async () => {
    const { offer, btn } = await open();
    fireEvent.click(screen.getByLabelText('Button only'));
    expect(offer().querySelector('.ccf-pp')).toHaveClass('ccf-pp--bare');
    expect(offer()).not.toHaveTextContent(/Pay online and save|Pay now by UPI|Secure checkout/);
    expect(btn()).toHaveTextContent('Pay online · ₹949.05');
    expect(btn().querySelector('.ccf-pp-badge')).toHaveTextContent('Save ₹49.95');
    expect(screen.queryByLabelText('Heading')).not.toBeInTheDocument();
    fireEvent.click(group('Ready-made looks').getByLabelText('Glow'));
    expect(screen.getByLabelText('Button only')).toBeChecked();
    fireEvent.click(screen.getByLabelText('Card with button'));
    expect(offer()).toHaveTextContent('Pay online and save');
  });

  it('position: the preview puts the offer just above Place order', async () => {
    await open();
    const after = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(after(screen.getByTestId('preview-offer'), screen.getByText('Delivery details'))).toBe(true);
    fireEvent.click(group('Position').getByLabelText('Just above Place order'));
    expect(after(screen.getByText('Delivery details'), screen.getByTestId('preview-offer'))).toBe(true);
    expect(after(screen.getByTestId('preview-offer'), screen.getByText('Place order · Pay on delivery'))).toBe(true);
  });

  it('typed text can not become HTML in the preview', async () => {
    const { offer } = await open();
    fireEvent.change(screen.getByLabelText('Heading'), { target: { value: '<img src=x onerror=alert(1)>' } });
    expect(offer().querySelector('img')).toBeNull();
    expect(offer()).toHaveTextContent('<img src=x onerror=alert(1)>');
  });

  it('Save sends what was picked', async () => {
    await open();
    apiSend.mockResolvedValue(reply());
    fireEvent.click(group('Ready-made looks').getByLabelText('Dark shine'));
    fireEvent.click(group('Position').getByLabelText('Just above Place order'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Saved.');
    const look = CORE.LOOKS.find((l) => l.id === 'dark').values;
    expect(apiSend).toHaveBeenCalledWith(`/api/prepaid-offer/${SHOP}`, 'PUT', { ...SETTINGS, ...CORE.DEFAULTS, ...look, position: 'bottom' });
  });
});

describe('preview maths (same rule as the server)', () => {
  const pct = { discountType: 'percent', value: 5, maxDiscount: 100, minOrder: 0 };
  it('cap, minimum, whole-order and money format', () => {
    expect(previewAmount(pct, 999)).toBe(49.95);
    expect(previewAmount(pct, 5000)).toBe(100);
    expect(previewAmount({ ...pct, minOrder: 1000 }, 999)).toBe(0);
    expect(previewAmount({ discountType: 'fixed', value: 50 }, 50)).toBe(0);
    expect([money(50), money(949.05), money(6643.5)]).toEqual(['₹50', '₹949.05', '₹6,643.50']);
  });
});
