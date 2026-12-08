import '@testing-library/jest-dom';

// Stub window.shopify (App Bridge) — used by handleExport
global.window.shopify = {
  idToken: jest.fn().mockResolvedValue('fake-token'),
};

// Stub URL.createObjectURL / revokeObjectURL — not in jsdom
if (!global.URL.createObjectURL) {
  global.URL.createObjectURL = jest.fn(() => 'blob:mock');
  global.URL.revokeObjectURL = jest.fn();
}

// Polaris reads window.matchMedia when it loads (breakpoints); jsdom has none.
if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false, media: query, onchange: null,
    addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; },
  });
}
