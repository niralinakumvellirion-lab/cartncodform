/**
 * Phase 126 — Shoppable reels admin: list, upload (staged upload to Shopify), edit, delete, settings.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import ReelsScreen, { fileProblem } from '../app/admin/screens/Reels';
import { failText } from '../app/admin/screens/ReelSources';

const SHOP = 's.myshopify.com';
const REEL = {
  id: 'r1', status: 'ready', videoUrl: 'https://cdn/v.mp4', posterUrl: 'https://cdn/p.jpg', caption: 'New drop',
  productIds: ['1'], products: [{ id: '1', title: 'Linen kurta', image: '' }], pages: ['home'], enabled: true,
  views: 12, productTaps: 3, addToCarts: 1,
};
const LIST = { reels: [REEL], config: { enabled: true, layout: 'stories', title: 'Watch & shop' }, limit: 5, maxProducts: 3 };

function chooseUpload() {
  fireEvent.click(screen.getByRole('button', { name: 'Upload a video' }));
}
// Phase 191: a reel's pages, products, order and Delete open under it; the look is on its own tab.
const openReel = (name = 'New drop') => fireEvent.click(screen.getByRole('button', { name }));
const openLook = () => fireEvent.click(within(screen.getByRole('group', { name: 'Reels' })).getByRole('button', { name: 'Look' }));

const show = () => render(<ReelsScreen shop={SHOP} />);

let xhrs;
class FakeXHR {
  constructor() { this.upload = {}; xhrs.push(this); }
  open(method, url) { this.method = method; this.url = url; }
  send(form) { this.form = form; }
}

// jsdom never loads video metadata: skip the length check (readDuration gives null without object URLs).
beforeAll(() => { global.URL.createObjectURL = undefined; });

beforeEach(() => {
  jest.clearAllMocks();
  xhrs = [];
  global.XMLHttpRequest = FakeXHR;
  apiGet.mockResolvedValue(LIST);
  window.shopify = { resourcePicker: jest.fn().mockResolvedValue([{ id: 'gid://shopify/Product/7', title: 'Silk saree', images: [] }]) };
});

test('fileProblem refuses non-videos, big and long files', () => {
  expect(fileProblem({ type: 'image/png', size: 1 }, null)).toMatch(/MP4/);
  expect(fileProblem({ type: 'video/mp4', size: 101 * 1024 * 1024 }, null)).toMatch(/100 MB/);
  expect(fileProblem({ type: 'video/mp4', size: 1000 }, 61)).toMatch(/60 seconds/);
  expect(fileProblem({ type: 'video/mp4', size: 1000 }, 30)).toBe('');
});

test('the note asks for the Reels block only on pages that need it, and the Look tab offers the rest', async () => {
  apiGet.mockResolvedValue({ ...LIST, seen: { home: false, product: false } });
  show();
  expect(await screen.findByText('Add the Reels block to your home page.')).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'Add to home page' })).toHaveLength(1);
  openLook();
  expect(screen.getAllByRole('link', { name: 'Add to home page' })).toHaveLength(1);
  expect(screen.getByRole('link', { name: 'Add to product page' })).toBeInTheDocument();
});

test('once the block is seen on the store the note goes and the page says so', async () => {
  apiGet.mockResolvedValue({ ...LIST, seen: { home: true, product: false } });
  show();
  await screen.findByText('Linen kurta');
  expect(screen.queryByRole('link', { name: 'Add to home page' })).toBeNull();
  openLook();
  expect(screen.getByText('Added')).toBeInTheDocument();
});

test('without a limit the number of reels stands in the tab, once (phase 174)', async () => {
  apiGet.mockResolvedValue({ ...LIST, limit: null });
  show();
  expect(await screen.findByRole('button', { name: /^Your reels\s*1$/ })).toBeInTheDocument();
  expect(screen.queryByText(/1 reels?$/)).toBeNull();
});

test('lists reels with products, stats and status', async () => {
  show();
  expect(await screen.findByText('Linen kurta')).toBeInTheDocument();
  expect(screen.getByText('12 views · 3 product taps · 1 added to cart')).toBeInTheDocument();
  expect(screen.getByRole('switch', { name: 'Show New drop' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByText('1 of 5 reels')).toBeInTheDocument();
  expect(apiGet).toHaveBeenCalledWith(`/api/reels/${SHOP}`);
});

test('upload: target from backend, file to Shopify, then the reel is saved', async () => {
  apiSend.mockImplementation((path) => {
    if (path.endsWith('/upload-target')) return Promise.resolve({ target: { url: 'https://upload', resourceUrl: 'https://res/1', parameters: [{ name: 'key', value: 'abc' }] } });
    return Promise.resolve({ reel: { ...REEL, id: 'r2', status: 'processing', caption: '', productIds: ['7'], pages: ['home', 'product'] } });
  });
  show();
  await screen.findByText('Linen kurta');
  chooseUpload();
  const file = new File(['x'], 'reel.mp4', { type: 'video/mp4' });
  fireEvent.change(screen.getByTestId('reel-file'), { target: { files: [file] } });

  await waitFor(() => expect(xhrs).toHaveLength(1));
  expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/upload-target`, 'POST', expect.objectContaining({ filename: 'reel.mp4', mimeType: 'video/mp4', fileSize: 1 }));
  expect(xhrs[0].url).toBe('https://upload');
  expect(xhrs[0].form.get('key')).toBe('abc');
  expect(xhrs[0].form.get('file')).toBeTruthy();
  xhrs[0].status = 204;
  xhrs[0].onload();

  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByText('Uploaded');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add products' }));
  await within(dialog).findByText('Silk saree');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save reel' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}`, 'POST', expect.objectContaining({
    resourceUrl: 'https://res/1', productIds: ['7'], pages: ['home', 'product'],
  })));
  expect(await screen.findByText(/Reel added/)).toBeInTheDocument();
});

test('missing permission shows the approve banner', async () => {
  apiSend.mockResolvedValue({ needsPermission: true, error: 'x' });
  show();
  await screen.findByText('Linen kurta');
  chooseUpload();
  fireEvent.change(screen.getByTestId('reel-file'), { target: { files: [new File(['x'], 'a.mp4', { type: 'video/mp4' })] } });
  expect(await screen.findByText('Approve permission to save videos.')).toBeInTheDocument();
  expect(xhrs).toHaveLength(0);
});

test('hide, pages and delete call the API', async () => {
  apiSend.mockImplementation((path, method, body) => Promise.resolve(method === 'DELETE' ? { ok: true } : { reel: { ...REEL, ...body } }));
  show();
  await screen.findByText('Linen kurta');
  fireEvent.click(screen.getByRole('switch', { name: 'Show New drop' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/r1`, 'PATCH', { enabled: false }));
  openReel();
  fireEvent.click(screen.getByLabelText('Product pages'));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/r1`, 'PATCH', { pages: ['home', 'product'] }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete reel' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/r1`, 'DELETE'));
  expect(await screen.findByText('Reel deleted.')).toBeInTheDocument();
});

test('the last page cannot be unticked', async () => {
  show();
  await screen.findByText('Linen kurta');
  openReel();
  fireEvent.click(screen.getByLabelText('Home page'));
  expect(await screen.findByText('A reel needs at least one page. Hide it instead.')).toBeInTheDocument();
  expect(apiSend).not.toHaveBeenCalled();
});

test('settings save the layout', async () => {
  apiSend.mockResolvedValue({ config: { enabled: true, layout: 'carousel', title: 'Watch & shop' } });
  show();
  await screen.findByText('Linen kurta');
  openLook();
  fireEvent.click(screen.getByRole('radio', { name: 'Carousel' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/config`, 'PUT', { enabled: true, layout: 'carousel', title: 'Watch & shop' }));
});

test('at the plan limit, upload is off', async () => {
  apiGet.mockResolvedValue({ ...LIST, limit: 1 });
  show();
  expect(await screen.findByText('Your plan allows 1 reel.')).toBeInTheDocument();
  ['From Instagram', 'Paste a link', 'Upload a video'].forEach((name) => expect(screen.getByRole('button', { name })).toBeDisabled());
});


describe('phase 127: link and Instagram', () => {
  test('paste an Instagram reel link: hint, then saved with products', async () => {
    apiSend.mockResolvedValue({ reel: { ...REEL, id: 'r9', source: 'embed', permalink: 'https://www.instagram.com/reel/ABCDE12/', caption: '' } });
    show();
    await screen.findByText('Linen kurta');
    fireEvent.click(screen.getByRole('button', { name: 'Paste a link' }));
    const dialog = await screen.findByRole('dialog', { name: 'Paste a reel link' });
    fireEvent.change(within(dialog).getByLabelText('Link'), { target: { value: 'https://www.instagram.com/reel/ABCDE12/' } });
    expect(within(dialog).getByText(/plays in Instagram’s own player/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add products' }));
    await within(dialog).findByText('Silk saree');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add reel' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/from-link`, 'POST',
      { url: 'https://www.instagram.com/reel/ABCDE12/', productIds: ['7'], pages: ['home', 'product'], caption: '' }, 120000));
    expect(await screen.findByText('Instagram link')).toBeInTheDocument();
    openReel('Linen kurta'); // the new one has no caption
    expect(screen.getByRole('link', { name: 'View on Instagram' })).toBeInTheDocument();
  });

  test('an account link is explained and cannot be saved', async () => {
    show();
    await screen.findByText('Linen kurta');
    fireEvent.click(screen.getByRole('button', { name: 'Paste a link' }));
    const dialog = await screen.findByRole('dialog', { name: 'Paste a reel link' });
    fireEvent.change(within(dialog).getByLabelText('Link'), { target: { value: 'https://www.instagram.com/mystore/' } });
    expect(within(dialog).getByText(/That is an account link/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Add reel' })).toBeDisabled();
  });

  test('Instagram connected: pick reels and add them', async () => {
    apiGet.mockImplementation((path) => {
      if (path.endsWith('/instagram')) return Promise.resolve({ configured: true, connected: true, username: 'mystore' });
      if (path.includes('/instagram/media')) return Promise.resolve({ items: [
        { id: '11', caption: 'Diwali drop', thumbnail: 'https://t/1.jpg', imported: false },
        { id: '12', caption: 'Old one', thumbnail: '', imported: true },
      ], after: null });
      return Promise.resolve(LIST);
    });
    apiSend.mockResolvedValue({ reel: { ...REEL, id: 'r11', source: 'instagram', status: 'processing', caption: 'Diwali drop' } });
    show();
    await screen.findByText('Linen kurta');
    fireEvent.click(screen.getByRole('button', { name: 'From Instagram' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add reels from Instagram' });
    expect(await within(dialog).findByText('Diwali drop')).toBeInTheDocument();
    expect(within(dialog).getByText('Added')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByLabelText(/^Add /));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add 1 reel' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`/api/reels/${SHOP}/instagram/import`, 'POST',
      { mediaId: '11', productIds: [], pages: ['home', 'product'], caption: '' }, 120000));
    expect(await screen.findByText('From Instagram', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('1 reel added from Instagram.')).toBeInTheDocument();
  });

  test('Instagram not connected shows Connect; not set up offers paste a link', async () => {
    apiGet.mockImplementation((path) => (path.endsWith('/instagram')
      ? Promise.resolve({ configured: false, connected: false, username: '' }) : Promise.resolve(LIST)));
    show();
    await screen.findByText('Linen kurta');
    fireEvent.click(screen.getByRole('button', { name: 'From Instagram' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add reels from Instagram' });
    expect(await within(dialog).findByText(/coming soon/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Paste a link' }));
    expect(await screen.findByRole('dialog', { name: 'Paste a reel link' })).toBeInTheDocument();
  });
});

describe('phase 132: Connect Instagram', () => {
  const media = (id, caption) => ({ id, caption, thumbnail: '', imported: false });
  async function openInstagram() {
    show();
    await screen.findByText('Linen kurta');
    fireEvent.click(screen.getByRole('button', { name: 'From Instagram' }));
    return screen.findByRole('dialog', { name: 'Add reels from Instagram' });
  }

  test('one shared account: its name, no account list', async () => {
    apiGet.mockImplementation((path) => {
      if (path.endsWith('/instagram')) return Promise.resolve({ configured: true, connected: true, username: 'mystore', accounts: [{ id: '99', username: 'mystore' }] });
      if (path.includes('/instagram/media')) return Promise.resolve({ items: [media('11', 'Diwali drop')], after: null });
      return Promise.resolve(LIST);
    });
    const dialog = await openInstagram();
    expect(await within(dialog).findByText('@mystore')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Instagram account')).toBeNull();
  });

  test('several shared accounts: choosing one lists its reels, and Load more stays on it', async () => {
    apiGet.mockImplementation((path) => {
      if (path.endsWith('/instagram')) return Promise.resolve({ configured: true, connected: true, username: 'mystore', accounts: [{ id: '99', username: 'mystore' }, { id: '100', username: 'mystore.kids' }] });
      if (path.endsWith('/media?after=CUR&account=100')) return Promise.resolve({ items: [media('22', 'Kids two')], after: null });
      if (path.endsWith('/media?account=100')) return Promise.resolve({ items: [media('21', 'Kids one')], after: 'CUR' });
      if (path.endsWith('/media')) return Promise.resolve({ items: [media('11', 'Diwali drop')], after: null });
      return Promise.resolve(LIST);
    });
    const dialog = await openInstagram();
    expect(await within(dialog).findByText('Diwali drop')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Instagram account'), { target: { value: '100' } });
    expect(await within(dialog).findByText('Kids one')).toBeInTheDocument();
    expect(within(dialog).queryByText('Diwali drop')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Load more' }));
    expect(await within(dialog).findByText('Kids two')).toBeInTheDocument();
    expect(within(dialog).getByText('Kids one')).toBeInTheDocument();
  });

  test('a network error while adding keeps the picked reels on screen', async () => {
    apiGet.mockImplementation((path) => {
      if (path.endsWith('/instagram')) return Promise.resolve({ configured: true, connected: true, username: 'mystore', accounts: [{ id: '99', username: 'mystore' }] });
      if (path.includes('/instagram/media')) return Promise.resolve({ items: [media('11', 'Diwali drop')], after: null });
      return Promise.resolve(LIST);
    });
    apiSend.mockRejectedValue(new Error('We could not reach ShopiReachBoost. Check your connection and try again.'));
    const dialog = await openInstagram();
    fireEvent.click(await within(dialog).findByLabelText(/^Add /));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add 1 reel' }));
    expect(await within(dialog).findByText(/Check your connection/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Add 1 reel' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Connect Instagram' })).toBeNull();
  });

  test('a lost connection brings Connect Instagram back', async () => {
    apiGet.mockImplementation((path) => {
      if (path.endsWith('/instagram')) return Promise.resolve({ configured: true, connected: true, username: 'mystore', accounts: [{ id: '99', username: 'mystore' }] });
      if (path.includes('/instagram/media')) return Promise.reject(new Error('Your Instagram connection expired. Connect it again.'));
      return Promise.resolve(LIST);
    });
    const dialog = await openInstagram();
    expect(await within(dialog).findByRole('button', { name: 'Connect Instagram' })).toBeInTheDocument();
    expect(within(dialog).getByText(/connection expired/)).toBeInTheDocument();
  });

  describe('phase 134: reels are copied one by one', () => {
    const IMPORT = `/api/reels/${SHOP}/instagram/import`;
    const NO_FILE = 'Instagram gave no video file, often due to its music.';
    const added = (id) => ({ reel: { ...REEL, id: `r${id}`, source: 'instagram', status: 'processing', caption: `Reel ${id}` } });
    async function pickThree() {
      apiGet.mockImplementation((path) => {
        if (path.endsWith('/instagram')) return Promise.resolve({ configured: true, connected: true, username: 'mystore', accounts: [{ id: '99', username: 'mystore' }] });
        if (path.includes('/instagram/media')) return Promise.resolve({ items: [media('11', 'One'), media('12', 'Two'), media('13', 'Three')], after: null });
        return Promise.resolve({ ...LIST, limit: 25 });
      });
      const dialog = await openInstagram();
      (await within(dialog).findAllByLabelText(/^Add /)).forEach((box) => fireEvent.click(box));
      fireEvent.click(within(dialog).getByRole('button', { name: 'Add 3 reels' }));
      return dialog;
    }
    const sentIds = () => apiSend.mock.calls.filter((c) => c[0] === IMPORT).map((c) => c[2].mediaId);

    test('one request at a time, with its place in the row on the button', async () => {
      const finish = [];
      apiSend.mockImplementation((_p, _m, b) => new Promise((r) => { finish.push(() => r(added(b.mediaId))); }));
      const dialog = await pickThree();
      expect(await within(dialog).findByRole('button', { name: 'Adding 1 of 3…' })).toBeDisabled();
      expect(sentIds()).toEqual(['11']);
      finish[0]();
      await within(dialog).findByRole('button', { name: 'Adding 2 of 3…' });
      expect(within(dialog).getByText('Added')).toBeInTheDocument();
      finish[1]();
      await within(dialog).findByRole('button', { name: 'Adding 3 of 3…' });
      finish[2]();
      expect(await screen.findByText('3 reels added from Instagram.')).toBeInTheDocument();
      expect(sentIds()).toEqual(['11', '12', '13']);
    });

    test('shows why some were not added and offers their links', async () => {
      apiSend.mockImplementation((_p, _m, b) => {
        if (b.asLink) return Promise.resolve({ reel: { ...REEL, id: 'r12', source: 'embed', permalink: 'https://www.instagram.com/reel/ABCDE12/' } });
        if (b.mediaId === '12') return Promise.resolve({ noFile: true, error: NO_FILE });
        if (b.mediaId === '13') return Promise.reject(new Error('The video is over 100 MB. Use a shorter or smaller video.'));
        return Promise.resolve(added(b.mediaId));
      });
      const dialog = await pickThree();
      expect(await within(dialog).findByText(`2 of 3 not added. ${NO_FILE} The video is over 100 MB. Use a shorter or smaller video.`)).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Add 2 reels' })).toBeInTheDocument(); // both stay picked
      fireEvent.click(within(dialog).getByRole('button', { name: 'Add it by link' }));
      await waitFor(() => expect(apiSend).toHaveBeenLastCalledWith(IMPORT, 'POST',
        { mediaId: '12', asLink: true, productIds: [], pages: ['home', 'product'], caption: '' }, 120000));
      expect(await screen.findByText('1 reel added from Instagram.')).toBeInTheDocument();
      expect(screen.getByText('Instagram link')).toBeInTheDocument();
    });

    test('one reel: just the reason', () => {
      expect(failText([{ error: NO_FILE }], 1)).toBe(NO_FILE);
      expect(failText([{ error: 'A.' }, { error: 'A.' }], 4)).toBe('2 of 4 not added. A.');
    });

    test('a lost connection or a full plan stops the rest', async () => {
      apiSend.mockRejectedValue(Object.assign(new Error('Your Instagram connection expired. Connect it again.'), { field: 'instagram' }));
      const dialog = await pickThree();
      expect(await within(dialog).findByRole('button', { name: 'Connect Instagram' })).toBeInTheDocument();
      expect(sentIds()).toEqual(['11']);
    });

    test('closing the window stops after the reel being copied, which is still listed', async () => {
      let finish;
      apiSend.mockImplementation((_p, _m, b) => new Promise((r) => { finish = () => r(added(b.mediaId)); }));
      const dialog = await pickThree();
      await within(dialog).findByRole('button', { name: 'Adding 1 of 3…' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      finish();
      expect(await screen.findByText('From Instagram', { selector: 'span' })).toBeInTheDocument();
      await new Promise((r) => setTimeout(r, 50));
      expect(sentIds()).toEqual(['11']);
    });
  });
});

describe('phase 128: previews', () => {
  test('Watch opens the player with the video and tagged products', async () => {
    show();
    await screen.findByText('Linen kurta');
    fireEvent.click(screen.getByRole('button', { name: 'Watch this reel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preview' });
    const video = within(dialog).getByTestId('reel-preview-stage').querySelector('video');
    expect(video.getAttribute('src')).toBe('https://cdn/v.mp4');
    expect(within(dialog).getAllByText('Linen kurta').length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: 'Add to cart' })).toBeDisabled();
  });

  test('an Instagram link reel plays in Instagram’s player', async () => {
    apiGet.mockResolvedValue({ ...LIST, reels: [{ ...REEL, source: 'embed', videoUrl: '', embedUrl: 'https://www.instagram.com/reel/ABCDE12/embed/' }] });
    show();
    await screen.findByText('Linen kurta');
    fireEvent.click(screen.getByRole('button', { name: 'Watch this reel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Preview' });
    expect(within(dialog).getByTitle('Instagram reel').getAttribute('src')).toBe('https://www.instagram.com/reel/ABCDE12/embed/');
  });

  test('phone preview follows layout, title and on/off before saving', async () => {
    show();
    await screen.findByText('Linen kurta');
    const phone = screen.getByTestId('section-preview');
    expect(within(phone).getByText('Watch & shop')).toBeInTheDocument();
    expect(within(phone).getByRole('button', { name: 'Preview: New drop' })).toBeInTheDocument();
    openLook();
    fireEvent.change(screen.getByLabelText('Title above the reels'), { target: { value: 'Shop the look' } });
    expect(within(phone).getByText('Shop the look')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Carousel' }));
    expect(within(phone).getByRole('button', { name: 'Preview: New drop' }).style.width).toBe('96px');
    expect(apiSend).not.toHaveBeenCalled();
    // Phase 153: the switch saves on its own and leaves the unsaved title alone.
    apiSend.mockResolvedValueOnce({ config: { enabled: false, layout: 'stories', title: 'Watch & shop' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Turn on Reels' }));
    expect(await within(phone).findByText(/Reels are switched off/)).toBeInTheDocument();
    expect(apiSend).toHaveBeenCalledTimes(1);
    expect(apiSend.mock.calls[0].slice(1)).toEqual(['PUT', { enabled: false }]);
    expect(screen.getByLabelText('Title above the reels')).toHaveValue('Shop the look');
    fireEvent.click(within(phone).getByRole('button', { name: 'Preview: New drop' }));
    expect(await screen.findByRole('dialog', { name: 'Preview' })).toBeInTheDocument();
  });

  test('no reels yet: the switch is off and waits for the first reel', async () => {
    apiGet.mockResolvedValue({ ...LIST, reels: [] });
    show();
    const s = await screen.findByRole('switch', { name: 'Turn on Reels' });
    expect(s).toBeDisabled();
    expect(s).toHaveAttribute('aria-checked', 'false');
  });

  test('hidden or processing reels are left out; samples shown when none', async () => {
    apiGet.mockResolvedValue({ ...LIST, reels: [{ ...REEL, enabled: false }, { ...REEL, id: 'r3', status: 'processing', caption: 'Wait' }] });
    show();
    await screen.findAllByText('Linen kurta');
    const phone = screen.getByTestId('section-preview');
    expect(within(phone).queryByRole('button', { name: 'Preview: Wait' })).toBeNull();
    expect(within(phone).getByText('Festive')).toBeInTheDocument();
    expect(screen.getByText(/Sample reels/)).toBeInTheDocument();
  });
});
