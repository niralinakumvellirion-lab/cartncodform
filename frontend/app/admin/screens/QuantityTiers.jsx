'use client';

import InlineStyle from '../../components/InlineStyle';
import Link from 'next/link';
import { useState, useCallback, useRef } from 'react';
import { apiSend } from '../../../lib/api';
import { TierPreview } from './QuantityTiersPreview';
import { useCurrency, currencySymbol } from '../components/money';
import { activateEmbedUrl, addProductBlockUrl } from '../../../lib/themeEditor';
import { Button, Field, Foot, Icon, Note, Option, Page, Places, Side, Switch, Window } from '../look';
import { Fold, Group, Hex, PARTS_CSS, Picked, Shop } from './discountParts';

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
  { key: 'productDiscounts', label: 'Other product discounts', example: 'A sale on one product' },
  { key: 'orderDiscounts', label: 'Order discounts', example: '10% off the whole order, popup codes' },
  { key: 'shippingDiscounts', label: 'Shipping discounts', example: 'Free shipping over an amount' },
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

// Phase 89b: cart progress bar templates the seller can pick (drawn by ccf-bxgy-cart.js).
const PROGRESS_STYLES = [
  { value: 'circles', label: 'Circles' },
  { value: 'boxed', label: 'Card with message' },
  { value: 'bar', label: 'Simple bar' },
];

/** The offer as shoppers see it: on the product page, and in the cart when it has a progress bar there. */
function Seen({ config, store, sym, place, onPlace }) {
  const cart = ['bxgy', 'free', 'bundle'].includes(config.quantityTiers.discountType);
  const shop = String(store || '').split('.')[0];
  const seen = (show) => <TierPreview config={config} price={EXAMPLE_PRICE} currencySymbol={sym} show={show} />;
  return (<>
    {cart ? <Places label="Where they see it" value={place} list={[['page', 'Product page'], ['cart', 'Cart']]} onChange={onPlace} /> : null}
    {cart && place === 'cart' ? (
      <Shop store={shop} page={(
        <div className="qt-ct">
          <h4>Your cart</h4>
          {seen('cart')}
          <div className="qt-ln"><span><Icon name="cart" /></span><p>Example product</p><b>{sym}{EXAMPLE_PRICE}</b></div>
        </div>
      )} />
    ) : <Shop store={shop}>{seen('page')}</Shop>}
  </>);
}

/** A saved offer (or a ready-made one) on the dark side of the list. */
export function OfferSeen({ offer, store, themeColor = '', popupAsks = false }) {
  const sym = currencySymbol(useCurrency());
  const [place, setPlace] = useState('page');
  const shopColor = ACCENT_RE.test(themeColor || '') ? themeColor : '#1A1A1A';
  const own = offer.colorMode === 'custom';
  const needs = typeof offer.needsDetails === 'boolean' ? offer.needsDetails : !!offer.id && popupAsks;
  const quantityTiers = {
    ...offer,
    accentColor: own ? offer.accentColor : shopColor,
    progressColor: own ? offer.progressColor : shopColor,
    savingsBanner: { ...DEFAULT_SAVINGS_BANNER, ...(offer.savingsBanner || {}) },
    locked: needs && popupAsks,
    enabled: true,
  };
  return (<>
    <InlineStyle css={CSS} />
    <Seen config={{ quantityTiers }} store={store} sym={sym} place={place} onPlace={setPlace} />
  </>);
}

/**
 * QuantityTiers: the editor of one "Buy more, save more" upsell offer (Phase 85: one of many offers). It stands in
 * place of the list of offers. Props: offer (flat offer from GET /api/offers, or null for a new one), shopDomain,
 *        onSaved(savedOffer), onBack(), frame (the page's title and tabs)
 */
export default function QuantityTiers({ offer, shopDomain, onSaved, onBack, themeColor = '', popupAsks = false, frame }) {
  const sym = currencySymbol(useCurrency()); // the store's currency
  const qt = offer || {};
  const offerId = qt.id || '';

  const [name, setName] = useState(qt.name || DEFAULT_HEADING);
  const [targetMode, setTargetMode] = useState(qt.target && qt.target.mode === 'products' ? 'products' : 'all');
  // Who gets the discount. An offer older than this choice waits for the popup when the popup asks for details.
  const savedNeedsDetails = typeof qt.needsDetails === 'boolean' ? qt.needsDetails : !!offerId && popupAsks;
  const [needsDetails, setNeedsDetails] = useState(savedNeedsDetails);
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
  const [progressColor, setProgressColor] = useState(ACCENT_RE.test(qt.progressColor || '') ? qt.progressColor : '#1A1A1A');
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
  const [row, setRow] = useState('');           // the setting that is open
  const [place, setPlace] = useState('page');   // the dark side: the product page or the cart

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
      needsDetails,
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
          progressColor: ACCENT_RE.test(progressColor) ? progressColor : '#1A1A1A',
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
    setNeedsDetails(savedNeedsDetails);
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
    setProgressColor(ACCENT_RE.test(qt.progressColor || '') ? qt.progressColor : '#1A1A1A');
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
    if (Object.keys(errs).length) { showErrors(errs); return; }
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
  const shownProgress = colorMode === 'theme' ? shopColor : (ACCENT_RE.test(progressColor) ? progressColor : '#1A1A1A');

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
      locked: needsDetails && popupAsks,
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

  // The first field that stops the save is opened and brought into view.
  function showErrors(errs) {
    setErrors(errs);
    if (errs.products) setRow('products');
    else if (errs.heading || errs.accentColor) setRow('look');
    else if (errs.banner) setRow('cart');
    setTimeout(() => {
      const at = typeof document !== 'undefined' && document.querySelector('.qt .lo-er');
      if (at && at.scrollIntoView) at.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 30);
  }

  const group = typeGroup(discountType);
  const isFree = group === 'free';
  const withCart = isFree || discountType === 'bundle';
  const freeItem = discountType === 'free' ? 'same' : freeMode;
  const rewards = tiers.some((t) => t.freeShipping || (t.gift && t.gift.variantId));
  const perks = tiers.map((t) => [t.freeShipping ? 'free shipping' : '', t.gift && t.gift.variantId ? 'a gift' : ''].filter(Boolean).join(' and ')).map((p, i) => (p ? `${p} at ${tiers[i].minQty}` : '')).filter(Boolean).join(', ');
  const combined = COMBINE_OPTIONS.filter((o) => combinesWith[o.key]).map((o) => o.label.toLowerCase());
  const blockUrl = addProductBlockUrl(shopDomain, 'quantity-tiers');
  const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  const heads = [withCart ? 'Buy' : 'Buy at least', isFree ? 'Get free' : discountType === 'amount' ? 'Amount off' : discountType === 'bundle' ? 'Set price' : 'Discount', 'Badge', 'Small text'];
  const num = (label, i, props, unit, before) => (
    <span className="lo-ix">
      {unit && before ? <span>{unit}</span> : null}
      <input className="lo-i" type="number" aria-label={`Tier ${i + 1} ${label}`} {...props} />
      {unit && !before ? <span>{unit}</span> : null}
    </span>
  );
  const buyField = (tier, i) => (
    discountType === 'bxgy' ? num('buy quantity', i, { min: 1, max: 99, value: tier.minQty, onChange: (e) => updateTier(i, 'minQty', Number(e.target.value)) })
      : discountType === 'free' ? num('buy quantity', i, { min: 1, max: 98, value: buyQty(tier), onChange: (e) => updateTier(i, 'minQty', Number(e.target.value) + (Number(tier.freeQty) || 0)) })
        : num('minimum quantity', i, { min: 2, max: 99, value: tier.minQty, onChange: (e) => updateTier(i, 'minQty', Number(e.target.value)) })
  );
  const getField = (tier, i) => (
    discountType === 'bxgy' ? num('free quantity', i, { min: 1, max: 20, value: tier.freeQty, onChange: (e) => updateTier(i, 'freeQty', Number(e.target.value)) })
      : discountType === 'free' ? num('free quantity', i, {
        min: 1, max: 98, value: tier.freeQty,
        onChange: (e) => { const f = Number(e.target.value); updateTier(i, 'minQty', buyQty(tier) + f); updateTier(i, 'freeQty', f); },
      })
        : discountType === 'bundle' ? num('set price', i, { min: 1, step: '0.01', value: tier.price, onChange: (e) => updateTier(i, 'price', Number(e.target.value)) }, sym, true)
          : discountType === 'amount' ? num('amount off', i, { min: 1, step: '0.01', value: tier.amount, onChange: (e) => updateTier(i, 'amount', Number(e.target.value)) }, sym, true)
            : num('discount percent', i, { min: 1, max: 80, value: tier.percent, onChange: (e) => updateTier(i, 'percent', Number(e.target.value)) }, '%')
  );

  return (
    <Page
      title="Discounts"
      {...frame}
      right={(
        <span className="lo-on">Show on store<Switch on={enabled} label="Enable quantity tiers" data-testid="qt-switch"
          onChange={(on) => { if (on) turnedOn.current = true; setEnabled(on); }} /></span>
      )}
      note={!dirty && !saving && syncStatus === 'failed' ? (
        <Note bad action={<Button small onClick={handleSyncAgain}>Sync again</Button>}>Saved, but the Shopify sync failed: {syncError}</Note>
      ) : null}
      side={(
        <Side auto aria-label="Live preview" data-testid="qt-preview">
          <Seen config={previewConfig} store={shopDomain} sym={sym} place={place} onPlace={setPlace} />
        </Side>
      )}
    >
      <InlineStyle css={PARTS_CSS + CSS} />
      <div className="qt" role="group" aria-label="Quantity tiers">
        <div className="lo-se">
          <Field label="Offer name" hint="Only you see it. It is also the discount’s name in Shopify." error={errors.name}>
            <input className="lo-i qt-n" type="text" aria-label="Offer name" value={name} maxLength={60}
              onChange={(e) => { setName(e.target.value); setErrors((er) => ({ ...er, name: undefined })); }} />
          </Field>
        </div>

        {enabled ? (
          <section className="lo-se" aria-label="Tiers">
            <h2 className="lo-h">What shoppers get</h2>
            <div className="qt-k" role="radiogroup" aria-label="Discount type">
              {DISCOUNT_TYPES.map((opt) => (
                <Option key={opt.value} box name="qt-discount-type" value={opt.value} checked={group === opt.value} onChange={() => changeDiscountType(opt.value)}>{opt.label}</Option>
              ))}
            </div>
            {isFree ? (
              <div className="qt-fr">
                <div className="ds-op" role="radiogroup" aria-label="Free item">
                  {FREE_ITEM_CHOICES.map((c) => <Option key={c.value} name="qt-free-item" value={c.value} checked={freeItem === c.value} onChange={() => chooseFreeItem(c.value)}>{c.label}</Option>)}
                </div>
                <p className="ds-q">{FREE_ITEM_CHOICES.find((c) => c.value === freeItem).hint}</p>
                {freeItem === 'products' ? (
                  <Picked label="Free products" list={freeProducts} button={freeProducts.length ? 'Change free products' : 'Pick free products'} onPick={chooseFreeProducts}
                    removeLabel={(p) => `Remove free ${p.title || 'product'}`} onRemove={(p) => setFreeProducts((list) => list.filter((x) => x.id !== p.id))}
                    error={errors.freeProducts || productError} />
                ) : null}
              </div>
            ) : null}
            <table className="qt-t" aria-label="Discount tiers">
              <thead>
                <tr>{heads.map((h) => <th key={h}>{h}</th>)}<th aria-label="Remove" /></tr>
              </thead>
              <tbody>
                {tiers.map((tier, i) => (
                  <tr key={i}>
                    <td data-l={heads[0]}>{buyField(tier, i)}</td>
                    <td data-l={heads[1]}>{getField(tier, i)}</td>
                    <td data-l={heads[2]}><input className="lo-i" type="text" maxLength={20} value={tier.badge} placeholder="Popular" aria-label={`Tier ${i + 1} badge`} onChange={(e) => updateTier(i, 'badge', e.target.value)} /></td>
                    <td data-l={heads[3]}><input className="lo-i" type="text" maxLength={40} value={tier.subtitle || ''} placeholder="Save more" aria-label={`Tier ${i + 1} subtitle`} onChange={(e) => updateTier(i, 'subtitle', e.target.value)} /></td>
                    <td><button type="button" className="lo-xx" aria-label={`Remove tier ${i + 1}`} disabled={tiers.length <= 1} onClick={() => removeTier(i)}><Icon name="close" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {errors.tiers ? <p className="lo-er qt-e" role="alert">{errors.tiers}</p> : null}
            {tiers.length < 4 ? <Button kind="l" small onClick={addTier}>Add a tier</Button> : null}
          </section>
        ) : null}

        <ul className="ds-l">
          <Fold id="products" icon="cart" tone="cart" name="Products" open={row} onOpen={setRow}
            value={targetMode === 'all' ? 'All products' : products.length === 1 ? (products[0].title || '1 product') : products.length ? `${products.length} products` : 'None picked yet'}>
            <div className="ds-op" role="radiogroup" aria-label="Where it applies">
              <Option name="qt-scope" value="all" checked={targetMode === 'all'} onChange={() => setTargetMode('all')}>All products</Option>
              <Option name="qt-scope" value="products" checked={targetMode === 'products'} onChange={() => setTargetMode('products')}>Picked products</Option>
            </div>
            {targetMode === 'products' ? (
              <Picked label="Products in this offer" list={products} button={products.length ? 'Change products' : 'Pick products'} onPick={chooseProducts}
                removeLabel={(p) => `Remove ${p.title || 'product'}`} onRemove={(p) => setProducts((list) => list.filter((x) => x.id !== p.id))}
                error={errors.products || productError} />
            ) : <p className="ds-q">A product with its own offer uses that offer instead.</p>}
          </Fold>
          <Fold id="who" icon="people" tone="look" name="Who gets it" open={row} onOpen={setRow} value={needsDetails ? 'Shoppers who fill in the popup' : 'Every shopper'}>
            <div className="ds-op" role="radiogroup" aria-label="Who gets the discount">
              <Option name="qt-who" value="all" checked={!needsDetails} onChange={() => setNeedsDetails(false)}>Every shopper</Option>
              <Option name="qt-who" value="popup" checked={needsDetails} onChange={() => setNeedsDetails(true)}>Shoppers who fill in the popup</Option>
            </div>
            {needsDetails && !popupAsks ? (
              <p role="status" className="ds-w">Your popup does not ask for an email or phone yet, so every shopper gets it. <Link href="/admin/popup" className="lo-a">Choose a popup</Link></p>
            ) : null}
          </Fold>

          {enabled ? (<>
            {discountType !== 'bundle' ? (
              <Fold id="rewards" icon="gift" tone="offer" name="Extra rewards" open={row} onOpen={setRow} value={rewards ? upper(perks) : 'None'}>
                <div aria-label="Extra rewards" role="group">
                  {tiers.map((tier, i) => (
                    <div key={i} className="qt-p">
                      <b>Buy {tier.minQty}+</b>
                      <Option type="checkbox" checked={!!tier.freeShipping} aria-label={`Tier ${i + 1} free shipping`} onChange={(e) => updateTier(i, 'freeShipping', e.target.checked)}>Free shipping</Option>
                      {tier.gift && tier.gift.variantId ? (
                        <span className="qt-gi">
                          <span>{tier.gift.title}</span>
                          <button type="button" className="lo-a" onClick={() => chooseGift(i)}>Change</button>
                          <button type="button" className="lo-xx" aria-label={`Remove tier ${i + 1} gift`} onClick={() => updateTier(i, 'gift', null)}><Icon name="close" /></button>
                        </span>
                      ) : <Button kind="l" small aria-label={`Tier ${i + 1} add free gift`} onClick={() => chooseGift(i)}>Add a free gift</Button>}
                    </div>
                  ))}
                </div>
                <p className="ds-q">A gift goes into the cart by itself. One is free at checkout.</p>
                {giftError ? <p className="lo-er" role="alert">{giftError}</p> : null}
              </Fold>
            ) : null}
            {withCart ? (
              <Fold id="cart" icon="checkout" tone="done" name="In the cart" open={row} onOpen={(v) => { setRow(v); if (v) setPlace('cart'); }}
                value={`${(PROGRESS_STYLES.find((p) => p.value === progressStyle) || {}).label}${savingsBanner.enabled ? ', “You saved” banner' : ''}`}>
                <div className="ds-op" role="radiogroup" aria-label="Progress bar">
                  {PROGRESS_STYLES.map((p) => <Option key={p.value} name="qt-progress" aria-label={`Progress template ${p.label}`} checked={progressStyle === p.value} onChange={() => { setProgressStyle(p.value); setPlace('cart'); }}>{p.label}</Option>)}
                </div>
                {colorMode === 'custom' ? <Group plain label="Bar colour"><div className="ds-cs"><Hex label="Progress bar colour hex" pick="Progress bar colour" value={progressColor} onPick={setProgressColor} /></div></Group> : null}
                <div className="ds-sw"><span>Show “You saved” under the progress bar</span><Switch on={savingsBanner.enabled} label="Show “You saved” under the progress bar" onChange={(on) => setBanner({ enabled: on })} /></div>
                {savingsBanner.enabled ? (<>
                  <Field label="Banner text" hint={`{amount} is the money saved, like ${sym}201`} error={errors.banner}>
                    <input className="lo-i" type="text" maxLength={60} aria-label="Banner text" value={savingsBanner.text} onChange={(e) => setBanner({ text: e.target.value })} />
                  </Field>
                  <div className="lo-g">
                    {[['bgColor', 'Banner colour'], ['textColor', 'Text colour']].map(([k, l]) => (
                      <Group plain key={k} label={l}><div className="ds-cs"><Hex label={`${l} hex`} pick={l} value={savingsBanner[k]} onPick={(v) => setBanner({ [k]: v.toUpperCase() })} /></div></Group>
                    ))}
                  </div>
                  <div className="ds-sw"><span>Party popper with confetti when the saving goes up</span><Switch on={savingsBanner.popper} label="Party popper with confetti when the saving goes up" onChange={(on) => setBanner({ popper: on })} /></div>
                </>) : null}
              </Fold>
            ) : null}
            <Fold id="look" icon="colours" tone="back" name="Look" open={row} onOpen={(v) => { setRow(v); if (v) setPlace('page'); }}
              value={`${LAYOUTS.find((l) => l.value === layout).label}, ${colorMode === 'theme' ? 'your store’s colours' : 'your own colours'}`}>
              <Group label="Start from">
                <div className="ds-cs">
                  {STYLE_PRESETS.map((p) => (
                    <button key={p.id} type="button" className="qt-st" aria-label={`Apply style ${p.name}`} onClick={() => applyPreset(p)}><i style={{ background: p.values.accentColor }} />{p.name}</button>
                  ))}
                </div>
              </Group>
              <div className="ds-op" role="radiogroup" aria-label="Layout">
                {LAYOUTS.map((opt) => <Option key={opt.value} name="qt-layout" value={opt.value} checked={layout === opt.value} onChange={() => setLayout(opt.value)}>{opt.label}</Option>)}
              </div>
              <Field label="Heading" error={errors.heading}>
                <input className="lo-i" type="text" maxLength={60} aria-label="Section heading" value={heading} onChange={(e) => { setHeading(e.target.value); setErrors((er) => ({ ...er, heading: undefined })); }} />
              </Field>
              {layout === 'rows' ? (<>
                <div className="lo-g" role="group" aria-label="Rows options">
                  <Field label="Label above the rows"><input className="lo-i" type="text" maxLength={40} value={topLabel} placeholder="Limited time offer" aria-label="Label above the rows" onChange={(e) => setTopLabel(e.target.value)} /></Field>
                  <Field label="Note under the rows"><input className="lo-i" type="text" maxLength={40} value={footerNote} placeholder="Free delivery" aria-label="Note under the rows" onChange={(e) => setFooterNote(e.target.value)} /></Field>
                </div>
                <div className="ds-col">
                  <Option type="checkbox" checked={showSingle} onChange={(e) => setShowSingle(e.target.checked)}>Show a “1 item, standard price” row first</Option>
                  <Option type="checkbox" checked={showCompareAt} onChange={(e) => setShowCompareAt(e.target.checked)}>Show the original price crossed out</Option>
                  <Option type="checkbox" checked={showTotal} onChange={(e) => setShowTotal(e.target.checked)}>Show the total under the rows</Option>
                </div>
              </>) : null}
              <div className="ds-op" role="radiogroup" aria-label="Colours">
                <Option name="colorMode" aria-label="Match my store's colours" checked={colorMode === 'theme'} onChange={() => setColorMode('theme')}>
                  Match my store’s colours{ACCENT_RE.test(themeColor || '') ? <i className="qt-sw" style={{ background: themeColor }} /> : null}
                </Option>
                <Option name="colorMode" aria-label="Choose my own colours" checked={colorMode === 'custom'} onChange={() => setColorMode('custom')}>Choose my own colours</Option>
              </div>
              {colorMode === 'custom' ? (
                <Group label="Accent colour">
                  <div className="ds-cs">
                    <span className="lo-ix ds-hx">
                      <input type="color" aria-label="Accent colour picker" value={accent} onChange={(e) => { setAccentColor(e.target.value); setErrors((er) => ({ ...er, accentColor: undefined })); }} />
                      <input className="lo-i" type="text" aria-label="Accent colour hex" maxLength={7} value={accentColor} onChange={(e) => { setAccentColor(e.target.value); setErrors((er) => ({ ...er, accentColor: undefined })); }} />
                    </span>
                  </div>
                  {errors.accentColor ? <small className="lo-er" role="alert">{errors.accentColor}</small> : null}
                </Group>
              ) : null}
              <div className="ds-sw">
                <span>Show only this box on the product page<small>Hides your theme’s Add to cart, quantity and Buy it now. The box has its own button.</small></span>
                <Switch on={ownButton} label="Show only this box on the product page" onChange={setOwnButton} />
              </div>
            </Fold>
            <Fold id="options" icon="sliders" tone="look" name="Colour and size for each item" label="Let shoppers choose colour and size for each item" open={row} onOpen={setRow}
              value={variantPicker ? 'Item 1 Red / M, item 2 Blue / L' : ''} on={variantPicker} onSwitch={setVariantPicker} />
            <Fold id="combine" icon="price" tone="done" name="Other discounts" open={row} onOpen={setRow} value={combined.length ? `Also with ${combined.join(', ')}` : 'Not combined'}>
              <div className="ds-col" role="group" aria-label="Combinations">
                {COMBINE_OPTIONS.map((opt) => (
                  <Option key={opt.key} type="checkbox" aria-label={opt.label} checked={combinesWith[opt.key]} hint={opt.example} onChange={(e) => setCombinesWith((c) => ({ ...c, [opt.key]: e.target.checked }))}>{opt.label}</Option>
                ))}
              </div>
              <p className="ds-q">Not ticked: shoppers get whichever discount saves them more. Shopify also asks for “Combinations” on the other discount.</p>
            </Fold>
            <Fold id="page" icon="out" tone="back" name="Add to product page" open={row} onOpen={setRow} value="Once, in your theme">
              <div className="ds-sw ds-ad">
                <span>Your theme editor opens with the Quantity Tiers block added.<small>Drag it under the price and size picker, then save there. Already added? It is under Apps in the product page sections.</small></span>
                {blockUrl ? <Button kind="l" small href={blockUrl}>Add to product page</Button> : null}
              </div>
            </Fold>
          </>) : <li className="ds-q qt-of">Off: shoppers do not see this offer. Turn on to set it up.</li>}
        </ul>
      </div>

      <Foot stick>
        <Button kind="l" onClick={onBack || discard} disabled={saving}>Back</Button>
        <div className="qt-s" data-testid={dirty || saving || syncStatus ? 'tiers-savebar' : undefined} role={dirty || saving ? 'region' : 'status'} aria-label={dirty || saving ? 'Unsaved changes' : undefined}>
          {dirty && syncStatus === 'failed' ? <span className="lo-er" role="alert">{syncError}</span>
            : !dirty && !saving && syncStatus === 'synced' ? <span>Saved</span> : null}
          {offerId && dirty ? <Button kind="l" onClick={discard} disabled={saving}>Discard</Button> : null}
          {dirty || saving ? <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button> : null}
        </div>
      </Foot>

      {embedPrompt ? (
        <Window title="Your offer is on. One last step." onClose={() => setEmbedPrompt(false)} footer={<>
          <Button kind="l" onClick={() => setEmbedPrompt(false)}>I saved it</Button>
          <Button href={activateEmbedUrl(shopDomain)}>Open theme editor</Button>
        </>}>
          <div data-testid="embed-overlay">
            <div className="qt-em" aria-hidden="true"><span>Theme editor</span><b>Save</b></div>
            <p>Your theme editor opens with our app already turned on. Press <b>Save</b> at its top right, and shoppers see the offer and the cart panel.</p>
          </div>
        </Window>
      ) : null}
    </Page>
  );
}

const CSS = `
.qt{padding-bottom:16px}.qt-n{max-width:420px}
.qt>.ds-l{padding-top:8px;border-top:1px solid #EFEDE9}
.qt-k{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.qt-fr{display:grid;gap:8px;margin-top:18px}
.qt-t{width:100%;margin:16px 0 12px;border-collapse:separate;border-spacing:0}.qt-t th{padding:0 8px 6px 0;text-align:left;font-size:13.5px;font-weight:400;color:#6B6560;white-space:nowrap}.qt-t td{padding:0 8px 8px 0}.qt-t th:last-child,.qt-t td:last-child{width:34px;padding-right:0}.qt-t td:nth-child(1){width:88px}.qt-t td:nth-child(2){width:120px}.qt-t .lo-xx:disabled{opacity:.3}.qt-t .lo-i{padding:0 10px}.qt-t .lo-ix>.lo-i{height:38px;padding-right:6px}.qt-t .lo-ix>span:first-child+.lo-i{padding-left:6px}
.qt-of{padding:14px 12px}
.qt-e{margin:0 0 12px}
.qt-p{display:flex;align-items:center;gap:12px 22px;min-height:46px}.qt-p+.qt-p{border-top:1px solid #EFEDE9}.qt-p>b{flex:0 0 58px;font-weight:550;color:#0B0B12;white-space:nowrap}.qt-p>.lo-btn,.qt-gi{margin-left:auto}.qt-gi{display:flex;align-items:center;gap:10px;min-width:0}.qt-gi>span{min-width:0;color:#0B0B12;font-weight:550;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.qt-st{display:inline-flex;align-items:center;gap:8px;height:34px;padding:0 14px 0 10px;border-radius:99px;font-weight:500;color:#0B0B12;box-shadow:inset 0 0 0 1px #D6D3CE;white-space:nowrap}.qt-st:hover{background:#F4F3F0}.qt-st i,.qt-sw{width:14px;height:14px;border-radius:50%}.qt-sw{display:inline-block;margin-left:8px;vertical-align:-2px;box-shadow:inset 0 0 0 1px rgba(28,25,23,.16)}
.qt-s{display:flex;align-items:center;gap:12px;min-width:0;font-weight:550}
.qt-ct{padding:16px 18px 22px}.qt-ct h4{margin:0 0 4px;font-size:16px;line-height:22px;font-weight:600;color:#0B0B12}.qt-ln{display:flex;align-items:center;gap:12px;margin-top:18px;padding-top:16px;border-top:1px solid #EFEDE9}.qt-ln>span{display:grid;place-items:center;width:56px;height:56px;border-radius:10px;background:#F1F0ED;color:#B9B5AF}.qt-ln p{flex:1;font-weight:550;color:#0B0B12}
.qt-em{display:flex;align-items:center;justify-content:space-between;height:46px;margin-bottom:14px;padding:0 10px 0 16px;border-radius:12px;background:#F4F3F0;color:#6B6560}.qt-em b{padding:0 14px;border-radius:8px;background:#0B0B12;color:#fff;font-size:13px;line-height:28px;font-weight:600}
@media (max-width:759px){
.qt-k{gap:8px}.qt-k .lo-rd.is-box{padding:11px 10px;gap:8px}
.qt-t thead{display:none}.qt-t,.qt-t tbody{display:block}.qt-t tr{display:grid;grid-template-columns:1fr 1fr 34px;gap:10px 8px;padding:12px 0}.qt-t tr+tr{border-top:1px solid #EFEDE9}.qt-t td,.qt-t td:nth-child(n){width:auto;padding:0}.qt-t td[data-l]::before{content:attr(data-l);display:block;margin-bottom:4px;font-size:13px;line-height:18px;color:#6B6560}.qt-t td:nth-child(5){grid-column:3;grid-row:1;display:grid;align-items:end;padding-bottom:4px}.qt-t td:nth-child(4){grid-column:2/4}
.qt-p{flex-wrap:wrap;padding:8px 0}.ds-ad{flex-wrap:wrap}
}
`;
