/**
 * Email templates preview size.
 * Phase 73: "Fit" shows the whole email with no scrolling (width AND height), never above 100 %.
 * "Actual size" stays a choice: 100 %, scrolls, scrollbar hidden (phase 72).
 */
import fs from 'fs';
import path from 'path';
import { fitScale } from '../app/admin/screens/emailStudio/PreviewStage';

describe('fitScale', () => {
  it('never goes above 100 %', () => {
    expect(fitScale(800, 700, 2000, 900)).toBe(1);
  });
  it('fits the width', () => {
    expect(fitScale(630, 700, 2000, 900)).toBeCloseTo(0.9);
  });
  it('fits the height too, so the whole email is visible', () => {
    expect(fitScale(800, 700, 700, 1000)).toBeCloseTo(0.7);
    expect(fitScale(630, 700, 450, 1000)).toBeCloseTo(0.45);
  });
  it('ignores unknown sizes', () => {
    expect(fitScale(0, 700, 0, 900)).toBe(1);
    expect(fitScale(630, 700, 0, 0)).toBeCloseTo(0.9);
  });
});

describe('wiring', () => {
  const stage = fs.readFileSync(path.join(__dirname, '..', 'app/admin/screens/emailStudio/PreviewStage.jsx'), 'utf8');
  it('Fit uses the real box height and does not scroll', () => {
    expect(stage).toContain('usableHeight(c, boxRef.current)');
    expect(stage).toContain("overflowY: viewMode === 'actual' || scrolls ? 'auto' : 'hidden',"); // phase 76: scrolls only below MIN_FIT
    expect(stage).toContain("viewModeRef.current === 'actual'");
    expect(stage).not.toContain('scrollIntoView(');
  });
  it('Actual size keeps a hidden scrollbar and the fade', () => {
    expect(stage).toContain('className="es-mailbox"');
    expect(stage).toContain('scrollbar-width:none');
    expect(stage).toContain('.es-mailbox::-webkit-scrollbar{display:none');
    expect(stage).toContain('data-testid="more-fade"');
  });
});
