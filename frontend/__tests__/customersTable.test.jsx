/**
 * Phase 106 — Customers table: tidy, aligned columns.
 */
import fs from 'fs';
import path from 'path';

const src = fs.readFileSync(path.join(__dirname, '..', 'app/admin/screens/Customers.jsx'), 'utf8');
const route = fs.readFileSync(path.join(__dirname, '..', '..', 'backend/routes/profiles.js'), 'utf8');

describe('Customers table (phase 106)', () => {
  it('header and rows share the same columns, gap and side padding', () => {
    expect((src.match(/gridTemplateColumns: GRID_COLS,\s*columnGap: GRID_GAP,/g) || []).length).toBe(2);
    expect((src.match(/padding: ROW_PAD,/g) || []).length).toBe(2);
  });
  it('the Spent heading lines up with the right-aligned amounts', () => {
    expect(src).toMatch(/textAlign: h === 'Spent' \? 'right' : 'left'/);
    expect(src).toMatch(/textAlign: 'right', fontVariantNumeric: 'tabular-nums'/);
  });
  it('a real name leads, with the email on the second line; the list API sends the name', () => {
    expect(src).toMatch(/const name = realName \|\| contact;/);
    expect(src).toMatch(/realName && contact \? contact : null/);
    expect(route).toMatch(/select\('identifiers name stage orders channels/);
  });
  it('WhatsApp is the same size chip as the other reach icons', () => {
    expect(src).toMatch(/<ReachChip on tone="green" label="Send WhatsApp"/);
  });
});
