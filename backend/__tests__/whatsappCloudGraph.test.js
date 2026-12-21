// Phase W2: Graph helpers used by the beta "connect with an access token" route.
jest.mock('axios');

const axios = require('axios');
const {
  getWabaPhoneNumber, listPhoneNumbers, subscribeApp, exchangeCode, debugToken, registerPhone, WhatsAppApiError,
  getPhoneNumberPlatform, getCodeVerificationStatus, requestVerificationCode, verifyPhoneCode, metaText,
  getWabaReviewStatus, getPhoneNumberStatus,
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
    expect(opts.params).toEqual({ client_id: APP.appId, client_secret: 'shh', code: CODE, locale: 'en_US' });
  });

  test("exchangeCode sends the sign-in window's redirect_uri exactly, once", async () => {
    const REDIRECT = 'https://app.shopireachboost.com/whatsapp-connected';
    axios.get.mockResolvedValue({ data: { access_token: 'EAAB-business-token' } });
    await expect(exchangeCode({ code: CODE, ...APP, redirectUri: REDIRECT })).resolves.toBe('EAAB-business-token');
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(axios.get.mock.calls[0][1].params).toEqual({ client_id: APP.appId, client_secret: 'shh', code: CODE, locale: 'en_US', redirect_uri: REDIRECT });
    axios.get.mockReset();
    axios.get.mockRejectedValueOnce({ response: { status: 400, data: { error: { code: 100, error_subcode: 36008, message: 'redirect_uri is not identical' } } } });
    await expect(exchangeCode({ code: CODE, ...APP, redirectUri: REDIRECT })).rejects.toMatchObject({ code: 100, subcode: 36008 });
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  test("exchangeCode keeps Meta's subcode and message", async () => {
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

describe('getPhoneNumberPlatform (phase W4b)', () => {
  test("asks Meta whether the number is also on the WhatsApp Business app", async () => {
    axios.get.mockResolvedValue({ data: { id: PNID, is_on_biz_app: true, platform_type: 'CLOUD_API' } });
    await expect(getPhoneNumberPlatform({ phoneNumberId: PNID, accessToken: 'tok' }))
      .resolves.toEqual({ onBizApp: true, platformType: 'CLOUD_API' });
    const [url, opts] = axios.get.mock.calls[0];
    expect(url).toBe(`https://graph.facebook.com/v25.0/${PNID}`);
    expect(opts.headers.Authorization).toBe('Bearer tok');
    expect(opts.params.fields).toBe('is_on_biz_app,platform_type');
  });

  test('a number only on the Cloud API, or no answer, is not on the Business app', async () => {
    axios.get.mockResolvedValueOnce({ data: { id: PNID, is_on_biz_app: false, platform_type: 'CLOUD_API' } });
    await expect(getPhoneNumberPlatform({ phoneNumberId: PNID, accessToken: 'tok' })).resolves.toEqual({ onBizApp: false, platformType: 'CLOUD_API' });
    axios.get.mockResolvedValueOnce({ data: { id: PNID, is_on_biz_app: 'true' } });
    await expect(getPhoneNumberPlatform({ phoneNumberId: PNID, accessToken: 'tok' })).resolves.toEqual({ onBizApp: false, platformType: null });
  });

  test('refuses bad input before calling Meta, and passes on Meta errors', async () => {
    await expect(getPhoneNumberPlatform({ phoneNumberId: '12/34', accessToken: 'tok' })).rejects.toThrow(WhatsAppApiError);
    await expect(getPhoneNumberPlatform({ phoneNumberId: PNID, accessToken: '' })).rejects.toThrow(WhatsAppApiError);
    expect(axios.get).not.toHaveBeenCalled();
    axios.get.mockRejectedValue({ response: { status: 400, data: { error: { code: 100, message: 'Tried accessing nonexisting field' } } } });
    await expect(getPhoneNumberPlatform({ phoneNumberId: PNID, accessToken: 'tok' }))
      .rejects.toMatchObject({ name: 'WhatsAppApiError', code: 100, httpStatus: 400 });
  });
});

// Meta's error body as axios rejects it.
function metaError(error, status = 400) {
  return Object.assign(new Error('Request failed'), { response: { status, data: { error } } });
}

describe("Meta's error details (phase W4c)", () => {
  test('keeps error_data.details and error_user_msg, with long digit runs masked', async () => {
    axios.post.mockRejectedValueOnce(metaError({
      message: '(#100) Invalid parameter', code: 100,
      error_data: { details: 'Phone number +91 98988 16322 is not verified\nfor id 1469284262945449' },
      error_user_msg: 'Verify the number first.',
    }));
    const err = await registerPhone({ phoneNumberId: PNID, accessToken: 'tok', pin: '123456' }).catch((e) => e);
    expect(err).toBeInstanceOf(WhatsAppApiError);
    expect(err.code).toBe(100);
    expect(err.details).toBe('Phone number [number] is not verified for id [number]');
    expect(err.userMsg).toBe('Verify the number first.');
    expect(err.message).toBe(
      'WhatsApp API error 100: (#100) Invalid parameter (Phone number [number] is not verified for id [number] / Verify the number first.)'
    );
    expect(err.message).not.toMatch(/98988|1469284262945449/);
  });

  test('an error without details keeps the old message exactly', async () => {
    axios.post.mockRejectedValueOnce(metaError({ message: 'Two step verification PIN Mismatch', code: 133005 }));
    const err = await registerPhone({ phoneNumberId: PNID, accessToken: 'tok', pin: '123456' }).catch((e) => e);
    expect(err.message).toBe('WhatsApp API error 133005: Two step verification PIN Mismatch');
    expect(err.details).toBeNull();
    expect(err.userMsg).toBeNull();
  });

  test('metaText: one line, 200 chars at most, nothing for non-text', () => {
    expect(metaText('a\n  b')).toBe('a b');
    expect(metaText('x'.repeat(300))).toHaveLength(200);
    expect(metaText(42)).toBeNull();
    expect(metaText('   ')).toBeNull();
    expect(metaText('code 123456 expired')).toBe('code 123456 expired');
  });
});

describe('number verification helpers (phase W4c)', () => {
  test('getCodeVerificationStatus reads the one field and upper-cases it', async () => {
    axios.get.mockResolvedValueOnce({ data: { id: PNID, code_verification_status: 'not_verified' } });
    await expect(getCodeVerificationStatus({ phoneNumberId: PNID, accessToken: 'tok' })).resolves.toBe('NOT_VERIFIED');
    const [url, opts] = axios.get.mock.calls[0];
    expect(url).toBe(`https://graph.facebook.com/v25.0/${PNID}`);
    expect(opts.params).toEqual({ fields: 'code_verification_status' });
    expect(opts.headers).toEqual({ Authorization: 'Bearer tok' });
    axios.get.mockResolvedValueOnce({ data: { id: PNID } });
    await expect(getCodeVerificationStatus({ phoneNumberId: PNID, accessToken: 'tok' })).resolves.toBeNull();
    axios.get.mockResolvedValueOnce({ data: { code_verification_status: 'VERIFIED; drop' } });
    await expect(getCodeVerificationStatus({ phoneNumberId: PNID, accessToken: 'tok' })).resolves.toBeNull();
  });

  test('requestVerificationCode asks for an SMS in English', async () => {
    axios.post.mockResolvedValueOnce({ data: { success: true } });
    await expect(requestVerificationCode({ phoneNumberId: PNID, accessToken: 'tok' })).resolves.toBe(true);
    const [url, body, opts] = axios.post.mock.calls[0];
    expect(url).toBe(`https://graph.facebook.com/v25.0/${PNID}/request_code`);
    expect(body).toBeNull();
    expect(opts.params).toEqual({ code_method: 'SMS', language: 'en' });
    expect(opts.headers).toEqual({ Authorization: 'Bearer tok' });
  });

  test('verifyPhoneCode sends the 6 digits and maps a refusal', async () => {
    axios.post.mockResolvedValueOnce({ data: { success: true } });
    await expect(verifyPhoneCode({ phoneNumberId: PNID, accessToken: 'tok', code: '123456' })).resolves.toBe(true);
    const [url, body] = axios.post.mock.calls[0];
    expect(url).toBe(`https://graph.facebook.com/v25.0/${PNID}/verify_code`);
    expect(body).toEqual({ code: '123456' });
    axios.post.mockRejectedValueOnce(metaError({ message: "Code couldn't be verified", code: 136025 }));
    await expect(verifyPhoneCode({ phoneNumberId: PNID, accessToken: 'tok', code: '654321' })).rejects.toMatchObject({ code: 136025 });
  });

  test('bad id, missing token or a code that is not 6 digits never reach Meta', async () => {
    await expect(getCodeVerificationStatus({ phoneNumberId: '../x', accessToken: 'tok' })).rejects.toThrow(WhatsAppApiError);
    await expect(requestVerificationCode({ phoneNumberId: PNID, accessToken: '' })).rejects.toThrow(WhatsAppApiError);
    await expect(verifyPhoneCode({ phoneNumberId: PNID, accessToken: 'tok', code: '12345' })).rejects.toThrow(WhatsAppApiError);
    await expect(verifyPhoneCode({ phoneNumberId: PNID, accessToken: 'tok', code: '12345a' })).rejects.toThrow(WhatsAppApiError);
    expect(axios.get).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
  });
});

describe('account review helper (phase W4d)', () => {
  test("getWabaReviewStatus reads the WhatsApp account's review status", async () => {
    axios.get.mockResolvedValueOnce({ data: { id: WABA, account_review_status: 'pending' } });
    await expect(getWabaReviewStatus({ wabaId: WABA, accessToken: 'tok' })).resolves.toBe('PENDING');
    const [url, opts] = axios.get.mock.calls[0];
    expect(url).toBe(`https://graph.facebook.com/v25.0/${WABA}`);
    expect(opts.params).toEqual({ fields: 'account_review_status' });
    expect(opts.headers).toEqual({ Authorization: 'Bearer tok' });
    axios.get.mockResolvedValueOnce({ data: { id: WABA } });
    await expect(getWabaReviewStatus({ wabaId: WABA, accessToken: 'tok' })).resolves.toBeNull();
    axios.get.mockRejectedValueOnce({ response: { status: 400, data: { error: { code: 100, message: 'Unknown field' } } } });
    await expect(getWabaReviewStatus({ wabaId: WABA, accessToken: 'tok' })).rejects.toMatchObject({ code: 100 });
    await expect(getWabaReviewStatus({ wabaId: 'x', accessToken: 'tok' })).rejects.toBeInstanceOf(WhatsAppApiError);
    await expect(getWabaReviewStatus({ wabaId: WABA, accessToken: '' })).rejects.toBeInstanceOf(WhatsAppApiError);
  });
});

describe('slow registration (phase W4d)', () => {
  test('registerPhone waits up to 60 s, and a timeout is flagged as Meta being slow, not a refusal', async () => {
    axios.post.mockResolvedValueOnce({ data: { success: true } });
    await registerPhone({ phoneNumberId: PNID, accessToken: 'tok', pin: '048213' });
    expect(axios.post.mock.calls[0][2].timeout).toBe(60000);
    axios.post.mockRejectedValueOnce(Object.assign(new Error('timeout of 60000ms exceeded'), { code: 'ECONNABORTED' }));
    const slow = await registerPhone({ phoneNumberId: PNID, accessToken: 'tok', pin: '048213' }).catch((e) => e);
    expect(slow).toBeInstanceOf(WhatsAppApiError);
    expect(slow.timedOut).toBe(true);
    axios.post.mockRejectedValueOnce({ response: { status: 400, data: { error: { code: 100, message: '(#100) Invalid parameter' } } } });
    const refused = await registerPhone({ phoneNumberId: PNID, accessToken: 'tok', pin: '048213' }).catch((e) => e);
    expect(refused.timedOut).toBe(false);
  });

  test("getPhoneNumberStatus reads the number's own status", async () => {
    axios.get.mockResolvedValueOnce({ data: { id: PNID, status: 'connected' } });
    await expect(getPhoneNumberStatus({ phoneNumberId: PNID, accessToken: 'tok' })).resolves.toBe('CONNECTED');
    const [url, opts] = axios.get.mock.calls[0];
    expect(url).toBe(`https://graph.facebook.com/v25.0/${PNID}`);
    expect(opts.params).toEqual({ fields: 'status' });
    axios.get.mockResolvedValueOnce({ data: { id: PNID } });
    await expect(getPhoneNumberStatus({ phoneNumberId: PNID, accessToken: 'tok' })).resolves.toBeNull();
    await expect(getPhoneNumberStatus({ phoneNumberId: 'x', accessToken: 'tok' })).rejects.toBeInstanceOf(WhatsAppApiError);
  });
});

describe('uploadTemplateMedia (phase W7: example image for an IMAGE header)', () => {
  const { uploadTemplateMedia } = require('../utils/whatsappCloud');
  const APP = '2205743563355364';
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const args = (extra = {}) => ({ appId: APP, accessToken: 'tok', fileName: 'cart-image-example.jpg', fileType: 'image/jpeg', bytes, ...extra });

  test('starts an upload session on the app, sends the bytes, returns the handle', async () => {
    axios.post
      .mockResolvedValueOnce({ data: { id: 'upload:MTphdHRhY2g6abc?sig=ARx' } })
      .mockResolvedValueOnce({ data: { h: '4::aW1hZ2UvanBlZw==:ARZ' } });
    await expect(uploadTemplateMedia(args())).resolves.toBe('4::aW1hZ2UvanBlZw==:ARZ');

    const [url1, body1, opts1] = axios.post.mock.calls[0];
    expect(url1).toBe(`https://graph.facebook.com/v25.0/${APP}/uploads`);
    expect(body1).toBeNull();
    expect(opts1.params).toEqual({ file_name: 'cart-image-example.jpg', file_length: bytes.length, file_type: 'image/jpeg' });
    expect(opts1.headers.Authorization).toBe('OAuth tok');

    const [url2, body2, opts2] = axios.post.mock.calls[1];
    expect(url2).toBe('https://graph.facebook.com/v25.0/upload:MTphdHRhY2g6abc?sig=ARx');
    expect(body2).toBe(bytes);
    expect(opts2.headers).toMatchObject({ Authorization: 'OAuth tok', file_offset: '0', 'Content-Type': 'image/jpeg' });
    // The token never goes in a URL or query string.
    expect(`${url1} ${JSON.stringify(opts1.params)} ${url2}`).not.toContain('tok');
  });

  test('refuses a missing app id, odd files and types before calling Meta', async () => {
    await expect(uploadTemplateMedia(args({ appId: '' }))).rejects.toThrow('Meta app id missing');
    await expect(uploadTemplateMedia(args({ accessToken: '' }))).rejects.toThrow(WhatsAppApiError);
    await expect(uploadTemplateMedia(args({ fileType: 'image/webp' }))).rejects.toThrow(WhatsAppApiError);
    await expect(uploadTemplateMedia(args({ fileName: '../x.jpg' }))).rejects.toThrow(WhatsAppApiError);
    await expect(uploadTemplateMedia(args({ bytes: Buffer.alloc(0) }))).rejects.toThrow(WhatsAppApiError);
    await expect(uploadTemplateMedia(args({ bytes: Buffer.alloc(5 * 1024 * 1024 + 1) }))).rejects.toThrow(WhatsAppApiError);
    expect(axios.post).not.toHaveBeenCalled();
  });

  test("passes on Meta's error, and fails without a session or a handle", async () => {
    axios.post.mockRejectedValueOnce({ response: { status: 400, data: { error: { code: 100, message: 'Invalid parameter' } } } });
    await expect(uploadTemplateMedia(args())).rejects.toMatchObject({ code: 100 });

    axios.post.mockResolvedValueOnce({ data: {} });
    await expect(uploadTemplateMedia(args())).rejects.toThrow('upload session not started');

    axios.post.mockResolvedValueOnce({ data: { id: 'upload:abc' } }).mockResolvedValueOnce({ data: {} });
    await expect(uploadTemplateMedia(args())).rejects.toThrow('upload returned no handle');

    axios.post.mockResolvedValueOnce({ data: { id: 'upload:abc' } })
      .mockRejectedValueOnce({ response: { status: 403, data: { error: { code: 200, message: 'Permissions error' } } } });
    await expect(uploadTemplateMedia(args())).rejects.toMatchObject({ code: 200 });
  });
});

describe('listLibraryTemplates (phase W8)', () => {
  const { listLibraryTemplates } = require('../utils/whatsappCloud');

  test('reads the library with filters and keeps only what we use', async () => {
    axios.get.mockResolvedValue({ data: { data: [
      { name: 'low_balance_warning_1', language: 'en_US', category: 'UTILITY', usecase: 'LOW_BALANCE_WARNING', header: 'Low', body: 'Hi {{1}}', body_params: ['Jim'], buttons: [{ type: 'URL', text: 'Pay', url: 'https://x.com/' }], id: '9' },
      { nope: true },
    ] } });
    const rows = await listLibraryTemplates({ accessToken: 'tok', usecase: 'ORDER_CONFIRMATION', language: 'en_US', industry: 'E_COMMERCE', search: 'bad&x=1' });
    const [url, opts] = axios.get.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v25.0/message_template_library');
    expect(opts.params).toEqual({ usecase: 'ORDER_CONFIRMATION', language: 'en_US', industry: 'E_COMMERCE' });
    expect(opts.headers.Authorization).toBe('Bearer tok');
    expect(rows).toEqual([{
      name: 'low_balance_warning_1', language: 'en_US', category: 'UTILITY', usecase: 'LOW_BALANCE_WARNING', header: 'Low',
      body: 'Hi {{1}}', bodyParams: ['Jim'], buttons: [{ type: 'URL', text: 'Pay', url: 'https://x.com/' }],
    }]);
  });

  test("passes on Meta's error", async () => {
    axios.get.mockRejectedValue({ response: { status: 400, data: { error: { code: 100, message: 'Unsupported get request' } } } });
    await expect(listLibraryTemplates({ accessToken: 'tok' })).rejects.toMatchObject({ code: 100 });
    await expect(listLibraryTemplates({})).rejects.toThrow('missing access token');
  });
});
