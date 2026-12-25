/**
 * Phase W8: "Customise" for the automatic WhatsApp messages in Settings > WhatsApp: inline editor, field chips,
 * image header choice with the offer image upload, submit for review, back to the ready-made message.
 */
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { apiSend } from '../../../lib/api';
import { WhatsAppSettingsCard } from '../app/admin/screens/WhatsAppSettings';
import { previewText, customStatusText } from '../app/admin/screens/WhatsAppCustomMessage';

jest.mock('@shopify/polaris', () => ({
  Banner: ({ title, children }) => <div>{title}{children}</div>,
  Button: ({ children, onClick, submit, disabled }) => (
    <button type={submit ? 'submit' : 'button'} onClick={onClick} disabled={disabled}>{children}</button>
  ),
}));

const SHOP = 'test.myshopify.com';
const WA = `/api/whatsapp-cloud/${SHOP}`;
const OFFER = 'https://res.cloudinary.com/srb/image/upload/v1/offer.jpg';
const READY = 'Hi {Customer name}, thank you for your order {Order number} from {Store name}. Your order total is {Total}.';

const entry = (extra = {}) => ({
  fields: ['Customer name', 'Order number', 'Total', 'Store name'],
  examples: { 'Customer name': 'Priya', 'Order number': '#1001', Total: '₹1,299.00', 'Store name': 'Demo Store' },
  readyMade: READY,
  sending: null,
  latest: null,
  ...extra,
});

const data = (custom = {}) => ({
  available: true,
  account: { status: 'connected', displayPhoneNumber: '+1 555-645-8925' },
  messages: { orderConfirmation: true, abandonedCart: false, backInStock: false },
  templates: {
    orderConfirmation: { status: 'APPROVED', reason: null, category: 'UTILITY' },
    abandonedCart: { status: 'NOT_CREATED', reason: null, category: 'MARKETING' },
  },
  custom: { orderConfirmation: entry(), abandonedCart: entry({ fields: ['Customer name', 'Items', 'Total', 'Store name', 'Cart link'] }), ...custom },
  stats: {},
  optOuts: 0,
});

function renderCard(d = data()) {
  let current = d;
  const setData = jest.fn((fn) => { current = fn(current); });
  const utils = render(<WhatsAppSettingsCard shop={SHOP} data={d} reload={jest.fn()} setData={setData} />);
  return { ...utils, setData, current: () => current };
}

const customise = () => fireEvent.click(screen.getAllByRole('button', { name: 'Customise' })[0]);

beforeEach(() => {
  jest.clearAllMocks();
  apiSend.mockResolvedValue({});
});

describe('previewText', () => {
  it('fills each field with its example, in any case; unknown names stay', () => {
    expect(previewText('Hi {customer NAME}, {Total} {Nope}', entry().examples)).toBe('Hi Priya, ₹1,299.00 {Nope}');
    expect(previewText('', {})).toBe('');
  });
});

describe('customStatusText', () => {
  it('says what happened to the newest version and what keeps sending', () => {
    expect(customStatusText(entry())).toBeNull();
    expect(customStatusText(entry({ latest: { status: 'PENDING' } }))).toEqual({
      text: 'Your new message is with Meta for review. The ready-made message keeps sending.', tone: 'wa-p',
    });
    expect(customStatusText(entry({ sending: { text: 'x' }, latest: { status: 'REJECTED', reason: 'Meta found it promotional' } }))).toEqual({
      text: 'Meta rejected your new message. Meta found it promotional. Your current message keeps sending.', tone: 'wa-err',
    });
    expect(customStatusText(entry({ latest: { status: 'CREATE_FAILED', reason: 'Could not reach Meta. Try again.' } })).text)
      .toBe('Your new message did not reach Meta. Could not reach Meta. Try again. The ready-made message keeps sending.');
  });
});

describe('Customise in the WhatsApp card', () => {
  it('opens inline with the ready-made words, and Cancel closes it', () => {
    renderCard();
    expect(screen.getAllByRole('button', { name: 'Customise' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Use ready-made' })).toBeNull();
    customise();
    expect(screen.getByLabelText('Message')).toHaveValue(READY);
    expect(screen.getByRole('radio', { name: 'No image' })).toBeChecked();
    // The open message's own links hide; the other message keeps its Customise.
    expect(screen.getAllByRole('button', { name: 'Customise' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Message')).toBeNull();
  });

  it('the order message starts with the product photo, and the preview shows its buttons and bold words (phase 182)', () => {
    const { container } = renderCard(data({
      orderConfirmation: entry({ readyMade: 'Hi {Customer name} ✅\n\n*{Total}*\nThanks', readyMadeHeader: 'product', buttons: ['Track order', 'View product'] }),
    }));
    customise();
    expect(screen.getByRole('radio', { name: 'Product photo' })).toBeChecked();
    const bubble = container.querySelector('.wa-bubble');
    expect([...bubble.querySelectorAll('.wa-btn')].map((b) => b.textContent)).toEqual(['Track order', 'View product']);
    expect(bubble.querySelector('strong').textContent).toBe('₹1,299.00');
    expect(bubble.textContent).not.toContain('*');
  });

  it('a field chip inserts {Field} where the cursor is', () => {
    renderCard();
    customise();
    const box = screen.getByLabelText('Message');
    fireEvent.change(box, { target: { value: 'Hi  there' } });
    box.setSelectionRange(3, 3);
    fireEvent.click(screen.getByRole('button', { name: 'Insert Customer name' }));
    expect(box).toHaveValue('Hi {Customer name} there');
  });

  it('submits for review and shows the waiting line', async () => {
    const answer = data({ orderConfirmation: entry({ latest: { text: 'Hi {Customer name}, all good.', header: 'product', offerImageUrl: null, status: 'PENDING', reason: null } }) }).custom;
    apiSend.mockResolvedValue({ custom: answer });
    const { setData, current } = renderCard();
    customise();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hi {Customer name}, all good.' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Product photo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }));
    await waitFor(() => expect(setData).toHaveBeenCalled());
    expect(apiSend).toHaveBeenCalledWith(`${WA}/messages/orderConfirmation/custom`, 'PUT', {
      text: 'Hi {Customer name}, all good.', header: 'product', offerImageUrl: null,
    });
    expect(current().custom).toBe(answer);
    expect(screen.queryByLabelText('Message')).toBeNull();
  });

  it("shows the backend's words when Meta or the rules refuse it", async () => {
    apiSend.mockRejectedValue(new Error('Start and end the message with words, not a field.'));
    renderCard();
    customise();
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Start and end the message with words, not a field.');
    expect(screen.getByLabelText('Message')).toBeInTheDocument();
  });

  it('offer image: the picker opens inline under its option, uploads, and is sent with the message', async () => {
    apiSend.mockImplementation((url) => Promise.resolve(url.endsWith('/offer-image') ? { url: OFFER } : { custom: data().custom }));
    renderCard();
    customise();
    expect(screen.queryByRole('button', { name: 'Choose image' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Your offer image' }));
    // No image yet: submitting asks for it first.
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Add your offer image first.');
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'offer.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByTestId('wa-offer-file-orderConfirmation'), { target: { files: [file] } });
    expect(await screen.findByAltText('Your offer image')).toHaveAttribute('src', OFFER);
    expect(apiSend).toHaveBeenCalledWith(`${WA}/offer-image`, 'POST', { dataUrl: expect.stringMatching(/^data:image\/jpeg;base64,/) });
    expect(screen.getByRole('button', { name: 'Change image' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Submit for review' }));
    await waitFor(() => expect(apiSend).toHaveBeenCalledWith(`${WA}/messages/orderConfirmation/custom`, 'PUT', expect.objectContaining({ header: 'offer', offerImageUrl: OFFER })));
  });

  it('refuses other image types and big files before uploading', () => {
    renderCard();
    customise();
    fireEvent.click(screen.getByRole('radio', { name: 'Your offer image' }));
    const input = screen.getByTestId('wa-offer-file-orderConfirmation');
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.gif', { type: 'image/gif' })] } });
    expect(screen.getByRole('alert')).toHaveTextContent('Use a JPG or PNG image.');
    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [big] } });
    expect(screen.getByRole('alert')).toHaveTextContent('Use an image under 5 MB.');
    expect(apiSend).not.toHaveBeenCalled();
  });

  it("the seller's approved version: says so, opens with its words, and Use ready-made goes back", async () => {
    const mine = { text: 'Yo {Customer name}, got {Order number}.', header: 'offer', offerImageUrl: OFFER };
    apiSend.mockResolvedValue({ custom: data().custom });
    const { setData } = renderCard(data({ orderConfirmation: entry({ sending: mine }) }));
    expect(screen.getByTestId('wa-template-orderConfirmation')).toHaveTextContent('Your own message is approved by Meta. Sending.');
    fireEvent.click(screen.getByRole('button', { name: 'Use ready-made' }));
    await waitFor(() => expect(setData).toHaveBeenCalled());
    expect(apiSend).toHaveBeenCalledWith(`${WA}/messages/orderConfirmation/custom`, 'DELETE');
  });

  it('a rejected newest version shows Meta’s reason and the editor starts from it', () => {
    renderCard(data({ orderConfirmation: entry({ latest: { text: 'Sale {Total} today!', header: 'none', offerImageUrl: null, status: 'REJECTED', reason: 'Meta found it promotional. An order confirmation cannot carry offers.' } }) }));
    expect(screen.getByTestId('wa-custom-orderConfirmation')).toHaveTextContent('Meta rejected your new message. Meta found it promotional.');
    customise();
    expect(screen.getByLabelText('Message')).toHaveValue('Sale {Total} today!');
  });

  it('no Customise when the backend sends no custom data (older backend)', () => {
    const d = data();
    delete d.custom;
    renderCard(d);
    expect(screen.queryByRole('button', { name: 'Customise' })).toBeNull();
  });
});
