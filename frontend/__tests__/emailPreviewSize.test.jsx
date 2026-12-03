/**
 * Phase 71 — the Email templates preview fits the width (readable text) and scrolls, instead of shrinking to fit the height.
 */
import fs from 'fs';
import path from 'path';
import { fitScale } from '../app/admin/screens/emailStudio/PreviewStage';

describe('fitScale', () => {
  it('fills the width but never goes above 100 %', () => {
    expect(fitScale(800, 700)).toBe(1);
    expect(fitScale(630, 700)).toBeCloseTo(0.9);
  });
  it('ignores the email height and never drops below 50 %', () => {
    expect(fitScale(200, 700)).toBe(0.5);
  });
  it('is 1 when sizes are unknown', () => {
    expect(fitScale(0, 700)).toBe(1);
    expect(fitScale(600, 0)).toBe(1);
  });
});

describe('wiring', () => {
  const stage = fs.readFileSync(path.join(__dirname, '..', 'app/admin/screens/emailStudio/PreviewStage.jsx'), 'utf8');
  it('does not shrink the email to the screen height any more', () => {
    expect(stage).not.toMatch(/usableH/);
    expect(stage).toContain('fitScale(');
  });
  it('the mailbox scrolls and follows the highlighted part without scrollIntoView', () => {
    expect(stage).toMatch(/overflowY: 'auto'/);
    expect(stage).toContain('box.scrollTo(');
    expect(stage).not.toContain('scrollIntoView(');
  });
});

describe('phase 72 — no scrollbar', () => {
  const stage = fs.readFileSync(path.join(__dirname, '..', 'app/admin/screens/emailStudio/PreviewStage.jsx'), 'utf8');
  it('hides the scrollbar but keeps scrolling, with a fade while more is below', () => {
    expect(stage).toContain('className="es-mailbox"');
    expect(stage).toContain('scrollbar-width:none');
    expect(stage).toContain('.es-mailbox::-webkit-scrollbar{display:none');
    expect(stage).toContain('data-testid="more-fade"');
    expect(stage).toContain('onScroll={checkMore}');
  });
});
