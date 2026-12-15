/**
 * app/platform/layout.js wraps every staff platform page. Its server HTML must hydrate without a mismatch:
 * a <style> with text children was escaped on the server ('Manrope' → &#x27;Manrope&#x27;), browsers keep
 * <style> content raw, so React threw "Text content does not match" (#425, #418, #423 in production) and
 * re-rendered the whole document on the client, after first painting it with invalid CSS.
 */
import { TextEncoder } from 'util';
import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import PlatformLayout from '../app/platform/layout';

// react-dom/server needs TextEncoder, which jsdom lacks. act() needs the act environment flag.
global.TextEncoder ??= TextEncoder;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { renderToString } = require('react-dom/server');

const page = () => (
  <PlatformLayout>
    <h1>Staff sign-in</h1>
  </PlatformLayout>
);

describe('PlatformLayout', () => {
  it('server HTML keeps the font CSS as written (no entity-escaped quotes)', () => {
    const html = renderToString(page());
    const css = html.match(/<style[^>]*>([\s\S]*?)<\/style>/)[1];
    expect(css).toContain("font-family: 'Manrope', sans-serif");
    expect(css).toContain("font-family: 'JetBrains Mono', monospace");
    expect(css).not.toMatch(/&#x27;|&quot;|&amp;|&gt;|&lt;/);
  });

  it('hydrates its own server HTML without a mismatch', async () => {
    const container = document.createElement('div');
    container.innerHTML = renderToString(page()); // parsed like a browser: <style> content stays raw
    document.body.appendChild(container);
    const recoverable = [];
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await act(async () => {
        hydrateRoot(container, page(), { onRecoverableError: (err) => recoverable.push(err.message) });
      });
      expect(recoverable).toEqual([]);
      expect(consoleError).not.toHaveBeenCalled();
      expect(container.querySelector('.platform-root h1').textContent).toBe('Staff sign-in');
    } finally {
      consoleError.mockRestore();
      container.remove();
    }
  });
});
