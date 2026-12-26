/**
 * Admin "Find my size" screen (jsdom + React Testing Library).
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import SizeFinderScreen, { toUnit, fromUnit, cornerName } from '../app/admin/screens/SizeFinder';
import SizeFinderPreview from '../app/admin/screens/SizeFinderPreview';

const SHOP = 'test.myshopify.com';
const SETTINGS = {
  enabled: true, productTag: '', buttonText: 'Find my size', accentColor: '#111827', unit: 'cm',
  charts: {
    women: [{ size: 'S', chest: 86, waist: 71, length: 105 }, { size: 'M', chest: 91, waist: 76, length: 106 }],
    men: [{ size: 'M', chest: 97, waist: 83, length: 73 }],
  },
};

beforeEach(() => {
  jest.clearAllMocks();
  apiGet.mockResolvedValue({ settings: JSON.parse(JSON.stringify(SETTINGS)) });
  apiSend.mockImplementation((url, method, body) =>
    Promise.resolve(url.endsWith('/preview') ? { size: 'M', reasons: [] } : { settings: body.settings }));
});

async function renderScreen() {
  render(<SizeFinderScreen shop={SHOP} />);
  await screen.findByRole('switch', { name: 'Turn on Find my size' });
}


// Phase 191: four tabs (Size charts · Button · Words · Extras); the store's own chart is open at first.
const tabs = () => within(screen.getByRole('group', { name: 'Find my size' }));
function openTab(name) {
  fireEvent.click(tabs().getByRole('button', { name }));
}
const chartHead = (name) => screen.getByRole('button', { name }).closest('li');
const openChart = () => openTab('Size charts');
const openWords = () => openTab('Words');
const previewMode = (name) => fireEvent.click(within(screen.getByRole('group', { name: 'What shoppers see' })).getByRole('button', { name }));

async function saved() {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  // The preview also calls apiSend (POST …/preview); the save is the PUT.
  await waitFor(() => expect(apiSend.mock.calls.some(([, m]) => m === 'PUT')).toBe(true));
  const [url, method, body] = apiSend.mock.calls.find(([, m]) => m === 'PUT');
  expect(url).toBe(`/api/size-finder/${SHOP}/config`);
  expect(method).toBe('PUT');
  return body.settings;
}

describe('SizeFinder screen', () => {
  it('loads the settings for the shop', async () => {
    await renderScreen();
    expect(apiGet).toHaveBeenCalledWith(`/api/size-finder/${SHOP}/config`);
    openChart();
    expect(screen.getByLabelText('Row 2 size')).toHaveValue('M');
    expect(screen.getByLabelText('Row 2 Chest')).toHaveValue(91);
  });

  it('tag and button text are saved', async () => {
    await renderScreen();
    openTab('Button');
    fireEvent.change(screen.getByLabelText('Product tag'), { target: { value: 'size-finder' } });
    openTab('Button');
    fireEvent.change(screen.getByLabelText('Button text'), { target: { value: 'Which size am I?' } });
    const s = await saved();
    expect(s.enabled).toBe(true);
    expect(s.productTag).toBe('size-finder');
    expect(s.buttonText).toBe('Which size am I?');
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
  });

  it('inches show converted values and are stored back in cm', async () => {
    await renderScreen();
    openChart();
    fireEvent.click(screen.getByRole('button', { name: 'in' }));
    expect(screen.getByLabelText('Row 2 Chest')).toHaveValue(35.8); // 91 cm
    fireEvent.change(screen.getByLabelText('Row 2 Chest'), { target: { value: '36' } });
    const s = await saved();
    expect(s.unit).toBe('in');
    expect(s.charts.women[1].chest).toBe(91.4);
  });

  it('switch to the men chart, add and remove sizes', async () => {
    await renderScreen();
    openChart();
    fireEvent.click(screen.getByRole('button', { name: 'Man (1)' }));
    expect(screen.getByLabelText('Row 1 size')).toHaveValue('M');
    fireEvent.click(screen.getByRole('button', { name: 'Add a size' }));
    fireEvent.change(screen.getByLabelText('Row 2 size'), { target: { value: 'L' } });
    fireEvent.change(screen.getByLabelText('Row 2 Chest'), { target: { value: '102' } });
    fireEvent.change(screen.getByLabelText('Row 2 Waist'), { target: { value: '88' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remove row 1' }));
    const s = await saved();
    expect(s.charts.men).toEqual([{ size: 'L', chest: 102, waist: 88, length: '' }]);
  });

  it('shows the reason when saving fails, and keeps the changes', async () => {
    apiSend.mockImplementation((url) => (url.endsWith('/preview')
      ? Promise.resolve({ size: 'M', reasons: [] })
      : Promise.reject(new Error('Row 1: chest must be 40–200 cm'))));
    await renderScreen();
    openTab('Button');
    fireEvent.change(screen.getByLabelText('Button text'), { target: { value: 'Size?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Row 1: chest must be 40–200 cm');
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeInTheDocument();
  });

  it('unit helpers', () => {
    expect(toUnit(91, 'in')).toBe('35.8');
    expect(toUnit(91, 'cm')).toBe('91');
    expect(toUnit(0, 'cm')).toBe('');
    expect(fromUnit('36', 'in')).toBe(91.4);
    expect(fromUnit('', 'in')).toBe('');
  });
});

describe('simple page (phase 48)', () => {
  it('four tabs; the size chart is open and the button to add to the page is one line', async () => {
    await renderScreen();
    expect(tabs().getAllByRole('button').map((x) => x.textContent)).toEqual(['Size charts', 'Button', 'Words', 'Extras']);
    expect(tabs().getByRole('button', { name: 'Size charts' })).toHaveAttribute('aria-pressed', 'true');
    expect(chartHead('Clothing chart')).toHaveTextContent('3 sizes');
    expect(screen.getByRole('button', { name: 'Clothing chart' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Add the Find my size button to your product page.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add to product page' })).toHaveAttribute('href', expect.stringContaining('/themes/current/editor?template=product'));
  });

  it('seen on the store: no note, one line on the Button tab', async () => {
    apiGet.mockResolvedValue({ settings: JSON.parse(JSON.stringify(SETTINGS)), seenAt: new Date().toISOString() });
    await renderScreen();
    expect(screen.queryByRole('link', { name: 'Add to product page' })).toBeNull();
    openTab('Button');
    expect(screen.getByText('On your product page')).toBeInTheDocument();
  });

  it('every setting is on one of the tabs', async () => {
    await renderScreen();
    expect(screen.getByRole('group', { name: 'Unit' })).toBeInTheDocument();
    openTab('Button');
    ['Button text', 'Caption under the button', 'Button colour hex', 'Product tag'].forEach((n) => expect(screen.getByLabelText(n)).toBeInTheDocument());
    ['Button style', 'Button corners'].forEach((n) => expect(screen.getByRole('group', { name: n })).toBeInTheDocument());
    openTab('Words');
    expect(screen.queryByLabelText('Button text')).toBeNull();
    ['Panel title', 'Privacy note', 'Step 1 heading', 'Step 1 small text', 'Woman label', 'Man label', 'Step 2 heading', 'Step 2 small text',
      'Step 3 heading', 'Step 3 small text', 'Creating heading', 'Result heading', 'Add to cart button'].forEach((n) => expect(screen.getByLabelText(n)).toBeInTheDocument());
    openTab('Extras');
    expect(screen.getAllByRole('switch', { name: /^Show / }).map((x) => x.getAttribute('aria-label')))
      .toEqual(['Show Likely size', 'Show Remember my size', 'Show Add to cart button', 'Show View size chart link']);
  });

  it('an empty chart: the page says to add sizes, and the button opens the charts', async () => {
    apiGet.mockResolvedValue({ settings: { ...SETTINGS, charts: { women: [], men: [] } } });
    await renderScreen();
    expect(chartHead('Clothing chart')).toHaveTextContent('No sizes yet');
    openTab('Words');
    expect(screen.getByText('Add your size chart.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add sizes' }));
    expect(screen.getByRole('button', { name: 'Clothing chart' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('unsaved changes bar: appears after a change; Discard puts the saved settings back', async () => {
    await renderScreen();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    openTab('Button');
    fireEvent.change(screen.getByLabelText('Button text'), { target: { value: 'Size help' } });
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByLabelText('Button text')).toHaveValue('Find my size');
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();
    expect(apiSend.mock.calls.some(([, m]) => m === 'PUT')).toBe(false);
  });
});

describe('live preview (view only)', () => {
  const previewCalls = () => apiSend.mock.calls.filter(([url]) => url.endsWith('/preview'));

  it('works out the sample shopper size by itself and shows the unsaved button text', async () => {
    apiSend.mockImplementation((url, method, body) =>
      url.endsWith('/preview')
        ? Promise.resolve({ size: 'M', outOfRange: false, reasons: [{ area: 'chest', status: 'right' }, { area: 'length', status: 'info', value: 106 }] })
        : Promise.resolve({ settings: body.settings }));
    await renderScreen();
    expect(await screen.findByLabelText('Recommended size')).toHaveTextContent('M');
    const [url, method, body] = previewCalls()[0];
    expect(url).toBe(`/api/size-finder/${SHOP}/preview`);
    expect(method).toBe('POST');
    expect(body.chart).toEqual(SETTINGS.charts.women);
    expect(body.answers).toEqual({ gender: 'women', heightCm: 162, weightKg: 60, shape: 'average', fit: 'regular' });
    const rows = Array.from(screen.getByTestId('preview-frame').querySelectorAll('.sfp-size')).map((r) => r.textContent);
    expect(rows).toEqual(['SFits close', 'MRecommended']);

    openTab('Button');
    fireEvent.change(screen.getByLabelText('Button text'), { target: { value: 'Which size?' } });
    expect(screen.getByTestId('preview-card')).toHaveTextContent('Which size?');
  });

  it('one simple preview: What shoppers see · Button / Questions / Result; nothing inside can be clicked', async () => {
    await renderScreen();
    await screen.findByLabelText('Recommended size');
    expect(screen.queryByRole('group', { name: 'Sample shopper' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Preview screen' })).toBeNull();
    const frame = screen.getByTestId('preview-frame');
    expect(frame.querySelectorAll('button, input, select, textarea, a')).toHaveLength(0);
    expect(frame).toHaveAttribute('inert');
    expect(screen.queryByTestId('preview-card')).toBeNull();

    previewMode('Button');
    expect(screen.getByTestId('preview-card')).toHaveAttribute('inert');
    expect(screen.getByTestId('preview-card').querySelectorAll('button, input, a')).toHaveLength(0);
    expect(screen.queryByTestId('preview-frame')).toBeNull();

    previewMode('Questions');
    expect(screen.getByTestId('preview-frame')).toHaveTextContent('Enter your height and weight');
    fireEvent.click(screen.getByRole('button', { name: 'Question 1' }));
    expect(screen.getByTestId('preview-frame')).toHaveTextContent('Choose your avatar base');
    fireEvent.click(screen.getByRole('button', { name: 'Question 3' }));
    expect(screen.getByTestId('preview-frame').querySelector('.sfp-build.on')).toHaveTextContent('Balanced');

    previewMode('Result');
    expect(await screen.findByLabelText('Recommended size')).toBeInTheDocument();
  });

  it('steady preview: switching an extra on and off never changes the preview size (no flicker)', async () => {
    const { container } = render(<SizeFinderScreen shop={SHOP} />);
    await screen.findByLabelText('Recommended size');
    const css = Array.from(container.querySelectorAll('style')).map((s) => s.textContent).join('');
    expect(css).toMatch(/\.sfp-devbody\.is-dim\{[^}]*min-height:500px/);
    expect(css).toMatch(/\.sfp-device\.is-mobile \.sfp-devbody\.is-dim\{[^}]*min-height:540px/);
    // The question row keeps its space on the result screen (hidden), so the preview does not jump.
    const row = () => container.querySelector('.sfp-qsteps');
    expect(row()).toHaveAttribute('aria-hidden', 'true');
    expect(row().style.visibility).toBe('hidden');
    openTab('Extras');
    fireEvent.mouseDown(screen.getByRole('switch', { name: 'Show Remember my size' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Show Remember my size' }));
    expect(row()).not.toHaveAttribute('aria-hidden');
    expect(screen.getByRole('group', { name: 'Question' })).toBeInTheDocument();
  });

  it('a tab shows its part: Button → the button, Words → the questions, Size charts → the result', async () => {
    await renderScreen();
    await screen.findByLabelText('Recommended size');
    openTab('Button');
    const mode = (name) => within(screen.getByRole('group', { name: 'What shoppers see' })).getByRole('button', { name });
    expect(mode('Button')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('preview-card')).toBeInTheDocument();
    openTab('Words');
    expect(mode('Questions')).toHaveAttribute('aria-pressed', 'true');
    openTab('Size charts');
    expect(mode('Result')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('preview-frame')).toBeInTheDocument();
  });

  it('editing the chart updates the preview result', async () => {
    await renderScreen();
    await screen.findByLabelText('Recommended size');
    openChart();
    fireEvent.change(screen.getByLabelText('Row 1 Chest'), { target: { value: '88' } });
    await waitFor(() => expect(previewCalls().at(-1)[2].chart[0].chest).toBe(88));
  });

  it('follows the chart editor: Men tab → men chart and men sample shopper', async () => {
    await renderScreen();
    await screen.findByLabelText('Recommended size');
    openChart();
    fireEvent.click(screen.getByRole('button', { name: 'Man (1)' }));
    await waitFor(() => expect(previewCalls().at(-1)[2].answers).toMatchObject({ gender: 'men', heightCm: 175, weightKg: 72 }));
    expect(previewCalls().at(-1)[2].chart).toEqual(SETTINGS.charts.men);
  });

  it('shows the backend error in the result', async () => {
    apiSend.mockRejectedValue(new Error('This size chart is empty'));
    await renderScreen();
    expect(await screen.findByText('This size chart is empty')).toBeInTheDocument();
  });

  it('both charts empty → explains shoppers will not see the button', async () => {
    apiGet.mockResolvedValue({ settings: { ...SETTINGS, charts: { women: [], men: [] } } });
    await renderScreen();
    openTab('Button');
    expect(await screen.findByText(/Both size charts are empty/)).toBeInTheDocument();
  });
});

describe('button on the product page', () => {
  it('button text and caption are edited in the admin, shown in the preview and saved', async () => {
    await renderScreen();
    openTab('Button');
    expect(screen.queryByLabelText('Card heading')).toBeNull(); // the reel-style button has no heading
    fireEvent.change(screen.getByLabelText('Caption under the button'), { target: { value: 'Answer 3 questions' } });
    fireEvent.change(screen.getByLabelText('Button text'), { target: { value: 'Check size' } });
    const card = screen.getByTestId('preview-card');
    expect(card.querySelector('.sfp-trigger')).toHaveTextContent('Check size');
    expect(card.querySelector('.sfp-caption')).toHaveTextContent('Answer 3 questions');
    const s = await saved();
    expect(s.cardText).toBe('Answer 3 questions');
    expect(s.buttonText).toBe('Check size');
  });

  it('empty fields show the default words in the preview', async () => {
    await renderScreen();
    openTab('Button');
    fireEvent.change(screen.getByLabelText('Button text'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Caption under the button'), { target: { value: '' } });
    const card = screen.getByTestId('preview-card');
    expect(card.querySelector('.sfp-trigger')).toHaveTextContent('Find my ideal size');
    expect(card.querySelector('.sfp-caption')).toHaveTextContent('3 quick questions · takes 20 seconds');
  });

  it('button style and three corner choices: shown in the preview and saved', async () => {
    await renderScreen();
    openTab('Button');
    const cta = () => screen.getByTestId('preview-card').querySelector('.sfp-trigger');
    const corners = within(screen.getByRole('group', { name: 'Button corners' }));
    expect(cta().style.borderRadius).toBe('999px');
    expect(corners.getByRole('button', { name: 'Pill' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Outline' }));
    fireEvent.click(corners.getByRole('button', { name: 'Rounded' }));
    expect(cta().className).toMatch(/is-outline/);
    expect(cta().style.borderRadius).toBe('8px');
    fireEvent.click(screen.getByRole('button', { name: 'Soft' }));
    expect(cta().className).toMatch(/is-soft/);
    fireEvent.click(corners.getByRole('button', { name: 'Square' }));
    expect(cta().style.borderRadius).toBe('0px');
    expect(corners.getByRole('button', { name: 'Square' })).toHaveAttribute('aria-pressed', 'true');
    const s = await saved();
    expect(s.buttonStyle).toBe('soft');
    expect(s.buttonRadius).toBe(0);
  });

  it('an older custom corner value is kept and named plainly', async () => {
    apiGet.mockResolvedValue({ settings: { ...SETTINGS, buttonRadius: 12 } });
    await renderScreen();
    openTab('Button');
    const corners = within(screen.getByRole('group', { name: 'Button corners' }));
    ['Square', 'Rounded', 'Pill'].forEach((n) => expect(corners.getByRole('button', { name: n })).toHaveAttribute('aria-pressed', 'false'));
    expect(screen.getByText('12 px corners')).toBeInTheDocument();
    expect(screen.getByTestId('preview-card').querySelector('.sfp-trigger').style.borderRadius).toBe('12px');
  });

  it('corner helpers', () => {
    const { radiusLabel, radiusValue } = require('../app/admin/screens/SizeFinder');
    expect(radiusLabel(0)).toBe('Square');
    expect(radiusLabel(undefined)).toBe('Round');
    expect(radiusLabel(30)).toBe('Round');
    expect(radiusValue('x')).toBe(24);
    expect(cornerName(undefined)).toBe('Pill');
    expect(cornerName(8)).toBe('Rounded');
    expect(cornerName(5)).toBe('5 px corners');
  });
});

describe('preview component (also used without the simple controls)', () => {
  const S = JSON.parse(JSON.stringify(SETTINGS));
  it('two previews: the button, and the sheet with Base / Height & weight / Build / Creating / Result', async () => {
    const { container } = render(<SizeFinderPreview shop={SHOP} settings={S} />);
    await screen.findByLabelText('Recommended size');
    expect(screen.getByText('Button on the product page', { selector: '.sfp-blocktitle' })).toBeInTheDocument();
    expect(screen.getByText('Size preview', { selector: '.sfp-blocktitle' })).toBeInTheDocument();
    const frame = () => screen.getByTestId('preview-frame');
    expect(frame()).toHaveTextContent('Find my size');
    expect(frame()).toHaveTextContent('Change my avatar');
    fireEvent.click(screen.getByRole('button', { name: 'Base' }));
    expect(frame()).toHaveTextContent('Choose your avatar base');
    expect(Array.from(container.querySelectorAll('.sfp-row .sfp-rlabel')).map((e) => e.textContent)).toEqual(['Man', 'Woman']);
    expect(container.querySelectorAll('.sfp-dot')).toHaveLength(4);
    expect(frame()).toHaveTextContent('Your data stays private and secure');
    fireEvent.click(screen.getByRole('button', { name: 'Height & weight' }));
    expect(frame()).toHaveTextContent('Enter your height and weight');
    expect(container.querySelector('.sfp-live')).toHaveTextContent('Likely size M');
    fireEvent.click(screen.getByRole('button', { name: 'Build' }));
    expect(Array.from(container.querySelectorAll('.sfp-build b')).map((e) => e.textContent)).toEqual(['Slim', 'Athletic', 'Balanced', 'Broad']);
    expect(container.querySelector('.sfp-build.on')).toHaveTextContent('Balanced');
    fireEvent.click(screen.getByRole('button', { name: 'Creating' }));
    expect(frame()).toHaveTextContent('Creating your avatar');
    expect(container.querySelector('.sfp-pedestal')).not.toBeNull();
  });

  it('Woman / Man switch changes the sample shopper, the backend sample and the mannequin', async () => {
    const { container } = render(<SizeFinderPreview shop={SHOP} settings={S} />);
    await screen.findByLabelText('Recommended size');
    const group = screen.getByRole('group', { name: 'Sample shopper' });
    expect(within(group).getByRole('button', { name: 'Woman' })).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.sfp-avatar svg')).toHaveAttribute('data-gender', 'women');
    fireEvent.click(within(group).getByRole('button', { name: 'Man' }));
    await waitFor(() => expect(apiSend.mock.calls.filter(([u]) => u.endsWith('/preview')).at(-1)[2].answers)
      .toMatchObject({ gender: 'men', heightCm: 175, weightKg: 72 }));
    expect(container.querySelector('.sfp-avatar svg')).toHaveAttribute('data-gender', 'men');
    expect(container.querySelector('.sfp-shopperstats')).toHaveTextContent('175 cm72 kgBalanced');
    expect(container.querySelector('.sfp-avatar .sfp-garment')).toHaveAttribute('data-cut', 'men');
    expect(screen.getByTestId('preview-frame')).toHaveTextContent('Cotton Kurta₹1,499');
    fireEvent.click(within(group).getByRole('button', { name: 'Woman' }));
    expect(container.querySelector('.sfp-avatar .sfp-garment')).toHaveAttribute('data-cut', 'women');
    expect(screen.getByTestId('preview-frame')).toHaveTextContent('Floral Cotton Kurti₹1,299');
  });
});

describe('size advisor words and options', () => {
  it('words are edited in the admin, shown in the preview (which jumps to that screen) and saved', async () => {
    await renderScreen();
    await screen.findByLabelText('Recommended size');
    const frame = () => screen.getByTestId('preview-frame');
    openWords();
    fireEvent.focus(screen.getByLabelText('Man label'));
    fireEvent.change(screen.getByLabelText('Man label'), { target: { value: 'Gents' } });
    expect(frame()).toHaveTextContent('Gents');
    openChart();
    expect(screen.getByRole('button', { name: 'Gents (1)' })).toBeInTheDocument(); // chart tab follows
    openWords();
    fireEvent.focus(screen.getByLabelText('Step 3 heading'));
    fireEvent.change(screen.getByLabelText('Step 3 heading'), { target: { value: 'Your body type' } });
    expect(frame()).toHaveTextContent('Your body type');
    fireEvent.focus(screen.getByLabelText('Creating heading'));
    fireEvent.change(screen.getByLabelText('Creating heading'), { target: { value: 'Building you' } });
    expect(frame()).toHaveTextContent('Building you');
    fireEvent.focus(screen.getByLabelText('Add to cart button'));
    fireEvent.change(screen.getByLabelText('Add to cart button'), { target: { value: 'Buy {size} now' } });
    expect(frame()).toHaveTextContent('Buy M now');
    fireEvent.focus(screen.getByLabelText('Privacy note'));
    fireEvent.change(screen.getByLabelText('Privacy note'), { target: { value: 'Never shared' } });
    expect(frame()).toHaveTextContent('Never shared');
    const s = await saved();
    expect(s.texts).toMatchObject({ menLabel: 'Gents', step3Title: 'Your body type', creatingTitle: 'Building you', addToBagText: 'Buy {size} now', privacyText: 'Never shared' });
  });

  it('on/off extras hide them in the preview and are saved', async () => {
    const { container } = render(<SizeFinderScreen shop={SHOP} />);
    await screen.findByLabelText('Recommended size');
    openTab('Extras');
    fireEvent.click(screen.getByRole('switch', { name: 'Show Likely size' }));
    expect(container.querySelector('.sfp-live')).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Show Add to cart button' }));
    expect(screen.getByTestId('preview-frame')).toHaveTextContent('Select size M');
    const s = await saved();
    expect(s.options).toMatchObject({ liveEstimate: false, addToBag: false, rememberSize: true, sizeChart: true });
  });

  it('Reset to default words appears once a word is changed and puts them back', async () => {
    await renderScreen();
    openWords();
    expect(screen.queryByRole('button', { name: 'Reset to default words' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Panel title'), { target: { value: 'Size help' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset to default words' }));
    expect(screen.getByLabelText('Panel title')).toHaveValue('Find my size');
    const s = await saved();
    expect(s.texts).toEqual({});
  });
});

describe('on / off', () => {
  it('Off: no settings, only a message and the button shoppers would see; turning it on shows everything', async () => {
    apiGet.mockResolvedValue({ settings: { ...JSON.parse(JSON.stringify(SETTINGS)), enabled: false } });
    render(<SizeFinderScreen shop={SHOP} />);
    await screen.findByText('Find my size is off');
    expect(screen.queryByRole('group', { name: 'Size charts' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Find my size' })).toBeNull(); // no tabs
    expect(screen.queryByRole('group', { name: 'What shoppers see' })).toBeNull();
    expect(screen.getByTestId('preview-card')).toHaveTextContent('Find my size'); // the button it would add
    fireEvent.click(screen.getByRole('switch', { name: 'Turn on Find my size' }));
    expect(await screen.findByRole('group', { name: 'Size charts' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'What shoppers see' })).toBeInTheDocument();
    expect(apiSend.mock.calls[0][2].settings.enabled).toBe(true); // saved at once
  });

  it('switching Off hides the settings and saves enabled: false', async () => {
    await renderScreen();
    fireEvent.click(screen.getByRole('switch', { name: 'Turn on Find my size' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Size charts' })).toBeNull());
    expect(screen.queryByRole('group', { name: 'What shoppers see' })).toBeNull();
    expect(apiSend.mock.calls[0][2].settings.enabled).toBe(false);
  });
});

describe('preview highlights the field being edited', () => {
  const lit = () => Array.from(document.querySelectorAll('.sfp .is-hl'));

  it('nothing at first; each field lights up its own part', async () => {
    await renderScreen();
    await screen.findByLabelText('Recommended size');
    expect(lit()).toHaveLength(0);

    openTab('Button');
    fireEvent.focus(screen.getByLabelText('Caption under the button'));
    expect(lit().map((e) => e.className)).toEqual([expect.stringContaining('sfp-caption')]);

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Outline' }));
    expect(lit()).toHaveLength(1);
    expect(lit()[0].className).toContain('sfp-trigger');

    // Woman label → only the Woman row on the avatar base screen
    openWords();
    fireEvent.focus(screen.getByLabelText('Woman label'));
    expect(lit()).toHaveLength(1);
    expect(lit()[0]).toHaveTextContent('Woman');
    fireEvent.focus(screen.getByLabelText('Man label'));
    expect(lit()[0]).toHaveTextContent('Man');

    fireEvent.focus(screen.getByLabelText('Step 2 heading'));
    expect(lit()[0].className).toContain('sfp-title');
    expect(lit()[0]).toHaveTextContent('Enter your height and weight');
  });

  it('switches and the size chart light up their parts and open the right screen', async () => {
    await renderScreen();
    await screen.findByLabelText('Recommended size');

    openTab('Extras');
    fireEvent.mouseDown(screen.getByRole('switch', { name: 'Show Remember my size' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Show Remember my size' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Show Remember my size' })); // back on
    expect(lit()[0].className).toContain('sfp-check');

    openChart();
    fireEvent.focus(screen.getByLabelText('Row 1 Chest'));
    await screen.findByLabelText('Recommended size'); // jumped to the result
    expect(lit().map((e) => e.className.split(' ')[0])).toEqual(['sfp-sizes']);

    fireEvent.mouseDown(screen.getByRole('button', { name: 'in' }));
    expect(lit().every((e) => e.className.includes('sfp-units'))).toBe(true);
    expect(lit()).toHaveLength(2);

    openTab('Button');
    fireEvent.focus(screen.getByLabelText('Product tag')); // the whole product-page block
    expect(lit()[0].className).toContain('sfp-page');
  });
});

describe('preview design', () => {
  it('Desktop / Phone, inches and pounds on the height & weight screen', async () => {
    const { container } = render(<SizeFinderScreen shop={SHOP} />);
    await screen.findByLabelText('Recommended size');
    fireEvent.click(screen.getByRole('button', { name: 'Phone' }));
    expect(container.querySelector('.sfp-stage').className).toMatch(/is-mobile/);
    previewMode('Questions');
    expect(Array.from(container.querySelectorAll('.sfp-fval')).map((e) => e.textContent)).toEqual(['162 cm', '60 kg']);
    openChart();
    fireEvent.click(screen.getByRole('button', { name: 'in' }));
    previewMode('Questions');
    expect(Array.from(container.querySelectorAll('.sfp-fval')).map((e) => e.textContent)).toEqual(['5′ 4″', '132 lb']);
  });

  it('desktop shows a browser window with the store address; mobile a phone', async () => {
    const { container } = render(<SizeFinderScreen shop={SHOP} />);
    await screen.findByLabelText('Recommended size');
    expect(container.querySelector('.sfp-device.is-desktop .sfp-url')).toHaveTextContent('yourstore.com/products/floral-cotton-kurti');
    fireEvent.click(screen.getByRole('button', { name: 'Phone' }));
    expect(container.querySelector('.sfp-device.is-mobile .sfp-phonebar')).not.toBeNull();
    expect(screen.getByTestId('preview-frame')).toHaveAttribute('inert');
  });
});

describe('pinned preview', () => {
  const { fitScale } = require('../app/admin/screens/SizeFinder');
  it('fits: full size when it fits, zoomed out to the screen height when taller, never below 85%', () => {
    expect(fitScale(500, 900)).toBe(1);
    expect(fitScale(620, 600)).toBe(0.916); // (600 - 32) / 620
    expect(fitScale(3000, 600)).toBe(0.85);
    expect(fitScale(0, 600)).toBe(1);
  });
  it('the preview column has no scroll bar of its own', async () => {
    const { container } = render(<SizeFinderScreen shop={SHOP} />);
    await screen.findByRole('switch', { name: 'Turn on Find my size' });
    const css = Array.from(container.querySelectorAll('style')).map((s) => s.textContent).join('');
    expect(container.querySelector('.lo-dk .sf-side')).not.toBeNull(); // the page's dark side stays on screen
    expect(css).not.toMatch(/\.(sf-side|sf-fit)\{[^}]*overflow(-y)?:(auto|scroll)/);
    expect(container.querySelector('.sf-fit')).not.toBeNull();
  });
});

describe('dressed avatar in the preview', () => {
  it('the result avatar wears the sample kurta, with a "Wearing" chip for the size', async () => {
    const { container } = render(<SizeFinderScreen shop={SHOP} />);
    await screen.findByLabelText('Recommended size');
    const frame = screen.getByTestId('preview-frame');
    expect(frame.querySelector('.sfp-avatar .sfp-garment')).toHaveAttribute('data-kind', 'kurta');
    expect(frame.querySelector('.sfp-wearing')).toHaveTextContent('Wearing M');
    expect(container.querySelector('.sfp-wear')).toBeNull();
  });
});
