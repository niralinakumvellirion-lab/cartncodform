/**
 * Phase 134: apiSend gives up after 30 s unless the caller asks for longer (copying a video).
 */
import { apiSend } from '../lib/api';

beforeEach(() => {
  jest.useFakeTimers();
  window.shopify = { idToken: () => Promise.resolve('t') };
  global.fetch = jest.fn((_u, { signal }) => new Promise((_r, reject) => {
    signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  }));
});
afterEach(() => { jest.useRealTimers(); delete window.shopify; delete global.fetch; });

test.each([[undefined, 30000], [120000, 120000]])('asked for %s: waits %s ms', async (asked, ms) => {
  let error = null;
  apiSend('/api/x', 'POST', {}, asked).catch((e) => { error = e; });
  await jest.advanceTimersByTimeAsync(ms - 1000);
  expect(error).toBeNull();
  await jest.advanceTimersByTimeAsync(1000);
  expect(error.message).toBe('Request timed out');
});
