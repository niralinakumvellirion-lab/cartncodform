/**
 * Phase AR7: merchants see plain error words (no "CORS", no raw response body), and errors show as an
 * App Bridge toast instead of window.alert.
 */
import { apiGet, apiSend } from '../lib/api';
import { showError } from '../lib/notify';

let warn;
beforeEach(() => {
  window.shopify = { idToken: jest.fn().mockResolvedValue('session-jwt'), toast: { show: jest.fn() } };
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { jest.restoreAllMocks(); delete global.fetch; });

const reply = (status, body) => Promise.resolve({
  ok: status < 400, status,
  json: () => Promise.resolve(body),
  text: () => Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)),
});

test('showError uses the App Bridge toast', () => {
  showError('Failed to save');
  expect(window.shopify.toast.show).toHaveBeenCalledWith('Failed to save', { isError: true });
});

test('showError without App Bridge only writes to the console', () => {
  delete window.shopify;
  showError('Failed to save');
  expect(warn).toHaveBeenCalledWith('Failed to save');
});

test('a network failure says so in plain words', async () => {
  global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  await expect(apiGet('/api/x')).rejects.toThrow('We could not reach ShopiReachBoost. Check your connection and try again.');
});

test("a failed GET shows the server's message, or a plain one, never the raw body", async () => {
  global.fetch = jest.fn().mockReturnValue(reply(500, '<html>Internal Server Error stack trace</html>'));
  await expect(apiGet('/api/x')).rejects.toThrow('Something went wrong (500). Please try again.');
  global.fetch = jest.fn().mockReturnValue(reply(400, { error: 'Pick at least one product' }));
  await expect(apiGet('/api/x')).rejects.toThrow('Pick at least one product');
});

test("a failed send shows the server's message, or a plain one", async () => {
  global.fetch = jest.fn().mockReturnValue(reply(500, {}));
  await expect(apiSend('/api/x', 'POST', {})).rejects.toThrow('Something went wrong (500). Please try again.');
  global.fetch = jest.fn().mockReturnValue(reply(422, { error: 'Price must be more than 0' }));
  await expect(apiSend('/api/x', 'POST', {})).rejects.toThrow('Price must be more than 0');
});
