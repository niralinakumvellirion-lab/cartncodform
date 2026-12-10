'use client';

import { useState, useCallback, useRef } from 'react';
import { apiSend } from '../../../lib/api';
import { TierPreview } from './QuantityTiersPreview';
import ThemeBlockSetup from '../components/ThemeBlockSetup';
import { activateEmbedUrl } from '../../../lib/themeEditor';

// ── Defaults matching board 2 of the "Birthday and Tier Offers" canvas ──────
const DEFAULT_TIERS = [
  { minQty: 2, percent: 10, badge: '' },
  { minQty: 3, percent: 15, badge: 'Most popular' },
  { minQty: 4, percent: 25, badge: 'Best value' },
];
const DEFAULT_HEADING = 'Buy more, save more';
const DEFAULT_ACCENT = '#4F46E5';
const ACCENT_RE = /^#[0-9A-Fa-f]{6}$/;
const EXAMPLE_PRICE = 999;
const LAYOUTS = [
  { value: 'rows', label: 'Rows' },
  { value: 'cards', label: 'Cards' },
  { value: 'list', label: 'List' },
];

// One-click looks. They change only the style fields, never the tier numbers or badges.
export const STYLE_PRESETS = [
  { id: 'classic', name: 'Classic rows', values: { layout: 'rows', accentColor: '#111827', topLabel: 'Limited time offer', showSingle: true, showCompareAt: true, showTotal: true } },
  { id: 'bold', name: 'Bold rows', values: { layout: 'rows', accentColor: '#DC2626', topLabel: 'Bundle and save', showSingle: true, showCompareAt: true, showTotal: true } },
  { id: 'cards', name: 'Soft cards', values: { layout: 'cards', accentColor: '#4F46E5' } },
  { id: 'list', name: 'Simple list', values: { layout: 'list', accentColor: '#0F766E' } },
];

function initTiers(raw) {
  if (Array.isArray(raw) && raw.length) return raw.map((t) => ({ subtitle: '', amount: 0, freeQty: 0, ...t }));
  return DEFAULT_TIERS.map((t) => ({ subtitle: '', amount: 0, freeQty: 0, ...t }));
}

/**
 * Gift perk from a Shopify resource-picker result (product with its variants):
 * { variantId (gid), title, image }. The first selected variant is the gift; its title is added
 * when the product has real variants ("Wax – Large"). null when nothing was picked.
 */
export function giftFromPick(picked) {
  const product = Array.isArray(picked) ? picked[0] : null;
  if (!product) return null;
  const variant = Array.isArray(product.variants) && product.variants[0];
  const variantId = (variant && variant.id) || '';
  if (!/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(variantId)) return null;
  // Add the variant name only when it says something new ("Tee – Large"); skip Shopify's
  // "Default Title" and variants named like the product itself.
  const pTitle = String(product.title || '').trim();
  const vName = String(variant.title || '').trim();
  const vTitle = vName && vName !== 'Default Title' && vName.toLowerCase() !== pTitle.toLowerCase() ? ` – ${vName}` : '';
  const title = `${pTitle || 'Free gift'}${vTitle}`.slice(0, 60);
  const img = (variant.image && (variant.image.originalSrc || variant.image.url))
    || (Array.isArray(product.images) && product.images[0] && (product.images[0].originalSrc || product.images[0].url))
    || '';
  return { variantId, title, image: /^https:\/\//.test(img) ? img : '' };
}

// Shopify "Combinations" for the tier discount (default: combine with nothing).
export const COMBINE_OPTIONS = [
  { key: 'productDiscounts', label: 'Other product discounts', example: '(e.g. a sale on one product)' },
  { key: 'orderDiscounts', label: 'Order discounts', example: '(e.g. 10% off the whole order, popup codes)' },
  { key: 'shippingDiscounts', label: 'Shipping discounts', example: '(e.g. free shipping over ₹999)' },
];

// How each tier discounts the bundle. 'amount' = a flat amount off the whole bundle.
// 'free' = Buy X get Y free (Phase 86): minQty = X + Y units in all, freeQty = Y.
export const DISCOUNT_TYPES = [
  { value: 'percent', label: '% off each item' },
  { value: 'amount', label: 'Flat amount off the bundle' },
  { value: 'free', label: 'Buy X, get Y free' },
  { value: 'bundle', label: 'Buy N for a set price' },
];

// Phase 87: where the free items of "Buy X, get Y free" come from. 'same' keeps the Phase 86 kind
// (discountType 'free'); the others are discountType 'bxgy' (the shopper picks the free item in the cart).
export const FREE_ITEM_CHOICES = [
  { value: 'same', label: 'More of the same product', hint: 'Example: Buy 2, get 1 free = the shopper adds 3 and pays for 2. The cheapest items are free.' },
  { value: 'any', label: 'Any product in my store', hint: 'After buying, the shopper picks the free item from all your products in the cart.' },
  { value: 'products', label: 'Products I choose', hint: 'After buying, the shopper picks the free item from these products in the cart. Pick 1 and it is added for them.' },
];

/** The discount-type radio a type belongs to ('bxgy' shows as "Buy X, get Y free"). */
export function typeGroup(t) {
  return t === 'bxgy' ? 'free' : t;
}

/** "Buy" count of a free-units tier (units the shopper pays for). */
export function buyQty(tier) {
  return Math.max(0, Number(tier.minQty) - (Number(tier.freeQty) || 0));
}

export const MAX_OFFER_PRODUCTS = 50;

// Phase 99: the cart's "You saved ₹N" banner.
export const DEFAULT_SAVINGS_BANNER = { enabled: true, text: 'You saved {amount}', style: 'solid', bgColor: '#16A34A', textColor: '#FFFFFF', popper: true };
export const BANNER_STYLES = [
  { value: 'solid', label: 'Solid' },
  { value: 'gradient', label: 'Gradient' },
  { value: 'pill', label: 'Pill' },
];

// Phase 93b/93c: preview on the left (stays on screen while the settings scroll), settings on the right.
// Decided by the space this screen really has (container query), not the window: the admin page can be
// narrower than the window. Without room for both, the preview comes first, above the settings.
const SPLIT_CSS =
  '.qt-cq{container-type:inline-size}' +
  '.qt-split{display:flex;flex-direction:column;gap:16px}' +
  '.qt-form{display:flex;flex-direction:column;gap:16px;min-width:0}' +
  '.qt-preview{order:-1;min-width:0}' +
  // Two columns only with room for the tiers table beside a 360px preview (settings ≥ 624px).
  '@container (min-width: 1000px){' +
  '.qt-split{display:grid;grid-template-columns:360px minmax(0,1fr);align-items:start}' +
  '.qt-solo{grid-template-columns:minmax(0,1fr)}' +
  // Phase 93d: the preview never scrolls on its own; only the settings scroll past it.
  '.qt-preview{position:sticky;top:16px;border-radius:8px}}';

/**
 * Phase 93d: "Buy 2 get 1 free" written for the seller in the subtitle of free-item tiers.
 * Only an empty subtitle or one we wrote (or the old "Pay for 2, get 1 Free" style) is replaced,
 * so a seller's own words stay.
 */
const AUTO_SUB = /^\s*(buy \d+ get \d+( free)?|pay for \d+,? get \d+( free)?)\s*$/i;
export function autoSubtitle(tier, kind) {
  const f = Number(tier.freeQty) || 0;
  if (kind === 'free') return `Buy ${Math.max(0, (Number(tier.minQty) || 0) - f)} get ${f} free`;
  if (kind === 'bxgy') return `Buy ${Number(tier.minQty) || 0} get ${f} free`;
  return '';
}
export function withAutoSubtitles(rows, kind) {
  if (kind !== 'free' && kind !== 'bxgy') return rows;
  return rows.map((t) => {
    const cur = String(t.subtitle || '');
    if (cur && !AUTO_SUB.test(cur)) return t;
    const sub = autoSubtitle(t, kind);
    return sub === cur ? t : { ...t, subtitle: sub };
  });
}

/** Picked products from Shopify's resource picker → [{ id (numeric), title, image }]. */
export function productsFromPick(picked) {
  const out = [];
  for (const p of Array.isArray(picked) ? picked : []) {
    const m = /(\d+)$/.exec(String((p && p.id) || ''));
    if (!m || out.some((x) => x.id === m[1])) continue;
    const img = (p.images && p.images[0] && (p.images[0].originalSrc || p.images[0].url)) || '';
    const item = { id: m[1], title: String(p.title || '').slice(0, 80), image: /^https:\/\//.test(img) ? img : '' };
    if (p.handle) item.handle = String(p.handle);
    out.push(item);
  }
  return out.slice(0, MAX_OFFER_PRODUCTS);
}

/**
 * QuantityTiers — editor for one "Buy more, save more" upsell offer (Phase 85: one of many offers).
 * Props: offer (flat offer from GET /api/offers, or null for a new one), shopDomain,
 *        onSaved(savedOffer), onBack()
 */
// Phase 89b: cart progress bar templates the seller can pick (drawn by ccf-bxgy-cart.js).
const PROGRESS_STYLES = [
  { value: 'circles', label: 'Circles', hint: 'Buy 1, Buy 2, Buy 3 circles with what each one gives.' },
  { value: 'boxed', label: 'Card with message', hint: 'A card with your heading, "Add 2 more to unlock…" and numbered steps.' },
  { value: 'bar', label: 'Simple bar', hint: 'One line of text and a thin bar.' },
];

export default function QuantityTiers({ offer, shopDomain, onSaved, onBack, themeColor = '' }) {
  const qt = offer || {};
  const offerId = qt.id || '';

  const [name, setName] = useState(qt.name || DEFAULT_HEADING);
  const [targetMode, setTargetMode] = useState(qt.target && qt.target.mode === 'products' ? 'products' : 'all');
  const [products, setProducts] = useState(() => (qt.target && Array.isArray(qt.target.products) ? qt.target.products : []));
  const [productError, setProductError] = useState('');
  // A new offer (from a template) starts On so its settings show (they are hidden while off, phase 81).
  const [enabled, setEnabled] = useState(offerId ? !!qt.enabled : true);
  const [heading, setHeading] = useState(qt.heading || DEFAULT_HEADING);
  const [accentColor, setAccentColor] = useState(
    ACCENT_RE.test(qt.accentColor || '') ? qt.accentColor : DEFAULT_ACCENT
  );
  const [layout, setLayout] = useState(LAYOUTS.some((l) => l.value === qt.layout) ? qt.layout : 'cards');
  const [topLabel, setTopLabel] = useState(qt.topLabel || '');
  const [footerNote, setFooterNote] = useState(qt.footerNote || '');
  const [showCompareAt, setShowCompareAt] = useState(qt.showCompareAt !== false);
  const [showTotal, setShowTotal] = useState(qt.showTotal !== false);
  const [showSingle, setShowSingle] = useState(qt.showSingle === true);
  const [variantPicker, setVariantPicker] = useState(qt.variantPicker === true);
  const [combinesWith, setCombinesWith] = useState(() => ({
    productDiscounts: !!(qt.combinesWith && qt.combinesWith.productDiscounts),
    orderDiscounts: !!(qt.combinesWith && qt.combinesWith.orderDiscounts),
    shippingDiscounts: !!(qt.combinesWith && qt.combinesWith.shippingDiscounts),
  }));
  const [tiers, setTiers] = useState(() => initTiers(qt.tiers));
  const [discountType, setDiscountType] = useState(
    DISCOUNT_TYPES.some((d) => d.value === qt.discountType) || qt.discountType === 'bxgy' ? qt.discountType : 'percent'
  );
  const kindRef = useRef(discountType);
  kindRef.current = discountType;
  const [freeMode, setFreeMode] = useState(
    qt.freeItems && qt.freeItems.mode === 'products' ? 'products' : 'any'
  );
  const [freeProducts, setFreeProducts] = useState(
    () => (qt.freeItems && Array.isArray(qt.freeItems.products) ? qt.freeItems.products : [])
  );
  const [progressColor, setProgressColor] = useState(ACCENT_RE.test(qt.progressColor || '') ? qt.progressColor : '#16A34A');
  // Phase 89: colours follow the shop's theme unless the seller picks their own.
  const [colorMode, setColorMode] = useState(qt.colorMode === 'custom' ? 'custom' : 'theme');
  // Phase 89: the box has its own Add to cart; the theme's Add to cart, quantity and Buy it now hide.
  const [ownButton, setOwnButton] = useState(qt.ownButton !== false);
  // Phase 89b: cart progress bar template.
  // Phase 99: "You saved ₹N" banner under the cart progress bar (green, white text, party popper).
  const [savingsBanner, setSavingsBanner] = useState(() => ({ ...DEFAULT_SAVINGS_BANNER, ...(qt.savingsBanner || {}) }));
  const setBanner = (patch) => setSavingsBanner((b) => ({ ...b, ...patch }));
  const [progressStyle, setProgressStyle] = useState(PROGRESS_STYLES.some((p) => p.value === qt.progressStyle) ? qt.progressStyle : 'circles');
  // Phase 87: after an offer is turned on, the theme editor opens with the app embed already on.
  const [embedPrompt, setEmbedPrompt] = useState(false);

  // Switching to flat amounts: give empty tiers a starting amount (100, 200, ...) so the
  // preview shows something sensible; the merchant then types their own.
  function changeDiscountType(next) {
    const prev = discountType;
    setDiscountType(next);
    if (next === 'bxgy') {
      // Buy 2 get 1, Buy 3 get 2, ... (from 'free' rows: the "buy" part stays, minQty becomes the buy count).
      setTiers((rows) => rows.map((t, i) => {
        if (prev === 'free' && Number(t.freeQty) >= 1) return { ...t, minQty: buyQty(t), freeQty: Number(t.freeQty) };
        if (prev === 'bxgy') return t;
        return { ...t, minQty: i + 2, freeQty: i + 1 };
      }));
    } else if (next === 'free' && prev === 'bxgy') {
      setTiers((rows) => rows.map((t) => ({ ...t, minQty: Number(t.minQty) + (Number(t.freeQty) || 0) })));
    } else if (next === 'bundle') {
      // Phase 96: 2 for 999, 3 for 1399, ... until the seller types their own prices.
      setTiers((rows) => rows.map((t, i) => (Number(t.price) > 0 && Number(t.minQty) >= 2
        ? t
        : { ...t, minQty: Math.max(2, Number(t.minQty) || 0, i + 2), price: 999 + i * 400 })));
    } else if (next === 'amount') {
      setTiers((prev) => prev.map((t, i) => (Number(t.amount) > 0 ? t : { ...t, amount: (i + 1) * 100 })));
    } else if (next === 'free') {
      // Buy 1 get 1, Buy 2 get 2, ... unless the rows already make sense as free units.
      setTiers((prev) => prev.map((t, i) => {
        const f = Number(t.freeQty);
        if (Number.isInteger(f) && f >= 1 && f < Number(t.minQty)) return t;
        return { ...t, minQty: (i + 1) * 2, freeQty: i + 1 };
      }));
    } else {
      setTiers((prev) => prev.map((t, i) => (Number(t.percent) > 0 ? t : { ...t, percent: (i + 1) * 5 })));
    }
    if (next === 'free' || next === 'bxgy') setTiers((rows) => withAutoSubtitles(rows, next));
    setErrors((e) => ({ ...e, tiers: undefined }));
  }

  function applyPreset(preset) {
    const v = preset.values;
    if (v.layout) setLayout(v.layout);
    if (v.accentColor) { setAccentColor(v.accentColor); setColorMode('custom'); }
    if (typeof v.topLabel === 'string') setTopLabel(v.topLabel);
    if (typeof v.showSingle === 'boolean') setShowSingle(v.showSingle);
    if (typeof v.showCompareAt === 'boolean') setShowCompareAt(v.showCompareAt);
    if (typeof v.showTotal === 'boolean') setShowTotal(v.showTotal);
    setErrors((er) => ({ ...er, accentColor: undefined }));
  }
  const [saving, setSaving] = useState(false);
  const [syncStatus, setSyncStatus] = useState(null); // null | 'synced' | 'failed'
  const [syncError, setSyncError] = useState('');
  const [errors, setErrors] = useState({});
  const [giftError, setGiftError] = useState('');

  // ── Tier helpers ────────────────────────────────────────────────────────────

  const updateTier = useCallback((i, field, value) => {
    setTiers((prev) => {
      const next = prev.map((t) => ({ ...t }));
      next[i] = { ...next[i], [field]: value };
      return field === 'minQty' || field === 'freeQty' ? withAutoSubtitles(next, kindRef.current) : next;
    });
    setErrors((e) => ({ ...e, tiers: undefined }));
  }, []);

  const addTier = useCallback(() => {
    setTiers((prev) => {
      if (prev.length >= 4) return prev;
      const lastQty = prev.length ? prev[prev.length - 1].minQty : 1;
      const lastPct = prev.length ? Number(prev[prev.length - 1].percent) || 0 : 0;
      const lastAmt = prev.length ? Number(prev[prev.length - 1].amount) || 0 : 0;
      const lastFree = prev.length ? Number(prev[prev.length - 1].freeQty) || 0 : 0;
      const lastPrice = prev.length ? Number(prev[prev.length - 1].price) || 0 : 0;
      return withAutoSubtitles([...prev, {
        minQty: lastQty + (lastFree ? 2 : 1), percent: lastPct + 5, amount: lastAmt + 100, freeQty: lastFree + 1,
        price: lastPrice ? lastPrice + 400 : 999,
        badge: '', subtitle: '',
      }], kindRef.current);
    });
  }, []);

  // Shopify's own product picker (App Bridge). The first variant of the chosen product is the gift.
  async function chooseGift(i) {
    setGiftError('');
    try {
      const picker = typeof window !== 'undefined' && window.shopify && window.shopify.resourcePicker;
      if (!picker) { setGiftError('The product picker opens inside Shopify admin only.'); return; }
      const picked = await window.shopify.resourcePicker({ type: 'product', action: 'select', multiple: false, filter: { variants: true } });
      const gift = giftFromPick(picked);
      if (gift) updateTier(i, 'gift', gift);
    } catch (e) {
      setGiftError('Could not open the product picker. Please try again.');
    }
  }

  // Products this offer is for (Shopify's picker, multiple). Keeps the products already picked selected.
  async function chooseProducts() {
    setProductError('');
    try {
      const picker = typeof window !== 'undefined' && window.shopify && window.shopify.resourcePicker;
      if (!picker) { setProductError('The product picker opens inside Shopify admin only.'); return; }
      const picked = await window.shopify.resourcePicker({
        type: 'product',
        action: 'select',
        multiple: MAX_OFFER_PRODUCTS,
        selectionIds: products.map((p) => ({ id: `gid://shopify/Product/${p.id}` })),
      });
      if (picked) setProducts(productsFromPick(picked));
      setErrors((e) => ({ ...e, products: undefined }));
    } catch (e) {
      setProductError('Could not open the product picker. Please try again.');
    }
  }

  // Phase 87: products the shopper may pick for free (Shopify's picker, multiple).
  async function chooseFreeProducts() {
    setProductError('');
    try {
      const picker = typeof window !== 'undefined' && window.shopify && window.shopify.resourcePicker;
      if (!picker) { setProductError('The product picker opens inside Shopify admin only.'); return; }
      const picked = await window.shopify.resourcePicker({
        type: 'product',
        action: 'select',
        multiple: MAX_OFFER_PRODUCTS,
        selectionIds: freeProducts.map((p) => ({ id: `gid://shopify/Product/${p.id}` })),
      });
      if (picked) setFreeProducts(productsFromPick(picked));
      setErrors((e) => ({ ...e, freeProducts: undefined }));
    } catch (e) {
      setProductError('Could not open the product picker. Please try again.');
    }
  }

  function chooseFreeItem(choice) {
    if (choice === 'same') { changeDiscountType('free'); return; }
    if (discountType !== 'bxgy') changeDiscountType('bxgy');
    setFreeMode(choice);
  }

  const removeTier = useCallback((i) => {
    setTiers((prev) => prev.filter((_, idx) => idx !== i));
    setErrors((e) => ({ ...e, tiers: undefined }));
  }, []);

  // ── Client-side validation (mirrors backend rules) ─────────────────────────

  function validate() {
    const errs = {};
    if (!name.trim()) errs.name = 'Give the offer a name';
    if (name.trim().length > 60) errs.name = 'Max 60 characters';
    if (targetMode === 'products' && products.length === 0) errs.products = 'Pick at least one product';
    if (discountType === 'bxgy' && freeMode === 'products' && freeProducts.length === 0) errs.freeProducts = 'Pick at least one free product';
    if (!heading.trim()) errs.heading = 'Heading is required';
    if (heading.trim().length > 60) errs.heading = 'Max 60 characters';
    if (['bxgy', 'free', 'bundle'].includes(discountType) && savingsBanner.enabled && !String(savingsBanner.text || '').trim()) {
      errs.banner = 'Write the banner text, e.g. You saved {amount}';
    }
    if (!ACCENT_RE.test(accentColor)) errs.accentColor = 'Must be a valid #RRGGBB hex colour';
    if (tiers.length < 1 || tiers.length > 4) {
      errs.tiers = '1 to 4 tiers required';
    } else {
      for (let i = 0; i < tiers.length; i++) {
        const qty = Number(tiers[i].minQty);
        const pct = Number(tiers[i].percent);
        const amt = Number(tiers[i].amount);
        const minLow = discountType === 'bxgy' ? 1 : 2;
        if (!Number.isInteger(qty) || qty < minLow || qty > 99)
          errs.tiers = `Row ${i + 1}: minimum quantity must be an integer between ${minLow} and 99`;
        if (discountType === 'percent' && (!Number.isInteger(pct) || pct < 1 || pct > 80))
          errs.tiers = `Row ${i + 1}: discount must be an integer between 1 and 80`;
        if (discountType === 'amount' && (!Number.isFinite(amt) || amt < 1 || amt > 1000000))
          errs.tiers = `Row ${i + 1}: amount off must be between 1 and 1,000,000`;
        const setPrice = Number(tiers[i].price);
        if (discountType === 'bundle' && (!Number.isFinite(setPrice) || setPrice < 1 || setPrice > 1000000))
          errs.tiers = `Row ${i + 1}: set price must be between 1 and 1,000,000`;
        const free = Number(tiers[i].freeQty);
        if (discountType === 'free' && (!Number.isInteger(free) || free < 1 || free >= qty))
          errs.tiers = `Row ${i + 1}: buy at least 1 and get at least 1 free`;
        if (discountType === 'bxgy' && (!Number.isInteger(free) || free < 1 || free > 20))
          errs.tiers = `Row ${i + 1}: get 1 to 20 free`;
        if (String(tiers[i].badge || '').length > 20)
          errs.tiers = `Row ${i + 1}: badge must be 20 characters or fewer`;
        if (String(tiers[i].subtitle || '').length > 40)
          errs.tiers = `Row ${i + 1}: subtitle must be 40 characters or fewer`;
        if (i > 0) {
          if (qty <= Number(tiers[i - 1].minQty)) errs.tiers = 'Minimum quantities must strictly increase row by row';
          if (discountType === 'percent' && pct <= Number(tiers[i - 1].percent)) errs.tiers = 'Discounts must strictly increase row by row';
          if (discountType === 'amount' && amt <= Number(tiers[i - 1].amount)) errs.tiers = 'Amounts off must strictly increase row by row';
          if (discountType === 'bundle' && setPrice <= Number(tiers[i - 1].price)) errs.tiers = 'More items must cost more: set prices go up row by row';
          if ((discountType === 'free' || discountType === 'bxgy') && free <= Number(tiers[i - 1].freeQty)) errs.tiers = 'Free items must go up row by row';
        }
      }
    }
    return errs;
  }

  // ── Save + sync ─────────────────────────────────────────────────────────────

  // Phase 81: what Save sends, also used to tell if anything changed (the Unsaved changes bar).
  function buildBody() {
    return {
      name: name.trim().slice(0, 60),
      target: targetMode === 'products' ? { mode: 'products', products } : { mode: 'all' },
      enabled,
      heading: heading.trim().slice(0, 60),
      accentColor: ACCENT_RE.test(accentColor) ? accentColor : DEFAULT_ACCENT,
      colorMode,
      ownButton,
      layout,
      topLabel: topLabel.trim().slice(0, 40),
      footerNote: footerNote.trim().slice(0, 40),
      showCompareAt,
      showTotal,
      showSingle,
      variantPicker,
      combinesWith,
      discountType,
      tiers: tiers.map((t) => ({
        minQty: Number(t.minQty),
        ...(discountType === 'amount'
          ? { amount: Math.round(Number(t.amount) * 100) / 100 }
          : discountType === 'bundle'
            ? { price: Math.round(Number(t.price) * 100) / 100 }
          : discountType === 'free' || discountType === 'bxgy'
            ? { freeQty: Number(t.freeQty) }
            : { percent: Number(t.percent) }),
        badge: String(t.badge || '').slice(0, 20),
        subtitle: String(t.subtitle || '').trim().slice(0, 40),
        // Phase 96: set-price bundles have no extra rewards (the checkout only applies the price).
        ...(t.freeShipping && discountType !== 'bundle' ? { freeShipping: true } : {}),
        ...(t.gift && t.gift.variantId && discountType !== 'bundle' ? { gift: t.gift } : {}),
      })),
      ...(discountType === 'bxgy'
        ? { freeItems: freeMode === 'products' ? { mode: 'products', products: freeProducts } : { mode: 'any' } }
        : {}),
      // Phase 91: the cart progress bar shows for both "Buy X, get Y free" kinds.
      ...(discountType === 'bxgy' || discountType === 'free' || discountType === 'bundle'
        ? {
          progressColor: ACCENT_RE.test(progressColor) ? progressColor : '#16A34A',
          progressStyle,
          savingsBanner: {
            ...savingsBanner,
            text: String(savingsBanner.text || '').trim().slice(0, 60),
            bgColor: ACCENT_RE.test(savingsBanner.bgColor) ? savingsBanner.bgColor : '#16A34A',
            textColor: ACCENT_RE.test(savingsBanner.textColor) ? savingsBanner.textColor : '#FFFFFF',
          },
        }
        : {}),
    };
  }
  const snapNow = JSON.stringify(buildBody());
  const firstSnap = useRef(null);
  if (firstSnap.current === null) firstSnap.current = snapNow;
  const [baseSnap, setBaseSnap] = useState(firstSnap.current);
  // A new offer has never been saved, so it can always be saved.
  const dirty = !offerId || snapNow !== baseSnap;

  // Discard: back to the offer as last loaded / saved (a new offer goes back to the list).
  function discard() {
    if (!offerId) { if (onBack) onBack(); return; }
    setName(qt.name || DEFAULT_HEADING);
    setTargetMode(qt.target && qt.target.mode === 'products' ? 'products' : 'all');
    setProducts(qt.target && Array.isArray(qt.target.products) ? qt.target.products : []);
    setEnabled(!!qt.enabled);
    setHeading(qt.heading || DEFAULT_HEADING);
    setAccentColor(ACCENT_RE.test(qt.accentColor || '') ? qt.accentColor : DEFAULT_ACCENT);
    setLayout(LAYOUTS.some((l) => l.value === qt.layout) ? qt.layout : 'cards');
    setTopLabel(qt.topLabel || '');
    setFooterNote(qt.footerNote || '');
    setShowCompareAt(qt.showCompareAt !== false);
    setShowTotal(qt.showTotal !== false);
    setShowSingle(qt.showSingle === true);
    setVariantPicker(qt.variantPicker === true);
    setCombinesWith({
      productDiscounts: !!(qt.combinesWith && qt.combinesWith.productDiscounts),
      orderDiscounts: !!(qt.combinesWith && qt.combinesWith.orderDiscounts),
      shippingDiscounts: !!(qt.combinesWith && qt.combinesWith.shippingDiscounts),
    });
    setTiers(initTiers(qt.tiers));
    setDiscountType(DISCOUNT_TYPES.some((d) => d.value === qt.discountType) || qt.discountType === 'bxgy' ? qt.discountType : 'percent');
    setFreeMode(qt.freeItems && qt.freeItems.mode === 'products' ? 'products' : 'any');
    setProgressColor(ACCENT_RE.test(qt.progressColor || '') ? qt.progressColor : '#16A34A');
    setColorMode(qt.colorMode === 'custom' ? 'custom' : 'theme');
    setOwnButton(qt.ownButton !== false);
    setProgressStyle(PROGRESS_STYLES.some((p) => p.value === qt.progressStyle) ? qt.progressStyle : 'circles');
    setSavingsBanner({ ...DEFAULT_SAVINGS_BANNER, ...(qt.savingsBanner || {}) });
    setFreeProducts(qt.freeItems && Array.isArray(qt.freeItems.products) ? qt.freeItems.products : []);
    setErrors({});
    setProductError('');
    setSyncStatus(null);
    setSyncError('');
  }

  // Turned on since the last save (the theme editor prompt shows once per turning on).
  const turnedOn = useRef(false);

  async function handleSave() {
    // The tiers are hidden while it is off, so only the name and products are checked then.
    const all = validate();
    const errs = enabled ? all : Object.fromEntries(Object.entries(all).filter(([k]) => k === 'name' || k === 'products'));
    if (Object.keys(errs).length) { setErrors(errs); return; }
    setErrors({});
    setSaving(true);
    setSyncStatus(null);
    setSyncError('');
    const body = buildBody();
    const savedSnap = JSON.stringify(body);

    try {
      const res = offerId
        ? await apiSend(`/api/offers/${shopDomain}/${offerId}`, 'PATCH', body)
        : await apiSend(`/api/offers/${shopDomain}`, 'POST', body);
      if (res.offer) setBaseSnap(savedSnap);
      if (res.offer && enabled && (!offerId || !qt.enabled || turnedOn.current)) { setEmbedPrompt(true); turnedOn.current = false; }
      if (res.synced) {
        setSyncStatus('synced');
      } else {
        setSyncStatus('failed');
        setSyncError(res.syncError || 'Shopify sync failed');
      }
      if (res.offer && onSaved) onSaved(res.offer);
    } catch (err) {
      setSyncStatus('failed');
      setSyncError(err.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleSyncAgain() {
    setSaving(true);
    setSyncStatus(null);
    setSyncError('');
    try {
      const res = await apiSend(`/api/offers/${shopDomain}/sync`, 'POST', {});
      setSyncStatus(res.synced ? 'synced' : 'failed');
      setSyncError(res.syncError || '');
    } catch (err) {
      setSyncStatus('failed');
      setSyncError(err.message || 'Sync failed');
    } finally {
      setSaving(false);
    }
  }

  // ── Live preview ─────────────────────────────────────────────────────────────

  function previewTiers() {
    const valid = tiers.filter((t) => Number.isInteger(Number(t.minQty)) && Number(t.minQty) > 0);
    return valid;
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  const accent = ACCENT_RE.test(accentColor) ? accentColor : DEFAULT_ACCENT;
  // What shoppers see: the theme's button colour (once a product page has reported it) or the seller's pick.
  const shopColor = ACCENT_RE.test(themeColor || '') ? themeColor : '#1A1A1A';
  const shownAccent = colorMode === 'theme' ? shopColor : accent;
  const shownProgress = colorMode === 'theme' ? shopColor : (ACCENT_RE.test(progressColor) ? progressColor : '#16A34A');

  // Build a config-shaped object from live state for the preview component
  const previewConfig = {
    quantityTiers: {
      tiers: previewTiers(),
      heading,
      accentColor: shownAccent,
      progressColor: shownProgress,
      progressStyle,
      savingsBanner,
      ownButton,
      layout,
      topLabel,
      footerNote,
      showCompareAt,
      showTotal,
      showSingle,
      discountType,
      enabled: true,
    },
  };

  return (
    <section style={styles.section} aria-label="Quantity tiers">
      {onBack && (
        <button type="button" onClick={onBack} style={styles.backBtn}>← All upsell offers</button>
      )}
      {/* ── Phase 81: the same Unsaved changes bar as the other discounts; Save also syncs to Shopify ── */}
      {dirty || saving ? (
        <div data-testid="tiers-savebar" className="disc-unsaved" role="region" aria-label="Unsaved changes">
          <span className="disc-unsavedtext">{saving ? 'Saving…' : offerId ? 'Unsaved changes' : 'New offer, not saved yet'}</span>
          {syncStatus === 'failed' ? <span className="disc-unsavederr" role="alert">{syncError}</span> : null}
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="disc-discard" onClick={discard} disabled={saving}>Discard</button>
            <button type="button" className="disc-save" onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          </span>
        </div>
      ) : syncStatus === 'synced' ? (
        <div data-testid="tiers-savebar" role="status" className="disc-saved">✓ Saved and synced to Shopify</div>
      ) : syncStatus === 'failed' ? (
        <div data-testid="tiers-savebar" role="alert" className="disc-saved" style={{ color: '#8E1F0B' }}>
          Saved, but the Shopify sync failed: {syncError}{' '}
          <button type="button" onClick={handleSyncAgain} disabled={saving} style={styles.syncAgainBtn}>Sync again</button>
        </div>
      ) : null}

      {/* ── Header: the offer's name and one switch on the right (phase 81) ── */}
      <div style={styles.cardHeader}>
        <div style={{ minWidth: 0 }}>
          <p id="qt-title" style={styles.cardTitle}>{name.trim() || 'Upsell offer'}</p>
          <p style={styles.cardSub}>
            {enabled
              ? 'Saved as its own automatic discount in your Shopify Discounts, named after the offer.'
              : 'Off: shoppers do not see this offer. Turn on to set it up.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Enable quantity tiers"
          data-testid="qt-switch"
          onClick={() => setEnabled((v) => { if (!v) turnedOn.current = true; return !v; })}
          style={{ ...styles.toggle, background: enabled ? '#29845A' : '#d1d5db' }}
        >
          <span style={{ ...styles.toggleKnob, transform: enabled ? 'translateX(16px)' : 'translateX(0)' }} />
        </button>
      </div>

      {/* ── Phase 93b: settings on the left, live preview on the right that stays on screen while the
          seller scrolls (on a narrow screen the preview comes first, above the settings) ── */}
      <style>{SPLIT_CSS}</style>
      <div className="qt-cq">
      <div className={enabled ? 'qt-split' : 'qt-split qt-solo'}>
      <div className="qt-form">
      {/* ── Offer name + where it applies ── */}
      <div style={styles.card} aria-label="Offer and products">
        <label style={styles.fieldLabel}>Offer name
          <input
            type="text"
            value={name}
            maxLength={60}
            onChange={(e) => { setName(e.target.value); setErrors((er) => ({ ...er, name: undefined })); }}
            style={{ ...styles.textInput, maxWidth: 360 }}
            aria-label="Offer name"
          />
          <span style={styles.hint}>Only you see this. It is also the discount&apos;s name in Shopify &gt; Discounts.</span>
          {errors.name && <span style={styles.errorMsg}>{errors.name}</span>}
        </label>

        <p style={{ ...styles.sectionLabel, marginTop: 16 }}>Where it applies</p>
        <label style={styles.radioLabel}>
          <input type="radio" name="qt-scope" value="all" checked={targetMode === 'all'} onChange={() => setTargetMode('all')} />
          All products
        </label>
        <label style={styles.radioLabel}>
          <input type="radio" name="qt-scope" value="products" checked={targetMode === 'products'} onChange={() => setTargetMode('products')} />
          Picked products
        </label>
        <p style={styles.hint}>
          A product with its own offer uses that offer, not the all-products one. A product can be in one offer that is on.
        </p>
        {targetMode === 'products' && (
          <div aria-label="Products in this offer">
            {products.map((p) => (
              <div key={p.id} style={styles.productRow}>
                {p.image ? <img src={p.image} alt="" width={28} height={28} style={styles.productImg} /> : null}
                <span>{p.title || `Product ${p.id}`}</span>
                <button
                  type="button"
                  onClick={() => setProducts((list) => list.filter((x) => x.id !== p.id))}
                  style={styles.removeBtn}
                  aria-label={`Remove ${p.title || 'product'}`}
                >
                  ✕
                </button>
              </div>
            ))}
            <button type="button" onClick={chooseProducts} style={styles.addBtn}>
              {products.length ? 'Change products' : 'Pick products'}
            </button>
            <span style={styles.hint}>&nbsp;Up to {MAX_OFFER_PRODUCTS} products.</span>
            {(errors.products || productError) && <span style={styles.errorMsg}>{errors.products || productError}</span>}
          </div>
        )}
      </div>

      {enabled && (<>
      {/* ── Tiers table ── */}
      <div style={styles.card}>
        <p style={styles.sectionLabel}>Tiers</p>
        <fieldset style={styles.fieldset}>
          <legend style={styles.fieldLabel}>Discount type</legend>
          {DISCOUNT_TYPES.map((opt) => (
            <label key={opt.value} style={styles.radioLabel}>
              <input
                type="radio"
                name="qt-discount-type"
                value={opt.value}
                checked={typeGroup(discountType) === opt.value}
                onChange={() => changeDiscountType(opt.value)}
              />
              {opt.label}
            </label>
          ))}
          {(typeGroup(discountType) === 'free' || discountType === 'bundle') && (
            <div role={discountType === 'bundle' ? 'group' : 'radiogroup'} aria-label={discountType === 'bundle' ? 'Set price' : 'Free item'} style={{ margin: '8px 0 0 22px' }}>
              {discountType === 'bundle' ? (
                <span style={styles.hint}>
                  Example: any 2 for 999, any 3 for 1,399. Shoppers can mix the offer&apos;s products; the cart shows
                  the steps and these products to add. Prices are in your store&apos;s currency.
                </span>
              ) : (<>
              <p style={{ ...styles.fieldLabel, margin: '0 0 6px' }}>Free item</p>
              {FREE_ITEM_CHOICES.map((c) => {
                const cur = discountType === 'free' ? 'same' : freeMode;
                return (
                  <label key={c.value} style={styles.radioLabel}>
                    <input type="radio" name="qt-free-item" value={c.value} checked={cur === c.value} onChange={() => chooseFreeItem(c.value)} />
                    {c.label}
                  </label>
                );
              })}
              <span style={styles.hint}>
                {(FREE_ITEM_CHOICES.find((c) => c.value === (discountType === 'free' ? 'same' : freeMode)) || {}).hint}
              </span>
              </>)}
              {discountType === 'bxgy' && freeMode === 'products' && (
                <div aria-label="Free products" style={{ marginTop: 8 }}>
                  {freeProducts.map((p) => (
                    <div key={p.id} style={styles.productRow}>
                      {p.image ? <img src={p.image} alt="" width={28} height={28} style={styles.productImg} /> : null}
                      <span>{p.title || `Product ${p.id}`}</span>
                      <button
                        type="button"
                        onClick={() => setFreeProducts((list) => list.filter((x) => x.id !== p.id))}
                        style={styles.removeBtn}
                        aria-label={`Remove free ${p.title || 'product'}`}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <button type="button" onClick={chooseFreeProducts} style={styles.addBtn}>
                    {freeProducts.length ? 'Change free products' : 'Pick free products'}
                  </button>
                  {errors.freeProducts && <span style={styles.errorMsg}>{errors.freeProducts}</span>}
                </div>
              )}
              {(discountType === 'bxgy' || discountType === 'free' || discountType === 'bundle') && (
                <fieldset style={{ ...styles.fieldset, marginTop: 12 }}>
                  <legend style={styles.fieldLabel}>Cart progress bar template</legend>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                    {PROGRESS_STYLES.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        aria-pressed={progressStyle === p.value}
                        aria-label={`Progress template ${p.label}`}
                        onClick={() => setProgressStyle(p.value)}
                        style={{
                          textAlign: 'left', padding: '10px 12px', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit', display: 'flex', flexDirection: 'column', justifyContent: 'flex-start',
                          background: progressStyle === p.value ? '#F1F5FF' : '#fff',
                          border: `${progressStyle === p.value ? 2 : 1}px solid ${progressStyle === p.value ? '#2C6ECB' : '#D1D5DB'}`,
                        }}
                      >
                        <span style={{ display: 'block', fontWeight: 700, fontSize: 13, color: '#171A22' }}>{p.label}</span>
                        <span style={{ display: 'block', fontSize: 12, color: '#4A5062', marginTop: 2 }}>{p.hint}</span>
                      </button>
                    ))}
                  </div>
                  <span style={styles.hint}>See it in the live preview below.</span>
                </fieldset>
              )}
              {(discountType === 'bxgy' || discountType === 'free' || discountType === 'bundle') && colorMode === 'custom' && (
                <label style={{ ...styles.fieldLabel, display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
                  Progress bar colour
                  <input
                    type="color"
                    value={ACCENT_RE.test(progressColor) ? progressColor : '#16A34A'}
                    onChange={(e) => setProgressColor(e.target.value)}
                    aria-label="Progress bar colour"
                    style={{ width: 36, height: 28, padding: 0, border: '1px solid #D1D5DB', borderRadius: 6, background: '#fff' }}
                  />
                  <span style={styles.hint}>The circles and line in the cart.</span>
                </label>
              )}
              {(discountType === 'bxgy' || discountType === 'free' || discountType === 'bundle') && (
                <fieldset aria-label="Savings banner" style={{ ...styles.fieldset, marginTop: 12 }}>
                  <legend style={styles.fieldLabel}>Savings banner</legend>
                  <label style={styles.radioLabel}>
                    <input type="checkbox" checked={savingsBanner.enabled} onChange={(e) => setBanner({ enabled: e.target.checked })} />
                    Show &quot;You saved&quot; under the progress bar
                  </label>
                  {savingsBanner.enabled && (<>
                    <label style={{ ...styles.fieldLabel, marginTop: 8 }}>
                      Banner text
                      <input
                        type="text"
                        maxLength={60}
                        value={savingsBanner.text}
                        onChange={(e) => setBanner({ text: e.target.value })}
                        style={styles.textInput}
                        aria-label="Banner text"
                      />
                      <span style={styles.hint}>{'{amount}'} becomes the money saved, e.g. ₹201. Shows once the shopper saves something.</span>
                      {errors.banner && <span style={styles.errorMsg}>{errors.banner}</span>}
                    </label>
                    <div role="group" aria-label="Banner design" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 12 }}>
                      {BANNER_STYLES.map((d) => (
                        <button
                          key={d.value}
                          type="button"
                          aria-pressed={savingsBanner.style === d.value}
                          aria-label={`Banner design ${d.label}`}
                          onClick={() => setBanner({ style: d.value })}
                          style={{
                            padding: 8, borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit', background: '#fff',
                            border: `${savingsBanner.style === d.value ? 2 : 1}px solid ${savingsBanner.style === d.value ? '#2C6ECB' : '#D1D5DB'}`,
                          }}
                        >
                          <span style={{
                            display: 'block', padding: '6px 4px', fontSize: 11, fontWeight: 700, color: savingsBanner.textColor,
                            borderRadius: d.value === 'pill' ? 999 : 6,
                            background: d.value === 'gradient' ? `linear-gradient(120deg, ${savingsBanner.bgColor}, #0B3D1F)` : savingsBanner.bgColor,
                          }}>You saved ₹201</span>
                          <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#171A22', marginTop: 6 }}>{d.label}</span>
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                      {[['bgColor', 'Banner colour'], ['textColor', 'Text colour']].map(([k, l]) => (
                        <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151', fontWeight: 500 }}>
                          {l}
                          <input
                            type="color"
                            value={ACCENT_RE.test(savingsBanner[k]) ? savingsBanner[k] : '#16A34A'}
                            onChange={(e) => setBanner({ [k]: e.target.value.toUpperCase() })}
                            aria-label={l}
                            style={{ width: 36, height: 28, padding: 0, border: '1px solid #D1D5DB', borderRadius: 6, background: '#fff' }}
                          />
                        </label>
                      ))}
                    </div>
                    <label style={{ ...styles.radioLabel, marginTop: 10 }}>
                      <input type="checkbox" checked={savingsBanner.popper} onChange={(e) => setBanner({ popper: e.target.checked })} />
                      Party popper with confetti when the saving goes up
                    </label>
                  </>)}
                </fieldset>
              )}
            </div>
          )}
          {discountType === 'amount' && (
            <span style={styles.hint}>
              Example: Buy 2, save 200 off the two items together. Amounts are in your store&apos;s currency.
            </span>
          )}
        </fieldset>
        <table style={styles.table} aria-label="Discount tiers">
          <thead>
            <tr>
              {[
                typeGroup(discountType) === 'free' || discountType === 'bundle' ? 'Buy' : 'Buy at least',
                typeGroup(discountType) === 'free' ? 'Get free' : discountType === 'amount' ? 'Amount off' : discountType === 'bundle' ? 'Set price' : 'Discount (%)',
                'Badge', 'Subtitle', '',
              ].map((h) => (
                <th key={h} style={styles.th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tiers.map((tier, i) => (
              <tr key={i}>
                <td style={styles.td}>
                  {discountType === 'bxgy' ? (
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={tier.minQty}
                      onChange={(e) => updateTier(i, 'minQty', Number(e.target.value))}
                      style={styles.numInput}
                      aria-label={`Tier ${i + 1} buy quantity`}
                    />
                  ) : discountType === 'free' ? (
                    <input
                      type="number"
                      min={1}
                      max={98}
                      value={buyQty(tier)}
                      onChange={(e) => updateTier(i, 'minQty', Number(e.target.value) + (Number(tier.freeQty) || 0))}
                      style={styles.numInput}
                      aria-label={`Tier ${i + 1} buy quantity`}
                    />
                  ) : (
                  <input
                    type="number"
                    min={2}
                    max={99}
                    value={tier.minQty}
                    onChange={(e) => updateTier(i, 'minQty', Number(e.target.value))}
                    style={styles.numInput}
                    aria-label={`Tier ${i + 1} minimum quantity`}
                  />
                  )}
                </td>
                <td style={styles.td}>
                  {discountType === 'bxgy' ? (
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={tier.freeQty}
                      onChange={(e) => updateTier(i, 'freeQty', Number(e.target.value))}
                      style={styles.numInput}
                      aria-label={`Tier ${i + 1} free quantity`}
                    />
                  ) : discountType === 'free' ? (
                    <input
                      type="number"
                      min={1}
                      max={98}
                      value={tier.freeQty}
                      onChange={(e) => {
                        const f = Number(e.target.value);
                        updateTier(i, 'minQty', buyQty(tier) + f);
                        updateTier(i, 'freeQty', f);
                      }}
                      style={styles.numInput}
                      aria-label={`Tier ${i + 1} free quantity`}
                    />
                  ) : discountType === 'bundle' ? (
                    <input
                      type="number"
                      min={1}
                      step="0.01"
                      value={tier.price}
                      onChange={(e) => updateTier(i, 'price', Number(e.target.value))}
                      style={{ ...styles.numInput, width: 100 }}
                      aria-label={`Tier ${i + 1} set price`}
                    />
                  ) : discountType === 'amount' ? (
                    <input
                      type="number"
                      min={1}
                      step="0.01"
                      value={tier.amount}
                      onChange={(e) => updateTier(i, 'amount', Number(e.target.value))}
                      style={{ ...styles.numInput, width: 100 }}
                      aria-label={`Tier ${i + 1} amount off`}
                    />
                  ) : (
                    <input
                      type="number"
                      min={1}
                      max={80}
                      value={tier.percent}
                      onChange={(e) => updateTier(i, 'percent', Number(e.target.value))}
                      style={styles.numInput}
                      aria-label={`Tier ${i + 1} discount percent`}
                    />
                  )}
                </td>
                <td style={styles.td}>
                  <input
                    type="text"
                    maxLength={20}
                    value={tier.badge}
                    onChange={(e) => updateTier(i, 'badge', e.target.value)}
                    placeholder="e.g. Most popular"
                    style={styles.textInput}
                    aria-label={`Tier ${i + 1} badge`}
                  />
                </td>
                <td style={styles.td}>
                  <input
                    type="text"
                    maxLength={40}
                    value={tier.subtitle || ''}
                    onChange={(e) => updateTier(i, 'subtitle', e.target.value)}
                    placeholder="e.g. You save the most"
                    style={styles.textInput}
                    aria-label={`Tier ${i + 1} subtitle`}
                  />
                </td>
                <td style={styles.td}>
                  <button
                    onClick={() => removeTier(i)}
                    style={styles.removeBtn}
                    aria-label={`Remove tier ${i + 1}`}
                    disabled={tiers.length <= 1}
                  >✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {errors.tiers && <p style={styles.errorMsg}>{errors.tiers}</p>}
        {tiers.length < 4 && (
          <button onClick={addTier} style={styles.addBtn}>+ Add a tier</button>
        )}
      </div>

      {/* ── Extra rewards per tier (not for set-price bundles) ── */}
      {discountType !== 'bundle' && (
      <div style={styles.card} aria-label="Extra rewards">
        <p style={styles.sectionLabel}>Extra rewards (optional)</p>
        <p style={styles.hint}>
          Give free shipping or a free gift when a shopper reaches a tier. The gift is added to the cart
          automatically and one unit of it is free at checkout.
        </p>
        {tiers.map((tier, i) => (
          <div key={i} style={styles.perkRow}>
            <span style={styles.perkQty}>Buy {tier.minQty}+</span>
            <label style={styles.perkCheck}>
              <input
                type="checkbox"
                checked={!!tier.freeShipping}
                onChange={(e) => updateTier(i, 'freeShipping', e.target.checked)}
                aria-label={`Tier ${i + 1} free shipping`}
              />
              Free shipping
            </label>
            {tier.gift && tier.gift.variantId ? (
              <span style={styles.giftChip}>
                Free gift: <strong>{tier.gift.title}</strong>
                <button type="button" onClick={() => chooseGift(i)} style={styles.linkBtn}>Change</button>
                <button
                  type="button"
                  onClick={() => updateTier(i, 'gift', null)}
                  style={styles.linkBtn}
                  aria-label={`Remove tier ${i + 1} gift`}
                >Remove</button>
              </span>
            ) : (
              <button type="button" onClick={() => chooseGift(i)} style={styles.addBtn} aria-label={`Tier ${i + 1} add free gift`}>
                + Add a free gift
              </button>
            )}
          </div>
        ))}
        {giftError && <p style={styles.errorMsg}>{giftError}</p>}
      </div>
      )}

      {/* ── Look and wording ── */}
      <div style={styles.card}>
        <p style={styles.sectionLabel}>Quick styles</p>
        <p style={styles.hint}>Pick a look to start from. It changes the style only, not your tiers.</p>
        <div style={styles.presetRow}>
          {STYLE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              style={{ ...styles.presetBtn, borderColor: p.values.accentColor }}
              aria-label={`Apply style ${p.name}`}
            >
              <span style={{ ...styles.presetSwatch, background: p.values.accentColor }} aria-hidden="true" />
              {p.name}
            </button>
          ))}
        </div>
      </div>

      <div style={styles.card}>
        <p style={styles.sectionLabel}>Look and wording</p>
        <label style={styles.fieldLabel}>Heading
          <input
            type="text"
            maxLength={60}
            value={heading}
            onChange={(e) => { setHeading(e.target.value); setErrors((er) => ({ ...er, heading: undefined })); }}
            style={styles.textInput}
            aria-label="Section heading"
          />
          {errors.heading && <span style={styles.errorMsg}>{errors.heading}</span>}
        </label>
        <fieldset style={styles.fieldset}>
          <legend style={styles.fieldLabel}>Colours</legend>
          <label style={styles.radioLabel}>
            <input
              type="radio"
              name="colorMode"
              checked={colorMode === 'theme'}
              onChange={() => setColorMode('theme')}
              aria-label="Match my store's colours"
            />
            Match my store&apos;s colours (automatic)
          </label>
          <span style={styles.hint}>
            The box, its button and the cart progress bar use your theme&apos;s button colour
            {ACCENT_RE.test(themeColor || '')
              ? <> <span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: themeColor, verticalAlign: 'middle' }} aria-hidden="true" /> {themeColor}</>
              : ' (found when a product page with the box is opened)'}.
          </span>
          <label style={styles.radioLabel}>
            <input
              type="radio"
              name="colorMode"
              checked={colorMode === 'custom'}
              onChange={() => setColorMode('custom')}
              aria-label="Choose my own colours"
            />
            Choose my own colours
          </label>
        </fieldset>
        {colorMode === 'custom' && (
        <label style={styles.fieldLabel}>Accent colour
          <div style={styles.colorRow}>
            <input
              type="color"
              value={accent}
              onChange={(e) => { setAccentColor(e.target.value); setErrors((er) => ({ ...er, accentColor: undefined })); }}
              style={styles.colorPicker}
              aria-label="Accent colour picker"
            />
            <input
              type="text"
              value={accentColor}
              maxLength={7}
              onChange={(e) => { setAccentColor(e.target.value); setErrors((er) => ({ ...er, accentColor: undefined })); }}
              style={{ ...styles.textInput, width: 100 }}
              aria-label="Accent colour hex"
            />
          </div>
          {errors.accentColor && <span style={styles.errorMsg}>{errors.accentColor}</span>}
        </label>
        )}
        <label style={{ ...styles.radioLabel, alignItems: 'flex-start' }}>
          <input
            type="checkbox"
            checked={ownButton}
            onChange={(e) => setOwnButton(e.target.checked)}
            aria-label="Show only this box on the product page"
          />
          <span>
            Show only this box on the product page
            <span style={{ ...styles.hint, display: 'block' }}>
              Hides your theme&apos;s Add to cart, quantity and Buy it now. The box gets its own Add to cart button.
            </span>
          </span>
        </label>
        <fieldset style={styles.fieldset}>
          <legend style={styles.fieldLabel}>Layout</legend>
          {LAYOUTS.map((opt) => (
            <label key={opt.value} style={styles.radioLabel}>
              <input
                type="radio"
                name="qt-layout"
                value={opt.value}
                checked={layout === opt.value}
                onChange={() => setLayout(opt.value)}
              />
              {opt.label}
            </label>
          ))}
        </fieldset>

        {layout === 'rows' && (
          <div aria-label="Rows options">
            <label style={styles.fieldLabel}>Label above the rows (optional)
              <input
                type="text"
                maxLength={40}
                value={topLabel}
                onChange={(e) => setTopLabel(e.target.value)}
                placeholder="e.g. Limited time offer"
                style={styles.textInput}
                aria-label="Label above the rows"
              />
            </label>
            <label style={styles.fieldLabel}>Note under the rows (optional)
              <input
                type="text"
                maxLength={40}
                value={footerNote}
                onChange={(e) => setFooterNote(e.target.value)}
                placeholder="e.g. Free delivery"
                style={styles.textInput}
                aria-label="Note under the rows"
              />
              <span style={styles.hint}>Only write what is true for your store.</span>
            </label>
            <label style={styles.radioLabel}>
              <input type="checkbox" checked={showSingle} onChange={(e) => setShowSingle(e.target.checked)} />
              Show a “1 item, standard price” row first
            </label>
            <label style={styles.radioLabel}>
              <input type="checkbox" checked={showCompareAt} onChange={(e) => setShowCompareAt(e.target.checked)} />
              Show the original price crossed out
            </label>
            <label style={styles.radioLabel}>
              <input type="checkbox" checked={showTotal} onChange={(e) => setShowTotal(e.target.checked)} />
              Show the total under the rows
            </label>
          </div>
        )}
      </div>

      {/* ── Colour / size per item ── */}
      <div style={styles.card}>
        <p style={styles.sectionLabel}>Colour and size for each item</p>
        <label style={styles.radioLabel}>
          <input
            type="checkbox"
            checked={variantPicker}
            onChange={(e) => setVariantPicker(e.target.checked)}
            aria-label="Let shoppers choose colour and size for each item"
          />
          Let shoppers choose the colour / size for each item when they buy 2 or more
        </label>
        <p style={styles.hint}>
          Example: Buy 2 → item 1 Red / M, item 2 Blue / L. Shown only on products with options
          (up to 10 items). Each choice goes into the cart as its own line; the tier discount still counts them together.
        </p>
      </div>

      {/* ── Combinations with other discounts ── */}
      <div style={styles.card} aria-label="Combinations">
        <p style={styles.sectionLabel}>Combine with other discounts</p>
        <p style={styles.hint}>
          Off = shoppers get either this discount or your other discount, whichever saves them more.
          Tick a box to let both apply together. Shopify only combines two discounts when both allow it,
          so also tick &quot;Combinations&quot; on your other discount in Shopify &gt; Discounts.
        </p>
        {COMBINE_OPTIONS.map((opt) => (
          <label key={opt.key} style={styles.radioLabel}>
            <input
              type="checkbox"
              checked={combinesWith[opt.key]}
              onChange={(e) => setCombinesWith((c) => ({ ...c, [opt.key]: e.target.checked }))}
              aria-label={opt.label}
            />
            {opt.label}
            <span style={styles.hint}>&nbsp;{opt.example}</span>
          </label>
        ))}
      </div>

      {/* ── Theme setup: add the block to the product page ── */}
      <ThemeBlockSetup
        shop={shopDomain}
        handle="quantity-tiers"
        blockName="Quantity Tiers"
        place="under the price and size picker"
        whenLive="Shoppers see the tier cards once tiers are turned on here and saved."
      />

      </>)}
      </div>
      {enabled && (
        <aside className="qt-preview" aria-label="Live preview" data-testid="qt-preview">
          <div style={styles.card}>
            <TierPreview config={previewConfig} price={EXAMPLE_PRICE} currencySymbol="₹" />
          </div>
        </aside>
      )}
      </div>
      </div>
      {embedPrompt && (
        <div role="dialog" aria-modal="true" aria-label="Turn on in your theme" data-testid="embed-overlay" style={styles.overlay}>
          <div style={styles.overlayBox}>
            <style>{'@keyframes ccfBounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}'}</style>
            <div style={styles.overlayBar}>
              <span style={{ fontSize: 12, color: '#6B7280' }}>Theme editor</span>
              <span style={styles.overlaySave}>Save</span>
              <span aria-hidden="true" style={styles.overlayArrow}>⬆</span>
            </div>
            <p style={{ ...styles.cardTitle, marginTop: 26 }}>Your offer is on. One last click.</p>
            <p style={styles.cardSub}>
              We open your theme editor with our app already turned on. You just need to click
              <b> Save</b> at the top right of the theme editor. Then the offer and the cart panel show on your store.
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
              <button type="button" style={styles.overlayBtn} onClick={() => setEmbedPrompt(false)}>I clicked Save</button>
              <a
                href={activateEmbedUrl(shopDomain)}
                target="_blank"
                rel="noreferrer"
                style={styles.overlayPrimary}
              >
                Open theme editor
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// ── Styles ───────────────────────────────────────────────────────────────────

const styles = {
  section: { display: 'flex', flexDirection: 'column', gap: 16, marginTop: 32 },
  card: { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 8, padding: 20 },
  cardHeader: {
    background: '#fff',
    border: '1px solid #E5E7EB',
    borderRadius: 8,
    padding: '16px 20px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  cardTitle: { fontWeight: 650, fontSize: 14, color: '#303030', margin: 0 },
  cardSub: { fontSize: 13, color: '#616161', margin: '2px 0 0' },
  sectionLabel: { fontWeight: 600, fontSize: 13, color: '#374151', marginBottom: 12 },
  switchWrap: { display: 'inline-flex', alignItems: 'center', gap: 10, flexShrink: 0 },
  switchText: { fontSize: 13, fontWeight: 800, minWidth: 24, textAlign: 'right' },
  toggle: {
    position: 'relative', display: 'inline-flex', alignItems: 'center',
    width: 36, height: 20, borderRadius: 10, border: 'none', cursor: 'pointer',
    transition: 'background 0.2s', flexShrink: 0,
  },
  toggleKnob: {
    position: 'absolute', left: 2, width: 16, height: 16,
    background: '#fff', borderRadius: '50%', transition: 'transform 0.2s',
  },
  table: { width: '100%', borderCollapse: 'collapse', marginBottom: 12 },
  th: { textAlign: 'left', padding: '6px 8px', fontSize: 12, color: '#6B7280', fontWeight: 500, borderBottom: '1px solid #E5E7EB' },
  td: { padding: '8px 8px' },
  numInput: { width: 70, padding: '6px 8px', border: '1px solid #D1D5DB', borderRadius: 6, fontSize: 14 },
  textInput: { width: '100%', padding: '6px 8px', border: '1px solid #D1D5DB', borderRadius: 6, fontSize: 14 },
  removeBtn: { background: 'none', border: 'none', color: '#9CA3AF', cursor: 'pointer', fontSize: 14, padding: '4px 8px' },
  addBtn: { background: 'none', border: 'none', color: '#005BD3', cursor: 'pointer', fontSize: 13, padding: '4px 0', fontWeight: 500 },
  fieldLabel: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, color: '#374151', fontWeight: 500, marginBottom: 14 },
  colorRow: { display: 'flex', alignItems: 'center', gap: 8 },
  colorPicker: { width: 36, height: 36, border: '1px solid #D1D5DB', borderRadius: 6, cursor: 'pointer', padding: 2 },
  fieldset: { border: 'none', padding: 0, margin: '0 0 14px' },
  radioLabel: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151', marginBottom: 6, cursor: 'pointer' },
  amberNote: {
    background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 8,
    padding: '12px 16px', fontSize: 13, color: '#92400E', display: 'flex', gap: 8, alignItems: 'flex-start',
  },
  amberIcon: { flexShrink: 0, fontSize: 16 },
  saveRow: { display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
  saveBtn: {
    background: '#303030', color: '#fff', border: 'none', borderRadius: 6,
    padding: '10px 20px', fontWeight: 600, fontSize: 14, cursor: 'pointer',
  },
  syncOk: { fontSize: 13, color: '#059669' },
  syncFail: { fontSize: 13, color: '#DC2626' },
  syncAgainBtn: {
    background: 'none', border: '1px solid #DC2626', color: '#DC2626', borderRadius: 4,
    padding: '2px 8px', fontSize: 12, cursor: 'pointer', marginLeft: 4,
  },
  backBtn: { alignSelf: 'flex-start', background: 'none', border: 'none', color: '#005BD3', cursor: 'pointer', fontSize: 13, padding: 0, fontWeight: 500 },
  productRow: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#111827', padding: '4px 0' },
  productImg: { borderRadius: 4, objectFit: 'cover', border: '1px solid #E5E7EB' },
  errorMsg: { fontSize: 12, color: '#DC2626', margin: '4px 0 0', display: 'block' },
  hint: { fontSize: 12, color: '#6B7280', margin: '0 0 10px', fontWeight: 400 },
  overlayBtn: { background: '#fff', color: '#111827', border: '1px solid #D1D5DB', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer' },
  overlayPrimary: { background: '#111827', color: '#fff', borderRadius: 8, padding: '8px 14px', fontSize: 13, fontWeight: 600, textDecoration: 'none', display: 'inline-block' },
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 },
  overlayBox: { background: '#fff', borderRadius: 12, padding: 20, maxWidth: 460, width: '100%', boxShadow: '0 12px 40px rgba(0,0,0,.3)' },
  overlayBar: { position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid #E5E7EB', borderRadius: 8, padding: '8px 10px', background: '#F9FAFB' },
  overlaySave: { background: '#111827', color: '#fff', borderRadius: 6, padding: '4px 12px', fontSize: 12, fontWeight: 600, boxShadow: '0 0 0 3px #FACC15' },
  overlayArrow: { position: 'absolute', right: 22, top: 40, fontSize: 22, color: '#CA8A04', animation: 'ccfBounce 1s infinite' },
  presetRow: { display: 'flex', flexWrap: 'wrap', gap: 8 },
  presetBtn: {
    display: 'inline-flex', alignItems: 'center', gap: 8, background: '#fff',
    border: '1px solid', borderRadius: 8, padding: '8px 12px', fontSize: 13,
    fontWeight: 600, color: '#171A22', cursor: 'pointer',
  },
  presetSwatch: { width: 14, height: 14, borderRadius: 4, flexShrink: 0 },
  perkRow: { display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', padding: '8px 0', borderTop: '1px solid #F3F4F6' },
  perkQty: { fontSize: 13, fontWeight: 700, color: '#171A22', minWidth: 64 },
  perkCheck: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#374151', cursor: 'pointer' },
  giftChip: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#065F46', background: '#ECFDF5', borderRadius: 6, padding: '4px 8px' },
  linkBtn: { background: 'none', border: 'none', color: '#005BD3', cursor: 'pointer', fontSize: 12, padding: 0, textDecoration: 'underline' },
};
