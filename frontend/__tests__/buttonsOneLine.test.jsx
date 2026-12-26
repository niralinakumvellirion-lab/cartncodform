/** Phase 172 — a plain button never breaks its text over two lines ("Create offer" did on Upsell offers). */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { render } from '@testing-library/react';

jest.mock('../app/admin/components/SuspendedGate', () => ({ __esModule: true, default: ({ children }) => children }));
jest.mock('../app/admin/components/PlanGate', () => ({ __esModule: true, default: ({ children }) => children }));
jest.mock('../app/admin/components/AdminNav', () => ({ __esModule: true, default: () => null }));

const AdminLayout = require('../app/admin/layout').default;

test('every admin page carries the one-line rule for buttons', () => {
  const { container } = render(<AdminLayout><button type="button">Create offer</button></AdminLayout>);
  const css = container.querySelector('style').textContent;
  expect(css).toMatch(/^button:where\(/);
  expect(css).toContain('white-space: nowrap');
  expect(css).toContain(':not([inert] *)'); // store previews keep the store's own wrapping
});

test('Create offer says so itself too: it is the shared button (phase 191)', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '../app/admin', f), 'utf8');
  expect(read('screens/Offers.jsx')).toMatch(/<Button .*>\{now \? 'Open offer' : 'Create offer'\}<\/Button>/);
  expect(read('look/styles.js')).toMatch(/\.lo-btn[^{}]*\{[^}]*white-space:nowrap/);
});
