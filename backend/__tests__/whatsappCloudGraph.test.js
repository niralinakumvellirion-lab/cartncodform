// Phase W2: Graph helpers used by the beta "connect with an access token" route.
jest.mock('axios');

const axios = require('axios');
const {
  getWabaPhoneNumber, listPhoneNumbers, subscribeApp, exchangeCode, debugToken, registerPhone, WhatsAppApiError,
} = require('../utils/whatsappCloud');

const WABA = '1920206902685580';
const PNID = '1469284262945449';

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.WHATSAPP_GRAPH_VERSION;
});

describe('listPhoneNumbers', () => {
  test('lists the numbers in a WABA with the business token, skipping bad rows', async () => {
    axios.get.mockResolvedValueOnce({ data: { data: [
      { id: PNID, display_phone_number: '+1 555-645-8925', verified_name: 'Test Number' },
      { id: 'nope' },
      { id: 1469284262945450 },
    ] } });
    await expect(listPhoneNumbers({ wabaId: WABA, accessToken: 'tok' })).resolves.toEqual([
      { id: PNID, displayPhoneNumber: '+1 555-645-8925', verifiedName: 'Test Number' },
      { id: '1469284262945450', displayPhoneNumber: null, verifiedName: null },
    ]);
    const [url, opts] = axios.get.mock.calls[0];
    expect(url).toBe(`https://graph.facebook.com/v25.0/${WABA}/phone_numbers`);
    expect(opts.headers).toEqual({ Authorization: 'Bearer tok' });
  });

  test('refuses a bad id or a missing token without calling Meta', async () => {
    await expect(listPhoneNumbers({ wabaId: '../me', accessToken: 'tok' })).rejects.toThrow(WhatsAppApiError);
    await expect(listPhoneNumbers({ wabaId: WABA, accessToken: '' })).rejects.toThrow(WhatsAppApiError);
    expect(axios.get).not.toHaveBeenCalled();
  });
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

describe('createTemplate (phase W3)', () => {
  const { createTemplate } = require('../utils/whatsappCloud');
  const body = { name: 'srb_order_confirmation_v1', language: 'en', category: 'UTILITY', components: [] };

  test('posts the template to the WABA and returns Meta id and status', async () => {
    axios.post.mockResolvedValue({ data: { id: '998877', status: 'PENDING', category: 'UTILITY' } });
    await expect(createTemplate({ wabaId: WABA, accessToken: 'tok', body })).resolves.toEqual({ id: '998877', status: 'PENDING', category: 'UTILITY' });
    const [url, sent, opts] = axios.post.mock.calls[0];
    expect(url).toBe(`https://graph.facebook.com/v25.0/${WABA}/message_templates`);
    expect(sent).toBe(body);
    expect(opts.headers.Authorization).toBe('Bearer tok');
  });

  test('refuses bad ids and names before calling Meta', async () => {
    await expect(createTemplate({ wabaId: '../x', accessToken: 'tok', body })).rejects.toThrow(WhatsAppApiError);
    await expect(createTemplate({ wabaId: WABA, accessToken: 'tok', body: { ...body, name: 'Bad Name' } })).rejects.toThrow(WhatsAppApiError);
    expect(axios.post).not.toHaveBeenCalled();
  });

  test('passes on Meta errors with the code', async () => {
    axios.post.mockRejectedValue({ response: { status: 400, data: { error: { code: 100, error_subcode: 2388024, message: 'exists' } } } });
    await expect(createTemplate({ wabaId: WABA, accessToken: 'tok', body })).rejects.toMatchObject({ code: 100 });
  });
});

describe('getTemplatesByName (phase W3)', () => {
  const { getTemplatesByName } = require('../utils/whatsappCloud');

  test('returns only exact-name rows with status and rejection reason', async () => {
    axios.get.mockResolvedValue({ data: { data: [
      { id: '1', name: 'srb_abandoned_cart_v1', language: 'en', status: 'REJECTED', category: 'MARKETING', rejected_reason: 'INVALID_FORMAT' },
      { id: '2', name: 'srb_abandoned_cart_v1_old', language: 'en', status: 'APPROVED' },
      { id: '3', name: 'srb_abandoned_cart_v1', language: 'hi', status: 'APPROVED', rejected_reason: 'NONE' },
    ] } });
    const rows = await getTemplatesByName({ wabaId: WABA, accessToken: 'tok', name: 'srb_abandoned_cart_v1' });
    expect(rows).toEqual([
      { id: '1', name: 'srb_abandoned_cart_v1', language: 'en', status: 'REJECTED', category: 'MARKETING', rejectedReason: 'INVALID_FORMAT' },
      { id: '3', name: 'srb_abandoned_cart_v1', language: 'hi', status: 'APPROVED', category: null, rejectedReason: null },
    ]);
    expect(axios.get.mock.calls[0][1].params).toMatchObject({ name: 'srb_abandoned_cart_v1' });
  });
});

describe('Embedded Signup helpers (phase W4)', () => {
  const CODE = 'AQBx-signup-code-from-fb-login-1234567890';
  const APP = { appId: '2205743563355364', appSecret: 'shh' };

  test('exchangeCode swaps the code server-side with our app id and secret', async () => {
    axios.get.mockResolvedValue({ data: { access_token: 'EAAB-business-token', token_type: 'bearer' } });
    await expect(exchangeCode({ code: CODE, ...APP })).resolves.toBe('EAAB-business-token');
    const [url, opts] = axios.get.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v25.0/oauth/access_token');
    expect(opts.params).toEqual({ client_id: APP.appId, client_secret: 'shh', code: CODE });
  });

  test('exchangeCode retries once with an empty redirect_uri when Meta says it does not match', async () => {
    const mismatch = { response: { status: 400, data: { error: {
      code: 100, error_subcode: 36008, message: 'Error validating verification code. Please make sure your redirect_uri is identical to the one you used in the OAuth dialog request',
    } } } };
    axios.get.mockRejectedValueOnce(mismatch).mockResolvedValueOnce({ data: { access_token: 'EAAB-business-token' } });
    await expect(exchangeCode({ code: CODE, ...APP })).resolves.toBe('EAAB-business-token');
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(axios.get.mock.calls[0][1].params).toEqual({ client_id: APP.appId, client_secret: 'shh', code: CODE });
    expect(axios.get.mock.calls[1][1].params).toEqual({ client_id: APP.appId, client_secret: 'shh', code: CODE, redirect_uri: '' });

    axios.get.mockReset();
    axios.get.mockRejectedValueOnce(mismatch).mockRejectedValueOnce(mismatch);
    await expect(exchangeCode({ code: CODE, ...APP })).rejects.toMatchObject({ code: 100, subcode: 36008 });
    expect(axios.get).toHaveBeenCalledTimes(2);
  });

  test('exchangeCode tries no redirect_uri, then the page address, then empty, only on 36008', async () => {
    const PAGE = 'https://app.shopireachboost.com/admin/whatsapp?embedded=1&shop=beta.myshopify.com';
    const mismatch = { response: { status: 400, data: { error: { code: 100, error_subcode: 36008, message: 'redirect_uri is not identical' } } } };
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    axios.get.mockRejectedValueOnce(mismatch).mockResolvedValueOnce({ data: { access_token: 'EAAB-business-token' } });
    await expect(exchangeCode({ code: CODE, ...APP, pageUrl: PAGE })).resolves.toBe('EAAB-business-token');
    expect(axios.get.mock.calls.map((c) => c[1].params.redirect_uri)).toEqual([undefined, PAGE]);
    expect(log.mock.calls.map((c) => c.join(' ')).join('\n')).toContain('code exchange worked with redirect_uri: page');
    expect(log.mock.calls.map((c) => c.join(' ')).join('\n')).not.toContain(PAGE);

    axios.get.mockReset();
    axios.get.mockRejectedValueOnce(mismatch).mockRejectedValueOnce(mismatch).mockResolvedValueOnce({ data: { access_token: 'EAAB-2' } });
    await expect(exchangeCode({ code: CODE, ...APP, pageUrl: PAGE })).resolves.toBe('EAAB-2');
    expect(axios.get.mock.calls.map((c) => c[1].params.redirect_uri)).toEqual([undefined, PAGE, '']);

    axios.get.mockReset();
    axios.get.mockRejectedValue(mismatch);
    await expect(exchangeCode({ code: CODE, ...APP, pageUrl: PAGE })).rejects.toMatchObject({ subcode: 36008 });
    expect(axios.get).toHaveBeenCalledTimes(3);

    axios.get.mockReset();
    axios.get.mockRejectedValueOnce(mismatch).mockRejectedValueOnce({ response: { status: 400, data: { error: { code: 100, error_subcode: 36009, message: 'This authorization code has been used.' } } } });
    await expect(exchangeCode({ code: CODE, ...APP, pageUrl: PAGE })).rejects.toMatchObject({ subcode: 36009 });
    expect(axios.get).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  test('exchangeCode does not retry other refusals and keeps the subcode', async () => {
    axios.get.mockRejectedValueOnce({ response: { status: 400, data: { error: { code: 100, error_subcode: 36007, message: 'This authorization code has expired.' } } } });
    await expect(exchangeCode({ code: CODE, ...APP })).rejects.toMatchObject({ code: 100, subcode: 36007, title: 'This authorization code has expired.' });
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  test('exchangeCode refuses a bad code or missing app config, and passes on Meta errors', async () => {
    await expect(exchangeCode({ code: 'short', ...APP })).rejects.toThrow(WhatsAppApiError);
    await expect(exchangeCode({ code: 'has a space in it 1234', ...APP })).rejects.toThrow(WhatsAppApiError);
    await expect(exchangeCode({ code: CODE, appId: APP.appId, appSecret: '' })).rejects.toThrow(WhatsAppApiError);
    expect(axios.get).not.toHaveBeenCalled();
    axios.get.mockRejectedValue({ response: { status: 400, data: { error: { code: 100, message: 'This authorization code has been used.' } } } });
    await expect(exchangeCode({ code: CODE, ...APP })).rejects.toMatchObject({ code: 100 });
    axios.get.mockResolvedValue({ data: {} });
    await expect(exchangeCode({ code: CODE, ...APP })).rejects.toThrow(/no access token/);
  });

  test('debugToken lists the shared WhatsApp accounts, newest first, ids only', async () => {
    axios.get.mockResolvedValueOnce({ data: { data: { app_id: '2205743563355364', is_valid: true, granular_scopes: [
      { scope: 'business_management', target_ids: ['111111111'] },
      { scope: 'whatsapp_business_management', target_ids: ['2020202020202020', 1920206902685580, '2020202020202020', '../x'] },
      { scope: 'whatsapp_business_messaging', target_ids: ['333333333'] },
    ] } } });
    const out = await debugToken({ token: 'tok', ...APP });
    expect(out.wabaIds).toEqual(['2020202020202020', '1920206902685580']);
  });

  test('debugToken reads the app and end date with the app token; 0 means never', async () => {
    axios.get.mockResolvedValueOnce({ data: { data: { app_id: '2205743563355364', is_valid: true, expires_at: 1802520000 } } });
    await expect(debugToken({ token: 'tok', ...APP })).resolves.toEqual({
      appId: '2205743563355364', isValid: true, expiresAt: new Date(1802520000 * 1000), wabaIds: [],
    });
    const [url, opts] = axios.get.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v25.0/debug_token');
    expect(opts.params).toEqual({ input_token: 'tok', access_token: '2205743563355364|shh' });
    axios.get.mockResolvedValueOnce({ data: { data: { app_id: 2205743563355364, is_valid: true, expires_at: 0 } } });
    await expect(debugToken({ token: 'tok', ...APP })).resolves.toMatchObject({ appId: '2205743563355364', expiresAt: null });
  });

  test('registerPhone posts the 6-digit PIN for the number with the business token', async () => {
    axios.post.mockResolvedValue({ data: { success: true } });
    await expect(registerPhone({ phoneNumberId: PNID, accessToken: 'tok', pin: '048213' })).resolves.toBe(true);
    const [url, body, opts] = axios.post.mock.calls[0];
    expect(url).toBe(`https://graph.facebook.com/v25.0/${PNID}/register`);
    expect(body).toEqual({ messaging_product: 'whatsapp', pin: '048213' });
    expect(opts.headers.Authorization).toBe('Bearer tok');
  });

  test('registerPhone refuses a bad id or PIN before calling Meta', async () => {
    await expect(registerPhone({ phoneNumberId: '1/2', accessToken: 'tok', pin: '123456' })).rejects.toThrow(WhatsAppApiError);
    await expect(registerPhone({ phoneNumberId: PNID, accessToken: 'tok', pin: '12345' })).rejects.toThrow(WhatsAppApiError);
    await expect(registerPhone({ phoneNumberId: PNID, accessToken: '', pin: '123456' })).rejects.toThrow(WhatsAppApiError);
    expect(axios.post).not.toHaveBeenCalled();
  });
});
