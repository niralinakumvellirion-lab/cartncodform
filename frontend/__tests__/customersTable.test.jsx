/**
 * Phase 106 — Customers table: tidy, aligned columns.
 */
import fs from 'fs';
import path from 'path';

const src = fs.readFileSync(path.join(__dirname, '..', 'app/admin/screens/Customers.jsx'), 'utf8');
const route = fs.readFileSync(path.join(__dirname, '..', '..', 'backend/routes/profiles.js'), 'utf8');

describe('Customers table (phase 106)', () => {
  it('header and rows share the same columns, gap and side padding', () => {
    expect(src).toContain('className="lo-hd cu"');
    expect(src).toContain('className="lo-rw cu"');
    expect(src).toMatch(/\.cu\{display:grid;column-gap:\d+px;grid-template-columns:/); // both sit on the grid of .cu
  });
  it('the header has a name for every column of a row', () => {
    const head = src.slice(src.indexOf('className="lo-hd cu"'));
    for (const name of ['Reach', 'Last message', 'Orders', 'Spent']) expect(head).toContain(`>${name}</span>`);
  });
  it('the Spent heading lines up with the right-aligned amounts', () => {
    expect(src).toContain('<span className="is-r">Spent</span>');
    expect(src).toContain('<span className="lo-vl is-r">{spent}</span>'); // .lo-vl has figures of one width
    expect(src).toContain('.cu .is-r{text-align:right}');
  });
  it('a real name leads, with the email on the second line; the list API sends the name', () => {
    expect(src).toMatch(/const name = realName \|\| contact;/);
    expect(src).toMatch(/realName && contact \? contact : null/);
    expect(route).toMatch(/select\('identifiers name stage orders channels/);
  });
  it('WhatsApp is the same size chip as the other reach icons', () => {
    expect(src).toMatch(/<ReachChip on tone="t-done" icon="wa" label="Send WhatsApp"/);
  });
});
