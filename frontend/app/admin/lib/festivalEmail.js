import { textFor, KINDS } from '../components/FestivalMessagePicker';
import _eng from './emailEngine';
import { draftFromTemplate, EMPTY_DRAFT, MAX_LEN } from '../screens/emailStudio/lib';

const { PRESETS, DEFAULT_LAYOUT_BY_TYPE } = _eng || {};

/** Phase 163: a festival email made from one of the seller's templates: its look, the picked kind's words. */
const shortName = (f) => String(f.name).replace(/\s*\(.*\)$/, '');
const cut = (s, field) => String(s || '').slice(0, MAX_LEN[field]).trim();
export const emailName = (f, kind) => cut(`${shortName(f)}: ${(KINDS.find((k) => k.key === kind) || KINDS[0]).label}`, 'name');

/** The seller's own email for this festival. The app's "Starter: ..." email is a template, not theirs. */
export function isFestivalEmail(t, f) {
  const name = String((t && t.name) || '').trim().toLowerCase();
  const fest = shortName(f).toLowerCase();
  return name === fest || (name.startsWith(fest) && !/[\p{L}\p{N}]/u.test(name[fest.length]));
}

/** Every field a kind fills. Only "Special offer" has an offer line or a code. */
export function wordsFor(f, kind, { offer = '', code = '' } = {}) {
  const { title, body } = textFor(f, kind, { offer, code });
  const isOffer = kind === 'offer';
  return {
    subject: cut(title, 'subject'),
    headline: cut(title, 'headline'),
    eyebrow: kind === 'own' ? '' : cut(shortName(f), 'eyebrow'),
    body,
    offerText: isOffer ? cut(offer, 'offerText') : '',
    note: isOffer && code.trim() ? cut(`Use code ${code.trim()} at checkout`, 'note') : '',
    ctaLabel: isOffer || kind === 'gifts' || kind === 'collection' ? 'Shop now' : 'Visit our store',
  };
}

/** A new, unsaved email. The template it starts from is never changed. */
export function festivalDraft(t, f, kind, offer, shop = '') {
  const base = t ? draftFromTemplate(t) : EMPTY_DRAFT;
  const photo = f.imageUrl ? { imageUrl: f.imageUrl, imgW: null, imgH: null } : {};
  return {
    ...base,
    ...photo,
    ...wordsFor(f, kind, offer),
    type: 'festival',
    layout: base.layout || (DEFAULT_LAYOUT_BY_TYPE || {})[base.type] || null,
    name: emailName(f, kind),
    ctaUrl: base.ctaUrl || (shop ? `https://${shop}` : ''),
  };
}

/** Ready designs, for a store with no saved template yet. */
export const READY_DESIGNS = Object.keys(PRESETS || {}).map((k) => {
  const { name, layout, color, hFont, bFont, radius } = PRESETS[k];
  return { _id: `design-${k}`, name, type: 'festival', layout, color, hFont, bFont, radius };
});

/** This festival's own emails first, then festival templates, then the rest. */
export function sortForFestival(templates, f) {
  const rank = (t) => (isFestivalEmail(t, f) ? 0 : t.type === 'festival' ? 1 : 2);
  return [...templates].sort((a, b) => rank(a) - rank(b));
}
