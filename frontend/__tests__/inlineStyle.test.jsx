/**
 * <InlineStyle css> (app/components/InlineStyle.jsx): CSS written in code survives server rendering.
 * <style>{css}</style> sent `.a&gt;b`, `content:&quot;&quot;` … in server HTML (React escapes text, browsers
 * keep <style> content raw), so the CSS broke and hydration failed. The admin had 30 of them.
 */
import fs from 'fs';
import path from 'path';
import { TextEncoder } from 'util';
import { act } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import InlineStyle, { rawCss } from '../app/components/InlineStyle';

// react-dom/server needs TextEncoder, which jsdom lacks. act() needs the act environment flag.
global.TextEncoder ??= TextEncoder;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { renderToString } = require('react-dom/server');

// Every character React escapes in text, as the admin CSS uses them.
const CSS = `.a>:first-child{margin:0} .b::before{content:""} .c{font-family:'Inter', sans-serif} .d{--x:1}.d&.e{x:1} @media (width < 600px){.f{x:1}}`;

// Server-render, parse the HTML like a browser, hydrate: the recoverable errors React reports.
async function hydrationErrors(element) {
  const container = document.createElement('div');
  container.innerHTML = renderToString(element);
  document.body.appendChild(container);
  const errors = [];
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    await act(async () => {
      hydrateRoot(container, element, { onRecoverableError: (e) => errors.push(e.message) });
    });
    return { errors, container };
  } finally {
    consoleError.mockRestore();
    container.remove();
  }
}

describe('InlineStyle', () => {
  it('<style>{css}</style> is the bug: escaped server CSS, hydration mismatch', async () => {
    expect(renderToString(<style>{CSS}</style>)).toContain('&gt;');
    const { errors } = await hydrationErrors(<div><style>{CSS}</style></div>);
    expect(errors[0]).toMatch(/Text content does not match/);
  });

  it('sends the CSS as written and hydrates without a mismatch', async () => {
    const html = renderToString(<InlineStyle css={CSS} />);
    expect(html).toBe(`<style>${CSS}</style>`);
    const { errors, container } = await hydrationErrors(<div><InlineStyle css={CSS} /></div>);
    expect(errors).toEqual([]);
    expect(container.querySelector('style').textContent).toBe(CSS);
  });

  it('renders the same CSS on the client', async () => {
    const container = document.createElement('div');
    await act(async () => { createRoot(container).render(<InlineStyle css={CSS} />); });
    expect(container.querySelector('style').textContent).toBe(CSS);
  });

  it('CSS text cannot close the tag', () => {
    const evil = '.x{color:red}</style><img src=x onerror="alert(1)"><style>';
    const container = document.createElement('div');
    container.innerHTML = renderToString(<InlineStyle css={evil} />);
    expect(container.querySelectorAll('style')).toHaveLength(1);
    expect(container.querySelector('img')).toBeNull();
    expect(rawCss('a{content:"</"}')).toBe('a{content:"<\\/"}');
    expect(rawCss(undefined)).toBe('');
  });
});

describe('no <style>{css}</style> in app/', () => {
  // app/platform/layout.js is fixed on its own branch (fix-platform-login-hydration).
  const SKIP = new Set(['platform/layout.js']);
  const appDir = path.join(__dirname, '../app');
  const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : /\.(js|jsx)$/.test(e.name) ? [p] : [];
  });

  it('every JSX <style> with CSS text uses InlineStyle', () => {
    const offenders = [];
    for (const file of files(appDir)) {
      const rel = path.relative(appDir, file).split(path.sep).join('/');
      if (SKIP.has(rel)) continue;
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(/<style(\s[^>]*)?>\s*\{/g)) {
        if (!/dangerouslySetInnerHTML|jsx/.test(m[1] || '')) offenders.push(`${rel}:${src.slice(0, m.index).split('\n').length}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
