/**
 * Phase 70 — outline the part of the email preview the seller just changed.
 * Works on the preview iframe's document only; the email HTML that is sent is never touched.
 */

export const HL_LABELS = {
  headline: 'Headline',
  offerText: 'Offer line',
  body: 'Message',
  ctaLabel: 'Button',
  ctaUrl: 'Button link',
  eyebrow: 'Small top line',
  note: 'Small print',
  imageUrl: 'Offer photo',
  showLogo: 'Logo',
  color: 'Main colour',
  radius: 'Corners',
  pageBg: 'Page background',
  cardBg: 'Email background',
  hFont: 'Heading font',
  bFont: 'Text font',
  layout: 'Layout',
  subject: 'Subject (inbox)',
};

const CLASS = 'ccf-hl';
const STYLE_ID = 'ccf-hl-style';
const CSS = `.${CLASS}{outline:3px solid #005BD3 !important;outline-offset:4px;border-radius:6px;`
  + 'box-shadow:0 0 0 8px rgba(0,91,211,.14) !important;transition:outline-color .2s,box-shadow .2s}';

const norm = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();

/** The smallest elements whose whole text equals `text` (so we outline the line, not the page). */
function byExactText(doc, text) {
  const want = norm(text);
  if (!want) return [];
  const hits = [];
  doc.body.querySelectorAll('h1,h2,p,div,span,a,td').forEach((el) => {
    if (norm(el.textContent) !== want) return;
    // keep the innermost match only
    if (![...el.children].some((c) => norm(c.textContent) === want)) hits.push(el);
  });
  return hits.slice(0, 2);
}

function byStart(doc, sel, text) {
  const want = norm(text).slice(0, 30);
  if (!want) return [];
  return [...doc.body.querySelectorAll(sel)].filter((el) => norm(el.textContent).startsWith(want)).slice(0, 1);
}

function photo(doc) {
  const img = [...doc.body.querySelectorAll('img')].find((i) => i.getAttribute('alt') === '');
  if (img) return [img];
  const ph = byExactText(doc, 'Your offer photo appears here')[0];
  if (!ph) return [];
  // outline the whole placeholder box, not just its caption
  return [ph.closest('table') || ph.parentElement || ph];
}

function mainCard(doc) {
  const tables = [...doc.body.querySelectorAll('table')];
  // the email card is the widest table with real content
  return tables.filter((t) => t.querySelector('h1')).slice(-1)[0] || tables[0] || null;
}

/** Elements to outline for a changed field. */
export function findTargets(doc, key, draft) {
  if (!doc || !doc.body || !key) return [];
  const d = draft || {};
  const first = (sel) => { const el = doc.body.querySelector(sel); return el ? [el] : []; };
  switch (key) {
    case 'headline': case 'hFont': return first('h1');
    case 'offerText': return byExactText(doc, d.offerText);
    case 'body': case 'bFont': return byStart(doc, 'p', d.body);
    case 'ctaLabel': case 'ctaUrl': return first('table.btn');
    case 'eyebrow': return byExactText(doc, d.eyebrow);
    case 'note': return byExactText(doc, d.note);
    case 'imageUrl': return photo(doc);
    case 'showLogo': {
      const logo = [...doc.body.querySelectorAll('img')].find((i) => i.getAttribute('alt') && i.getAttribute('alt') !== '');
      if (logo) return [logo];
      const cell = doc.body.querySelector('td');
      return cell ? [cell] : [];
    }
    case 'color': case 'radius': {
      const out = first('table.btn');
      const offer = byExactText(doc, d.offerText)[0];
      if (offer) out.push(offer);
      return out;
    }
    case 'cardBg': case 'layout': { const c = mainCard(doc); return c ? [c] : []; }
    case 'pageBg': return [doc.body];
    default: return [];
  }
}

/** Mark the targets for `key` (clears earlier marks). key = null just clears. -> number of elements marked. */
export function applyHighlight(doc, key, draft) {
  if (!doc || !doc.body) return 0;
  if (!doc.getElementById(STYLE_ID)) {
    const st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    (doc.head || doc.body).appendChild(st);
  }
  doc.querySelectorAll(`.${CLASS}`).forEach((el) => el.classList.remove(CLASS));
  if (!key) return 0;
  const targets = findTargets(doc, key, draft);
  // No scrollIntoView: inside an iframe it would also scroll the admin page. The preview is fitted to the screen.
  targets.forEach((el) => el.classList.add(CLASS));
  return targets.length;
}

/** Chip text when the part is not in the email yet. */
export const HL_MISSING = {
  ctaLabel: 'shows once a https link is added',
  ctaUrl: 'shows once a https link is added',
  offerText: 'add an offer line to show it',
  eyebrow: 'not used in this layout',
  note: 'add small print to show it',
};

/** Which part to show when a section opens. */
export const SECTION_HL = { photo: 'imageUrl', layout: 'layout', colours: 'color', fonts: 'hFont', words: 'headline' };
