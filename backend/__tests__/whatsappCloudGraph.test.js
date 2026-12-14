// Phase W2: Graph helpers used by the beta "connect with an access token" route.
jest.mock('axios');

const axios = require('axios');
const { getWabaPhoneNumber, subscribeApp, WhatsAppApiError } = require('../utils/whatsappCloud');

const WABA = '1920206902685580';
const PNID = '1469284262945449';

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.WHATSAPP_GRAPH_VERSION;
});

describe('getWabaPhoneNumber', () => {
  test('asks the WABA for its numbers with a bearer token and returns the matching one', async () => {
    axios.get.mockResolvedValue({
      data: { data: [
        { id: '111111', display_phone_number: '+1 555-000-0000', verified_name: 'Other' },
        { id: PNID, display_phone_number: '+1 555-645-8925', verified_name: 'Test Number' },
      ] },
    });
    const out = await getWabaPhoneNumber({ wabaId: WABA, phoneNumberId: PNID, accessToken: 'tok' });
    expect(out).toEqual({ displayPhoneNumber: '+1 555-645-8925', verifiedName: 'Test Number' });
    const [url, opts] = axios.get.mock.calls[0];
    expect(url).toBe(`https://graph.facebook.com/v25.0/${WABA}/phone_numbers`);
    expect(opts.headers.Authorization).toBe('Bearer tok');
    expect(opts.params.fields).toBe('id,display_phone_number,verified_name');
  });

  test('returns null when the number is not in that WABA', async () => {
    axios.get.mockResolvedValue({ data: { data: [{ id: '111111' }] } });
    await expect(getWabaPhoneNumber({ wabaId: WABA, phoneNumberId: PNID, accessToken: 'tok' })).resolves.toBeNull();
  });

  test('refuses non-numeric ids before calling Meta (no path injection)', async () => {
    await expect(getWabaPhoneNumber({ wabaId: '../me', phoneNumberId: PNID, accessToken: 'tok' })).rejects.toThrow(WhatsAppApiError);
    await expect(getWabaPhoneNumber({ wabaId: WABA, phoneNumberId: '12/34', accessToken: 'tok' })).rejects.toThrow(WhatsAppApiError);
    await expect(getWabaPhoneNumber({ wabaId: WABA, phoneNumberId: PNID, accessToken: '' })).rejects.toThrow(WhatsAppApiError);
    expect(axios.get).not.toHaveBeenCalled();
  });

  test("turns Meta's error into WhatsAppApiError with its code", async () => {
    axios.get.mockRejectedValue({ response: { status: 401, data: { error: { code: 190, message: 'Invalid OAuth access token.' } } } });
    await expect(getWabaPhoneNumber({ wabaId: WABA, phoneNumberId: PNID, accessToken: 'tok' }))
      .rejects.toMatchObject({ name: 'WhatsAppApiError', code: 190, httpStatus: 401 });
  });
});

describe('subscribeApp', () => {
  test('posts to subscribed_apps and reports success', async () => {
    axios.post.mockResolvedValue({ data: { success: true } });
    await expect(subscribeApp({ wabaId: WABA, accessToken: 'tok' })).resolves.toBe(true);
    const [url, body, opts] = axios.post.mock.calls[0];
    expect(url).toBe(`https://graph.facebook.com/v25.0/${WABA}/subscribed_apps`);
    expect(body).toBeNull();
    expect(opts.headers.Authorization).toBe('Bearer tok');
  });

  test('throws WhatsAppApiError when Meta refuses', async () => {
    axios.post.mockRejectedValue({ response: { status: 403, data: { error: { code: 200, message: 'Permissions error' } } } });
    await expect(subscribeApp({ wabaId: WABA, accessToken: 'tok' })).rejects.toMatchObject({ code: 200 });
  });
});
