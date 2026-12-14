jest.mock('axios');

const crypto = require('crypto');
const axios = require('axios');
const {
  sendTemplate,
  verifySignature,
  isStopReply,
  isStartReply,
  e164ToWaId,
  waIdToE164,
  graphVersion,
  WhatsAppApiError,
} = require('../utils/whatsappCloud');

const OK = { phoneNumberId: '1469284262945449', accessToken: 'tok', to: '+919876543210', name: 'order_confirmation' };

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.WHATSAPP_GRAPH_VERSION;
  axios.post.mockResolvedValue({ data: { messages: [{ id: 'wamid.ABC' }] } });
});

describe('sendTemplate', () => {
  test('posts a template to the number id with a bearer token and returns the wamid', async () => {
    const r = await sendTemplate({ ...OK, language: 'en_US', components: [{ type: 'body', parameters: [] }] });
    expect(r).toEqual({ wamid: 'wamid.ABC' });
    const [url, body, cfg] = axios.post.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v25.0/1469284262945449/messages');
    expect(body).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '919876543210',
      type: 'template',
      template: { name: 'order_confirmation', language: { code: 'en_US' }, components: [{ type: 'body', parameters: [] }] },
    });
    expect(cfg.headers.Authorization).toBe('Bearer tok');
  });

  test('leaves components out when there are none', async () => {
    await sendTemplate(OK);
    expect(axios.post.mock.calls[0][1].template).toEqual({ name: 'order_confirmation', language: { code: 'en' } });
  });

  test('uses WHATSAPP_GRAPH_VERSION only when it looks like a version', async () => {
    process.env.WHATSAPP_GRAPH_VERSION = 'v26.0';
    expect(graphVersion()).toBe('v26.0');
    process.env.WHATSAPP_GRAPH_VERSION = '../evil';
    expect(graphVersion()).toBe('v25.0');
  });

  test.each([
    ['a number id with a path', { phoneNumberId: '123/../me' }],
    ['no token', { accessToken: '' }],
    ['a recipient without +', { to: '919876543210' }],
    ['a recipient with letters', { to: '+91abc' }],
    ['a template name with spaces', { name: 'Order Confirmation' }],
  ])('refuses %s without calling Meta', async (_l, over) => {
    await expect(sendTemplate({ ...OK, ...over })).rejects.toBeInstanceOf(WhatsAppApiError);
    expect(axios.post).not.toHaveBeenCalled();
  });

  test("maps Meta's error to code + short title", async () => {
    axios.post.mockRejectedValue({
      message: 'Request failed',
      response: { status: 400, data: { error: { code: 131030, message: 'Recipient phone number not in allowed list'.padEnd(300, '.') } } },
    });
    const err = await sendTemplate(OK).catch((e) => e);
    expect(err).toBeInstanceOf(WhatsAppApiError);
    expect(err.code).toBe(131030);
    expect(err.httpStatus).toBe(400);
    expect(err.title.length).toBe(200);
    expect(err.message).not.toContain('tok');
  });
});

describe('verifySignature', () => {
  const body = '{"object":"whatsapp_business_account"}';
  const sig = `sha256=${crypto.createHmac('sha256', 's3cret').update(body).digest('hex')}`;

  test('accepts the right signature', () => expect(verifySignature(body, sig, 's3cret')).toBe(true));
  test('rejects a wrong secret', () => expect(verifySignature(body, sig, 'other')).toBe(false));
  test('rejects a changed body', () => expect(verifySignature(`${body} `, sig, 's3cret')).toBe(false));
  test('rejects no header, no secret, wrong prefix, wrong length', () => {
    expect(verifySignature(body, undefined, 's3cret')).toBe(false);
    expect(verifySignature(body, sig, '')).toBe(false);
    expect(verifySignature(body, sig.replace('sha256=', 'sha1='), 's3cret')).toBe(false);
    expect(verifySignature(body, 'sha256=abc', 's3cret')).toBe(false);
    expect(verifySignature(undefined, sig, 's3cret')).toBe(false);
  });
});

describe('STOP / START replies', () => {
  test.each(['STOP', ' stop ', 'Stop!', 'Stop promotions', 'unsubscribe', 'opt-out', 'STOP ALL'])(
    '%p opts out',
    (t) => expect(isStopReply(t)).toBe(true)
  );
  test.each(['stop sending the blue one', 'cancel', 'cancel my order', 'end', '', null, undefined, 'START'])(
    '%p does not opt out',
    (t) => expect(isStopReply(t)).toBe(false)
  );
  test.each(['START', 'start', 'Unstop', 'opt in'])('%p opts back in', (t) => expect(isStartReply(t)).toBe(true));
  test('STOP is not START', () => expect(isStartReply('STOP')).toBe(false));
});

describe('number formats', () => {
  test('E.164 <-> wa_id', () => {
    expect(e164ToWaId('+919876543210')).toBe('919876543210');
    expect(waIdToE164('919876543210')).toBe('+919876543210');
    expect(e164ToWaId('919876543210')).toBeNull();
    expect(waIdToE164('+919876543210')).toBeNull();
    expect(waIdToE164({ $ne: 1 })).toBeNull();
  });
});
