/**
 * Reviews page in the simple design (phase 56): header + waiting badge, unsaved bar, checklist, reviews list,
 * settings in sections (one open at a time) and the preview. apiGet / apiSend are mocked.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Reviews, { summaries, normalize } from '../app/admin/screens/Reviews';

const SHOP = 'test.myshopify.com';

function settings(over = {}) {
  return {
    whoCanReview: 'verified',
    verifiedBadge: true,
    starRating: true,
    starRequired: true,
    reviewsPerPage: 10,
    photos: { enabled: true, maxPhotos: 3, maxFileSizeMb: 5, allowedTypes: ['jpeg', 'png', 'webp'] },
    helpfulVotes: true,
    requireApproval: true,
    ...over,
  };
}
const COUNTS = { pending: 2, approved: 5, hidden: 1, all: 8 };

function mockApi(s = settings(), counts = COUNTS) {
  apiGet.mockImplementation((url) => Promise.resolve(
    url.includes('/items') ? { items: [], counts, page: 1, pages: 1 } : { settings: s }
  ));
}

async function renderScreen(s = settings(), counts = COUNTS) {
  mockApi(s, counts);
  render(<Reviews shop={SHOP} />);
  await screen.findByRole('region', { name: 'Settings' });
}

/** Open one settings section (only one is open at a time). */
const open = (title) => fireEvent.click(screen.getByRole('button', { name: title }));
const sw = (name) => screen.getByRole('switch', { name });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

beforeEach(() => {
  jest.clearAllMocks();
  window.innerWidth = 1200;
});

describe('loading', () => {
  it('fetches the settings and the review list for the shop', async () => {
    await renderScreen();
    expect(apiGet).toHaveBeenCalledWith(`/api/reviews/${SHOP}/settings`);
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith(expect.stringMatching(`/api/reviews/${SHOP}/items\\?`)));
  });

  it('shows an error when loading fails', async () => {
    apiGet.mockRejectedValue(new Error('Network down'));
    render(<Reviews shop={SHOP} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Network down');
  });

  it('does not fetch without a shop', () => {
    render(<Reviews shop="" />);
    expect(apiGet).not.toHaveBeenCalled();
  });
});

describe('page layout', () => {
  it('header shows how many reviews are waiting; checklist; sections closed with summaries', async () => {
    await renderScreen();
    expect(screen.getByRole('heading', { name: 'Product reviews' })).toBeInTheDocument();
    expect(await screen.findByText('2 waiting')).toBeInTheDocument();
    const checklist = screen.getByRole('region', { name: 'Setup checklist' });
    expect(within(checklist).getByText('Add to product page ↗').getAttribute('href')).toContain('template=product');
    expect(within(checklist).getByText('8 reviews so far.')).toBeInTheDocument();
    const settingsCard = screen.getByRole('region', { name: 'Settings' });
    for (const t of ['Who can review', 'Stars and display', 'Photos', 'Approval and helpful votes', 'Where it shows']) {
      expect(within(settingsCard).getByRole('button', { name: t })).toHaveAttribute('aria-expanded', 'false');
    }
    expect(within(settingsCard).getByText('Verified buyers only')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('"No reviews yet" and the first-review hint when there are none (phase 76)', async () => {
    await renderScreen(settings(), { pending: 0, approved: 0, hidden: 0, all: 0 });
    expect(await screen.findByText('No reviews yet')).toBeInTheDocument();
    expect(screen.queryByText('All checked')).not.toBeInTheDocument();
    expect(screen.getByText('Ask a happy customer to review what they bought.')).toBeInTheDocument();
  });

  it('"All checked" when there are reviews and none waiting', async () => {
    await renderScreen(settings(), { pending: 0, approved: 3, hidden: 0, all: 3 });
    expect(await screen.findByText('All checked')).toBeInTheDocument();
  });

  it('only one section is open at a time', async () => {
    await renderScreen();
    open('Who can review');
    expect(screen.getByRole('radiogroup', { name: 'Who can leave reviews' })).toBeInTheDocument();
    open('Photos');
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(sw('Allow photos in reviews')).toBeInTheDocument();
  });

  it('the empty list button opens "Who can review"', async () => {
    await renderScreen(settings(), { pending: 0, approved: 0, hidden: 0, all: 0 });
    fireEvent.click(await screen.findByRole('button', { name: 'Review settings' }));
    expect(screen.getByRole('radiogroup', { name: 'Who can leave reviews' })).toBeInTheDocument();
  });

  it('summaries read plainly', () => {
    const s = summaries(normalize(settings({ starRequired: false, photos: { enabled: true, maxPhotos: 1, maxFileSizeMb: 2, allowedTypes: ['png'] }, requireApproval: false })));
    expect(s.display).toBe('Stars on, optional · 10 per page · Verified badge on');
    expect(s.photos).toBe('Up to 1 photo · 2 MB · PNG');
    expect(s.approval).toBe('New reviews show right away · Helpful votes on');
    expect(summaries(normalize(settings({ photos: { enabled: false } }))).photos).toBe('Off');
  });
});

describe('who can review', () => {
  it('three radios with the saved one selected; one at a time', async () => {
    await renderScreen(settings({ whoCanReview: 'logged_in' }));
    open('Who can review');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'Logged-in users' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Anyone' }));
    expect(screen.getByRole('radio', { name: 'Anyone' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Logged-in users' })).not.toBeChecked();
  });
});

describe('stars and display', () => {
  it('switches and the per-page dropdown', async () => {
    await renderScreen(settings({ verifiedBadge: false }));
    open('Stars and display');
    expect(sw('Show verified owner badge')).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw('Show verified owner badge'));
    expect(sw('Show verified owner badge')).toHaveAttribute('aria-checked', 'true');
    const select = screen.getByRole('combobox', { name: 'Reviews per page' });
    expect(select).toHaveValue('10');
    fireEvent.change(select, { target: { value: '25' } });
    expect(select).toHaveValue('25');
  });

  it('star rating off disables and clears "required", and saves it off', async () => {
    await renderScreen();
    open('Stars and display');
    fireEvent.click(sw('Enable star rating'));
    expect(sw('Star rating required')).toBeDisabled();
    expect(sw('Star rating required')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Turn on star rating first.')).toBeInTheDocument();
    apiSend.mockResolvedValue({ settings: settings({ starRating: false, starRequired: false }) });
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(1));
    expect(apiSend.mock.calls[0][2].settings).toMatchObject({ starRating: false, starRequired: false });
  });
});

describe('photos', () => {
  it('sub-options stay visible but disabled when photos are off', async () => {
    await renderScreen(settings({ photos: { enabled: false, maxPhotos: 3, maxFileSizeMb: 5, allowedTypes: ['jpeg'] } }));
    open('Photos');
    expect(screen.getByRole('combobox', { name: 'Max photos per review' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'GIF files' })).toBeDisabled();
    fireEvent.click(sw('Allow photos in reviews'));
    expect(screen.getByRole('combobox', { name: 'Max photos per review' })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: 'GIF files' })).toBeEnabled();
  });

  it('values can be changed; four file types', async () => {
    await renderScreen();
    open('Photos');
    for (const label of ['JPEG files', 'PNG files', 'GIF files', 'WEBP files']) expect(screen.getByRole('checkbox', { name: label })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'GIF files' }));
    expect(screen.getByRole('checkbox', { name: 'GIF files' })).toBeChecked();
    fireEvent.change(screen.getByRole('combobox', { name: 'Max file size' }), { target: { value: '8' } });
    expect(screen.getByRole('combobox', { name: 'Max file size' })).toHaveValue('8');
  });

  it('a file-type error opens Photos and points at the types', async () => {
    await renderScreen(settings({ photos: { enabled: true, maxPhotos: 3, maxFileSizeMb: 5, allowedTypes: ['jpeg'] } }));
    open('Photos');
    fireEvent.click(screen.getByRole('checkbox', { name: 'JPEG files' }));
    open('Photos'); // close it
    apiSend.mockRejectedValue(Object.assign(new Error('Choose at least one allowed file type'), { field: 'photos.allowedTypes' }));
    save();
    expect(await screen.findByText('Choose at least one file type.')).toBeInTheDocument();
  });
});

describe('approval', () => {
  it('"Approve reviews first" follows the saved value; older data means on', async () => {
    await renderScreen(settings({ requireApproval: false }));
    open('Approval and helpful votes');
    expect(sw('Approve reviews first')).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw('Approve reviews first'));
    expect(within(screen.getByRole('complementary', { name: 'Preview' })).getByText('New reviews wait for your approval.')).toBeInTheDocument();
  });

  it('older response without the field = approval on', async () => {
    const old = settings();
    delete old.requireApproval;
    await renderScreen(old);
    open('Approval and helpful votes');
    expect(sw('Approve reviews first')).toHaveAttribute('aria-checked', 'true');
  });
});

describe('saving', () => {
  it('the unsaved bar shows only after a change', async () => {
    await renderScreen();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).not.toBeInTheDocument();
    open('Approval and helpful votes');
    fireEvent.click(sw('Helpful vote'));
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeInTheDocument();
  });

  it('sends the whole settings object with PUT, then shows Saved', async () => {
    await renderScreen();
    open('Who can review');
    fireEvent.click(screen.getByRole('radio', { name: 'Anyone' }));
    open('Approval and helpful votes');
    fireEvent.click(sw('Helpful vote'));
    apiSend.mockResolvedValue({ settings: settings({ whoCanReview: 'anyone', helpfulVotes: false }) });
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(1));
    const [url, method, body] = apiSend.mock.calls[0];
    expect(url).toBe(`/api/reviews/${SHOP}/settings`);
    expect(method).toBe('PUT');
    expect(body.settings).toMatchObject({ whoCanReview: 'anyone', helpfulVotes: false, starRating: true, reviewsPerPage: 10 });
    expect(await screen.findByText('✓ Saved')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).not.toBeInTheDocument();
  });

  it('shows the server message when saving fails and keeps the changes', async () => {
    await renderScreen();
    open('Approval and helpful votes');
    fireEvent.click(sw('Helpful vote'));
    apiSend.mockRejectedValue(Object.assign(new Error('Reviews per page must be a whole number from 1 to 50'), { field: 'reviewsPerPage' }));
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Reviews per page must be a whole number from 1 to 50');
    expect(sw('Helpful vote')).toHaveAttribute('aria-checked', 'false');
  });

  it('Discard puts everything back', async () => {
    await renderScreen();
    open('Who can review');
    fireEvent.click(screen.getByRole('radio', { name: 'Anyone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByRole('radio', { name: 'Verified buyers only' })).toBeChecked();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).not.toBeInTheDocument();
  });
});

describe('preview', () => {
  const preview = () => screen.getByRole('complementary', { name: 'Preview' });

  it('sticks to the top on wide screens, normal flow on narrow ones', async () => {
    await renderScreen();
    expect(preview().parentElement.className).toBe('rv-sticky');
    expect(preview().parentElement.parentElement.className).toBe('rv-side');
  });

  it('narrow screen: no sticky wrapper', async () => {
    window.innerWidth = 600;
    await renderScreen();
    expect(preview().parentElement.className).not.toBe('rv-sticky');
  });

  it('follows the settings', async () => {
    await renderScreen();
    expect(within(preview()).getByText('✓ Verified owner')).toBeInTheDocument();
    expect(within(preview()).getByLabelText('3 photos')).toBeInTheDocument();
    expect(within(preview()).getByText('Shows 10 reviews per page.')).toBeInTheDocument();
    open('Stars and display');
    fireEvent.click(sw('Show verified owner badge'));
    fireEvent.click(sw('Enable star rating'));
    expect(within(preview()).queryByText('✓ Verified owner')).not.toBeInTheDocument();
    expect(within(preview()).getByText('Star ratings are off.')).toBeInTheDocument();
    open('Who can review');
    fireEvent.click(screen.getByRole('radio', { name: 'Anyone' }));
    expect(within(preview()).getByText('Every visitor can write a review, no account or purchase needed.')).toBeInTheDocument();
  });
});

describe('On/Off switch (phase 153)', () => {
  it('starts on; off says reviews are kept, and is saved with the settings', async () => {
    await renderScreen();
    expect(sw('Turn on Product reviews')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(sw('Turn on Product reviews'));
    expect(screen.getByText(/Reviews are off/)).toBeInTheDocument();
    apiSend.mockResolvedValue({ settings: settings({ enabled: false }) });
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalled());
    expect(apiSend.mock.calls[0][2].settings.enabled).toBe(false);
  });
});
