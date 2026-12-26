/** Phase 160 — every search bar stays at the top while its list scrolls. */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent } from '@testing-library/react';
import { STICKY_BAR, backToListStart } from '../app/admin/lib/stickySearch';
import StoreTypePicker from '../app/admin/screens/StoreTypePicker';

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'app/admin/screens', f), 'utf8');

it('Customers: the bar sticks, and the page around it does not stop it', () => {
  expect(STICKY_BAR).toMatchObject({ position: 'sticky', top: 0 });
  const s = src('Customers.jsx');
  expect(s).toContain('data-testid="customers-search-bar" className="cu-bar" style={STICKY_BAR}');
  const css = s.slice(s.indexOf('const CSS = `'));
  expect(css).not.toMatch(/\.(lo|lo-in|lo-wk|lo-b|lo-l)\{[^}]*overflow/); // hidden would switch sticky off
});

it('Find my size: the search sits in its own sticky bar beside the list, not inside the heading box', () => {
  const { container } = render(<StoreTypePicker catalog={[{ id: 'shoes', name: 'Shoes', blurb: 'b', words: ['sneakers'] }]} onPick={() => {}} />);
  expect(container.querySelector('.stp > .stp-bar input')).toBeTruthy();
  expect(src('StoreTypePicker.jsx')).toMatch(/\.stp-bar\{position:sticky;top:0/);
  expect(src('StoreTypePicker.jsx')).not.toMatch(/\.stp\{[^}]*overflow:hidden/);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'sneak' } });
  expect(screen.getByRole('option')).toHaveTextContent('Shoes');
});

it('typing far down the list goes back to its start, and does nothing at the top', () => {
  const mark = (top) => ({ getBoundingClientRect: () => ({ top }), scrollIntoView: jest.fn() });
  const down = mark(-500); const up = mark(120);
  backToListStart(down); backToListStart(up); backToListStart(null);
  expect(down.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  expect(up.scrollIntoView).not.toHaveBeenCalled();
});
