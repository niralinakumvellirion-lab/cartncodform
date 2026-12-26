/**
 * Email templates: the list and the parts of the chosen template are tabs, and the line under them always holds the
 * next thing to press (phase 191; the numbered sections and the dark bar of phase 60 before).
 */
import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { apiGet, apiSend } from '../../../lib/api';

let mockQuery = '';
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(mockQuery) }));

// eslint-disable-next-line import/first
import EmailTemplatesScreen from '../app/admin/screens/EmailTemplates';

const T = (over) => ({ _id: 't1', name: 'Diwali sale', type: 'special_offer', subject: 'Diwali offer inside', body: 'Hello', offerText: '', imageUrl: null, ...over });
const LIST = [T(), T({ _id: 't2', name: 'New year', type: 'festival', subject: 'Happy new year' }), T({ _id: 't3', name: 'Hello', type: 'normal', subject: 'Hi' })];
let count;

beforeEach(() => {
  jest.clearAllMocks();
  mockQuery = '';
  count = 3;
  apiGet.mockImplementation(async (url) => {
    if (url.includes('/count')) return { count };
    if (url.includes('/email-templates')) return { templates: LIST };
    return { shopName: 'Demo', primaryColor: '#123456' };
  });
  apiSend.mockImplementation(async (url, method, body) => {
    if (url.endsWith('/broadcast')) return { ok: true, sent: count, failed: 0 };
    return { template: { ...LIST[0], ...body, _id: 't1' } };
  });
});

const press = (name) => fireEvent.click(screen.getByRole('button', { name }));
async function open(tab) {
  render(<EmailTemplatesScreen />);
  await screen.findByRole('button', { name: 'Diwali sale' });
  if (tab) press(tab);
}

it('opens on the list with the first template chosen; each part is one press away', async () => {
  await open();
  expect(screen.getByRole('button', { name: 'Diwali sale' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('inbox-line')).toHaveTextContent('Diwali offer inside');
  for (const [tab, has] of [['Words', 'Subject'], ['Photo', 'Offer photo'], ['Colours', 'Another colour'], ['Fonts', /^Headline/]]) {
    press(tab);
    expect(screen.getByLabelText(has)).toBeInTheDocument();
  }
  press('Style');
  expect(screen.getByRole('radiogroup', { name: 'Layout' })).toBeInTheDocument();
  press('Send');
  expect(screen.getByRole('radio', { name: 'Everyone with an email' })).toBeChecked();
});

it('the kinds shorten the list; another template shows on the right', async () => {
  await open();
  press('Festival');
  expect(screen.queryByRole('button', { name: 'Hello' })).toBeNull();
  press('New year');
  expect(screen.getByTestId('inbox-line')).toHaveTextContent('Happy new year');
});

it('Save waits for a change, sends the whole draft and says so', async () => {
  await open('Words');
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Last day' } });
  const bar = screen.getByRole('region', { name: 'Unsaved changes' });
  fireEvent.click(within(bar).getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved.');
  expect(apiSend).toHaveBeenCalledWith('/api/email-templates/t1', 'PATCH', expect.objectContaining({ subject: 'Last day', body: 'Hello' }));
});

it('Discard puts the saved words back', async () => {
  await open('Words');
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Last day' } });
  press('Discard');
  expect(screen.getByLabelText('Subject')).toHaveValue('Diwali offer inside');
});

it('another template or a new one asks before it throws changes away', async () => {
  await open('Words');
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Last day' } });
  press('New template');
  expect(screen.getByText('Discard your changes?')).toBeInTheDocument();
  press('Keep editing');
  expect(screen.getByLabelText('Subject')).toHaveValue('Last day');
  press('New template');
  press('Discard');
  expect(screen.getByLabelText('Subject')).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  press('Discard'); // a new one that was never saved: back to the list
  expect(screen.queryByLabelText('Subject')).toBeNull();
});

it('Send waits for the save, and customers only get it after a second press', async () => {
  await open('Words');
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Last day' } });
  press('Send');
  expect(screen.getByText('Save your changes first')).toBeInTheDocument();
  press('Save');
  const send = await screen.findByRole('button', { name: 'Send to 3 customers' });
  apiSend.mockClear();
  fireEvent.click(send);
  expect(apiSend).not.toHaveBeenCalled();
  expect(screen.getByText(/can't be undone/)).toBeInTheDocument();
  press('Yes, send');
  expect(await screen.findByText(/^Sent to 3/)).toBeInTheDocument();
});

it('more than 90 customers at once: says why it can not go out', async () => {
  count = 120;
  await open('Send');
  expect(await screen.findByText(/Up to 90 emails can go out at once/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Send to 120 customers' })).toBeDisabled();
});

it('Delete asks first', async () => {
  await open();
  press('Delete');
  expect(apiSend).not.toHaveBeenCalled();
  press('Yes, delete');
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Diwali sale' })).toBeNull());
  expect(apiSend).toHaveBeenCalledWith('/api/email-templates/t1', 'DELETE', {});
  expect(screen.queryByRole('button', { name: 'Words' })).toBeNull(); // nothing chosen, nothing to change
});

it('the Dashboard\'s "Add photo" opens the photo', async () => {
  mockQuery = 'template=t2&focus=photo';
  render(<EmailTemplatesScreen />);
  expect(await screen.findByText('Drop a photo here or choose one')).toBeInTheDocument();
  expect(screen.getByTestId('inbox-line')).toHaveTextContent('Happy new year');
});
