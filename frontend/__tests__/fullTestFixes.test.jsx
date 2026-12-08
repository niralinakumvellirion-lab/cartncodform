/**
 * Phase 76 — fixes from the full app test.
 */
import fs from 'fs';
import path from 'path';
import { compactPhotoBox, MIN_FIT } from '../app/admin/screens/emailStudio/PreviewStage';
import _eng from '../app/admin/lib/emailEngine';

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('email preview on short screens', () => {
  it('makes the empty photo box a short banner in the preview only', () => {
    const draft = { type: 'special_offer', subject: 's', headline: 'h', body: 'b', offerText: '20% OFF', ctaLabel: 'Go', ctaUrl: 'https://x.example', imageUrl: null };
    const out = _eng.renderEmail(_eng.designFromTemplate(draft, { shopName: 'S' }, { placeholder: true }));
    document.body.innerHTML = out.body;
    expect(compactPhotoBox(document)).toBe(true);
    const label = [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && /Your offer photo appears here/.test(d.textContent));
    expect(label.parentElement.style.height).toBe('150px');
    expect(read('app/admin/lib/emailEngine.js')).not.toContain('compactPhotoBox');
  });
  it('never shrinks below 60 %; then it scrolls quietly', () => {
    expect(MIN_FIT).toBe(0.6);
    const stage = read('app/admin/screens/emailStudio/PreviewStage.jsx');
    expect(stage).toMatch(/overflowY: viewMode === 'actual' \|\| scrolls \? 'auto' : 'hidden'/);
  });
  it('does nothing without a document', () => {
    expect(compactPhotoBox(null)).toBe(false);
  });
});

describe('labels and look', () => {
  it('Insights never shows a raw product id', () => {
    const src = read('app/admin/screens/Insights.jsx');
    expect(src).toContain("p.productTitle || 'Unnamed product'");
    expect(src).not.toContain('p.productTitle || p.productId');
  });
  it('Reviews says "No reviews yet" instead of "All checked" when there are none', () => {
    expect(read('app/admin/screens/Reviews.jsx')).toContain("any ? 'All checked' : 'No reviews yet'");
  });
  it('Settings push preview uses a grey photo icon, not a black square', () => {
    expect(read('app/admin/screens/Settings.jsx')).toContain('data-testid="push-preview-thumb"');
  });
  it('Back in stock / Price drop and Queue load with a skeleton, not plain text', () => {
    expect(read('app/admin/screens/BackInStock.jsx')).not.toContain('<p style={ui.muted}>Loading…</p>');
    expect(read('app/admin/queue/QueueScreen.jsx')).not.toMatch(/>\s*Loading\.\.\.\s*</);
  });
  it('Dashboard keeps date buttons and Refresh on one row', () => {
    expect(read('app/admin/dashboard/DashboardScreen.jsx')).toContain('data-testid="dash-controls"');
  });
  it('Plans page uses the admin font and no purple', () => {
    const src = read('app/admin/screens/Plans.jsx');
    expect(src).not.toMatch(/#4F46E5/i);
    expect(src).toMatch(/const FONT = 'Inter/);
  });
});
