/**
 * Phase 70 — Email templates: outline the changed part of the preview.
 */
import fs from 'fs';
import path from 'path';
import _eng from '../app/admin/lib/emailEngine';
import { findTargets, applyHighlight, HL_LABELS, SECTION_HL } from '../app/admin/screens/emailStudio/previewHighlight';

const DRAFT = {
  type: 'special_offer', name: 'Diwali', subject: 'Diwali sale', headline: 'Our Diwali sale is here',
  body: 'Hello! We have something special for you this week.', offerText: '20% OFF', ctaLabel: 'Shop now',
  ctaUrl: 'https://demo.example/sale', eyebrow: 'Festive edit', note: 'Ends Sunday', imageUrl: null, layout: null, color: null,
};
const STORE = { shopName: 'Demo Store', primaryColor: '#7C3AED' };

function renderDoc(draft = DRAFT) {
  const design = _eng.designFromTemplate(draft, STORE, { placeholder: !draft.imageUrl });
  const out = _eng.renderEmail(design);
  document.head.innerHTML = '';
  document.body.innerHTML = out.body;
  return document;
}

describe('findTargets on a real rendered email', () => {
  it('finds the headline, offer, message, button, note and photo placeholder', () => {
    const doc = renderDoc();
    expect(findTargets(doc, 'headline', DRAFT)[0].tagName).toBe('H1');
    expect(findTargets(doc, 'offerText', DRAFT)[0].textContent.trim()).toBe('20% OFF');
    expect(findTargets(doc, 'body', DRAFT)[0].textContent).toContain('something special');
    expect(findTargets(doc, 'ctaLabel', DRAFT)[0].className).toContain('btn');
    expect(findTargets(doc, 'imageUrl', DRAFT)).toHaveLength(1);
    expect(findTargets(doc, 'pageBg', DRAFT)[0]).toBe(doc.body);
  });

  it('colour marks the button and the offer; unknown or empty keys mark nothing', () => {
    const doc = renderDoc();
    expect(findTargets(doc, 'color', DRAFT).length).toBe(2);
    expect(findTargets(doc, 'name', DRAFT)).toEqual([]);
    expect(findTargets(doc, null, DRAFT)).toEqual([]);
    expect(findTargets(doc, 'offerText', { ...DRAFT, offerText: '' })).toEqual([]);
  });
});

describe('applyHighlight', () => {
  it('adds one style, marks the targets and clears earlier marks', () => {
    const doc = renderDoc();
    expect(applyHighlight(doc, 'headline', DRAFT)).toBe(1);
    expect(doc.querySelectorAll('#ccf-hl-style')).toHaveLength(1);
    expect(doc.querySelector('h1').classList.contains('ccf-hl')).toBe(true);
    applyHighlight(doc, 'ctaLabel', DRAFT);
    expect(doc.querySelector('h1').classList.contains('ccf-hl')).toBe(false);
    expect(doc.querySelectorAll('.ccf-hl')).toHaveLength(1);
    expect(applyHighlight(doc, null, DRAFT)).toBe(0);
    expect(doc.querySelectorAll('.ccf-hl')).toHaveLength(0);
    expect(doc.querySelectorAll('#ccf-hl-style')).toHaveLength(1);
  });

  it('no button without an https link: nothing to mark', () => {
    const doc = renderDoc({ ...DRAFT, ctaUrl: '' });
    expect(applyHighlight(doc, 'ctaLabel', { ...DRAFT, ctaUrl: '' })).toBe(0);
  });

  it('does nothing without a document', () => {
    expect(applyHighlight(null, 'headline', DRAFT)).toBe(0);
  });
});

describe('wiring', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  it('every editor field and section has a label / target', () => {
    for (const k of ['headline', 'offerText', 'body', 'ctaLabel', 'eyebrow', 'note', 'imageUrl', 'color', 'hFont', 'subject']) {
      expect(HL_LABELS[k]).toBeTruthy();
    }
    expect(SECTION_HL).toMatchObject({ photo: 'imageUrl', colours: 'color', fonts: 'hFont', words: 'headline' });
  });
  it('the editor marks changes and the preview shows them; sent emails are untouched', () => {
    const editor = read('app/admin/screens/EmailTemplates.jsx');
    expect(editor).toMatch(/setDraft\(d => \(\{ \.\.\.d, \[field\]: value \}\)\);\s*markChanged\(field\);/);
    expect(editor).toContain("markChanged('imageUrl')");
    expect(editor).toContain('highlight={highlight}');
    const stage = read('app/admin/screens/emailStudio/PreviewStage.jsx');
    expect(stage).toContain('applyHighlight(');
    expect(stage).toContain('data-testid="inbox-line"');
    expect(read('app/admin/lib/emailEngine.js')).not.toContain('ccf-hl');
  });
});
