/**
 * Reviews page (phase 191: the Automation page's look): the waiting badge, tabs (Reviews · Look · Writing a
 * review), Discard and Save, and what shoppers see. apiGet / apiSend are mocked.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';
import Reviews from '../app/admin/screens/Reviews';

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
  await screen.findByRole('group', { name: 'Reviews' });
}

const open = (name) => fireEvent.click(within(screen.getByRole('group', { name: 'Reviews' })).getByRole('button', { name }));
const show = (name) => fireEvent.click(within(screen.getByRole('group', { name: 'What shoppers see' })).getByRole('button', { name }));
const sw = (name) => screen.getByRole('switch', { name });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

beforeEach(() => {
  jest.clearAllMocks();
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
  it('says how many reviews are waiting; the step in the theme editor; the list first', async () => {
    await renderScreen();
    expect(screen.getByRole('heading', { name: 'Reviews', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('2 waiting')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add to product page' }).getAttribute('href')).toContain('template=product');
    expect(screen.getByRole('region', { name: 'Reviews' })).toHaveAttribute('data-tour', 'reviews');
    expect(screen.getByRole('region', { name: 'Reviews' })).toBeVisible();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('seen on the store: the step goes, a quiet link stays and does not add the block again', async () => {
    apiGet.mockImplementation((url) => Promise.resolve(url.includes('/items') ? { items: [], counts: COUNTS, page: 1, pages: 1 } : { settings: settings(), seenAt: new Date().toISOString() }));
    render(<Reviews shop={SHOP} />);
    await screen.findByRole('group', { name: 'Reviews' });
    expect(screen.queryByRole('link', { name: 'Add to product page' })).toBeNull();
    open('Look');
    expect(screen.getByText('Seen today')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open theme editor' }).getAttribute('href')).not.toContain('addAppBlockId');
  });

  it('"No reviews yet" when there are none (phase 76)', async () => {
    await renderScreen(settings(), { pending: 0, approved: 0, hidden: 0, all: 0 });
    expect(await screen.findByText('No reviews yet')).toBeInTheDocument();
    expect(screen.queryByText('All checked')).not.toBeInTheDocument();
  });

  it('"All checked" when there are reviews and none waiting', async () => {
    await renderScreen(settings(), { pending: 0, approved: 3, hidden: 0, all: 3 });
    expect(await screen.findByText('All checked')).toBeInTheDocument();
  });

  it('one tab at a time; the list is not loaded again', async () => {
    await renderScreen();
    open('Writing a review');
    expect(screen.getByRole('radiogroup', { name: 'Who can leave reviews' })).toBeInTheDocument();
    expect(sw('Allow photos in reviews')).toBeInTheDocument();
    open('Look');
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(sw('Enable star rating')).toBeInTheDocument();
    open('Reviews');
    expect(apiGet.mock.calls.filter(([u]) => u.includes('/items'))).toHaveLength(1);
  });

  it('the empty list button opens who can write a review', async () => {
    await renderScreen(settings(), { pending: 0, approved: 0, hidden: 0, all: 0 });
    fireEvent.click(await screen.findByRole('button', { name: 'Review settings' }));
    expect(screen.getByRole('radiogroup', { name: 'Who can leave reviews' })).toBeInTheDocument();
  });
});

describe('who can review', () => {
  it('three radios with the saved one selected; one at a time', async () => {
    await renderScreen(settings({ whoCanReview: 'logged_in' }));
    open('Writing a review');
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
    open('Look');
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
    open('Look');
    fireEvent.click(sw('Enable star rating'));
    open('Writing a review');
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
    open('Writing a review');
    expect(screen.getByRole('combobox', { name: 'Max photos per review' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'GIF files' })).toBeDisabled();
    fireEvent.click(sw('Allow photos in reviews'));
    expect(screen.getByRole('combobox', { name: 'Max photos per review' })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: 'GIF files' })).toBeEnabled();
  });

  it('values can be changed; four file types', async () => {
    await renderScreen();
    open('Writing a review');
    for (const label of ['JPEG files', 'PNG files', 'GIF files', 'WEBP files']) expect(screen.getByRole('checkbox', { name: label })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'GIF files' }));
    expect(screen.getByRole('checkbox', { name: 'GIF files' })).toBeChecked();
    fireEvent.change(screen.getByRole('combobox', { name: 'Max file size' }), { target: { value: '8' } });
    expect(screen.getByRole('combobox', { name: 'Max file size' })).toHaveValue('8');
  });

  it('a file-type error opens Photos and points at the types', async () => {
    await renderScreen(settings({ photos: { enabled: true, maxPhotos: 3, maxFileSizeMb: 5, allowedTypes: ['jpeg'] } }));
    open('Writing a review');
    fireEvent.click(screen.getByRole('checkbox', { name: 'JPEG files' }));
    open('Reviews');
    apiSend.mockRejectedValue(Object.assign(new Error('Choose at least one allowed file type'), { field: 'photos.allowedTypes' }));
    save();
    expect(await screen.findByText('Choose at least one file type.')).toBeInTheDocument();
  });
});

describe('approval', () => {
  it('"Approve reviews first" follows the saved value; older data means on', async () => {
    await renderScreen(settings({ requireApproval: false }));
    open('Writing a review');
    expect(sw('Approve reviews first')).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw('Approve reviews first'));
    expect(within(screen.getByRole('region', { name: 'Preview' })).getByText('The store checks every review before it is published.')).toBeInTheDocument();
  });

  it('older response without the field = approval on', async () => {
    const old = settings();
    delete old.requireApproval;
    await renderScreen(old);
    open('Writing a review');
    expect(sw('Approve reviews first')).toHaveAttribute('aria-checked', 'true');
  });
});

describe('saving', () => {
  it('the unsaved bar shows only after a change', async () => {
    await renderScreen();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).not.toBeInTheDocument();
    open('Look');
    fireEvent.click(sw('Helpful vote'));
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeInTheDocument();
  });

  it('sends the whole settings object with PUT, then shows Saved', async () => {
    await renderScreen();
    open('Writing a review');
    fireEvent.click(screen.getByRole('radio', { name: 'Anyone' }));
    open('Look');
    fireEvent.click(sw('Helpful vote'));
    apiSend.mockResolvedValue({ settings: settings({ whoCanReview: 'anyone', helpfulVotes: false }) });
    save();
    await waitFor(() => expect(apiSend).toHaveBeenCalledTimes(1));
    const [url, method, body] = apiSend.mock.calls[0];
    expect(url).toBe(`/api/reviews/${SHOP}/settings`);
    expect(method).toBe('PUT');
    expect(body.settings).toMatchObject({ whoCanReview: 'anyone', helpfulVotes: false, starRating: true, reviewsPerPage: 10 });
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).not.toBeInTheDocument();
  });

  it('shows the server message when saving fails and keeps the changes', async () => {
    await renderScreen();
    open('Look');
    fireEvent.click(sw('Helpful vote'));
    apiSend.mockRejectedValue(Object.assign(new Error('Reviews per page must be a whole number from 1 to 50'), { field: 'reviewsPerPage' }));
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Reviews per page must be a whole number from 1 to 50');
    expect(sw('Helpful vote')).toHaveAttribute('aria-checked', 'false');
  });

  it('Discard puts everything back', async () => {
    await renderScreen();
    open('Writing a review');
    fireEvent.click(screen.getByRole('radio', { name: 'Anyone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByRole('radio', { name: 'Verified buyers only' })).toBeChecked();
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).not.toBeInTheDocument();
  });
});

describe('preview', () => {
  const preview = () => within(screen.getByRole('region', { name: 'Preview' }));

  it('the reviews follow the settings', async () => {
    await renderScreen();
    expect(preview().getAllByText('Verified buyer')).toHaveLength(2);
    expect(preview().getByLabelText('3 photos')).toBeInTheDocument();
    expect(preview().getAllByText(/Was this helpful/)).toHaveLength(2);
    open('Look');
    fireEvent.click(sw('Show verified owner badge'));
    fireEvent.click(sw('Enable star rating'));
    fireEvent.click(sw('Helpful vote'));
    expect(preview().queryByText('Verified buyer')).toBeNull();
    expect(preview().queryByLabelText(/out of 5 stars/)).toBeNull();
    expect(preview().queryByText(/Was this helpful/)).toBeNull();
  });

  it('the form follows the settings', async () => {
    await renderScreen();
    open('Writing a review');
    expect(preview().getByText('The email from your order')).toBeInTheDocument();
    expect(preview().getByText('Up to 3, 5 MB each')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Logged-in users' }));
    fireEvent.click(sw('Approve reviews first'));
    fireEvent.click(sw('Star rating required'));
    fireEvent.click(sw('Allow photos in reviews'));
    expect(preview().getByText('Never shown')).toBeInTheDocument();
    expect(preview().getByText('Your review is published right away.')).toBeInTheDocument();
    expect(preview().getByText('Optional')).toBeInTheDocument();
    expect(preview().queryByText('Add photos')).toBeNull();
    show('Reviews');
    expect(preview().getByText('Log in to write a review')).toBeInTheDocument();
  });
});

describe('On/Off switch (phase 153)', () => {
  it('starts on; off is saved at once and says reviews are kept', async () => {
    await renderScreen();
    expect(sw('Turn on Reviews')).toHaveAttribute('aria-checked', 'true');
    apiSend.mockResolvedValue({ settings: settings({ enabled: false }) });
    fireEvent.click(sw('Turn on Reviews'));
    expect(await screen.findByText(/Reviews are off/)).toBeInTheDocument();
    expect(apiSend.mock.calls[0][2].settings.enabled).toBe(false);
  });

  it('a switch that could not be saved stays as it was and says why', async () => {
    await renderScreen();
    apiSend.mockRejectedValue(new Error('Could not save. Please try again.'));
    fireEvent.click(sw('Turn on Reviews'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Please try again.');
    expect(sw('Turn on Reviews')).toHaveAttribute('aria-checked', 'true');
  });
});
