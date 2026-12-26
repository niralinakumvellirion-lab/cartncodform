'use client';

import { useState } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { apiSend } from '../../../lib/api';
import { useCurrency, currencySymbol, money } from '../components/money';
import { Button, Field, Foot, Icon, Note, Option, Page, Section, Side, Window } from '../look';
import { PARTS_CSS, Shop } from './discountParts';

export const MAX_PRICE_PRODUCTS = 100;

/** Picked products (Shopify's resource picker) → [{ id, title, image, variants, prices: [min, max] }]. */
export function pickedProducts(picked) {
  const out = [];
  for (const p of Array.isArray(picked) ? picked : []) {
    const m = /(\d+)$/.exec(String((p && p.id) || ''));
    if (!m || out.some((x) => x.id === m[1])) continue;
    const prices = (p.variants || []).map((v) => Number(v && v.price)).filter((n) => Number.isFinite(n));
    const img = (p.images && p.images[0] && (p.images[0].originalSrc || p.images[0].url)) || '';
    out.push({
      id: m[1],
      title: String(p.title || '').slice(0, 80),
      image: /^https:\/\//.test(img) ? img : '',
      variants: (p.variants || []).length,
      prices: prices.length ? [Math.min(...prices), Math.max(...prices)] : null,
    });
  }
  return out.slice(0, MAX_PRICE_PRODUCTS);
}

/**
 * Price editor (Phase 88): the seller chooses all products or picks some, types one price, and every
 * variant of those products gets it in Shopify. Compare-at price is optional. The last tab of Discounts.
 * Props: shopDomain, frame (the page's title and tabs)
 */
export default function PriceEditor({ shopDomain, frame }) {
  const currency = useCurrency();
  const sym = currencySymbol(currency);
  const fmt = (n) => money(n, currency);

  const [scope, setScope] = useState('picked'); // 'picked' | 'all'
  const [products, setProducts] = useState([]);
  const [price, setPrice] = useState('');
  const [compareAt, setCompareAt] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [approving, setApproving] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const all = scope === 'all';

  async function pick() {
    setError('');
    try {
      if (typeof window === 'undefined' || !window.shopify || !window.shopify.resourcePicker) {
        setError('The product picker opens inside Shopify admin only.');
        return;
      }
      const picked = await window.shopify.resourcePicker({
        type: 'product',
        action: 'select',
        multiple: MAX_PRICE_PRODUCTS,
        selectionIds: products.map((p) => ({ id: `gid://shopify/Product/${p.id}` })),
      });
      if (picked) { setProducts(pickedProducts(picked)); setResult(null); }
    } catch (e) {
      setError('Could not open the product picker. Please try again.');
    }
  }

  function priceError() {
    if (String(price).trim() === '') return '';
    const p = Number(price);
    return !Number.isFinite(p) || p <= 0 ? 'Type a price more than 0' : '';
  }
  function compareError() {
    if (String(compareAt).trim() === '') return '';
    const c = Number(compareAt);
    if (!Number.isFinite(c) || c < 0) return 'Type a number';
    if (c !== 0 && Number(price) > 0 && c <= Number(price)) return 'Must be more than the price, or 0 to remove it';
    return '';
  }
  const ready = (all || products.length > 0) && String(price).trim() !== '' && !priceError() && !compareError();

  async function apply() {
    setConfirm(false);
    setSaving(true);
    setError('');
    setResult(null);
    try {
      const body = all ? { allProducts: true, price: Number(price) } : { productIds: products.map((p) => p.id), price: Number(price) };
      if (String(compareAt).trim() !== '') body.compareAtPrice = Number(compareAt);
      const res = await apiSend(`/api/price-editor/${shopDomain}`, 'POST', body);
      setResult(res);
      const okIds = new Set((res.results || []).filter((r) => !r.error).map((r) => r.productId));
      setProducts((list) => list.map((p) => (okIds.has(p.id) ? { ...p, prices: [Number(price), Number(price)] } : p)));
    } catch (e) {
      setError(e.message || 'Could not update prices. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  const variantCount = products.reduce((n, p) => n + (p.variants || 1), 0);
  const failed = result ? (result.results || []).filter((r) => r.error) : [];
  const what = all
    ? 'every product in your store'
    : `${products.length} product${products.length === 1 ? '' : 's'} (${variantCount} variant${variantCount === 1 ? '' : 's'})`;
  const priceRange = (p) => (!p.prices ? '' : p.prices[0] === p.prices[1] ? fmt(p.prices[0]) : `${fmt(p.prices[0])} – ${fmt(p.prices[1])}`);

  // The store's token predates write_products: get a fresh token from this session, inside the app.
  // (Managed install: Shopify asks the merchant to approve new permissions when the app opens.)
  async function approvePermission() {
    setApproving(true);
    try {
      await apiSend(`/api/auth/${shopDomain}/reconnect`, 'POST', {});
      setResult(null);
      setError('');
    } catch {
      setError('Could not refresh the permission. Close the app, open it again from Apps, and try once more.');
    } finally {
      setApproving(false);
    }
  }

  const s = (n) => (n === 1 ? '' : 's');
  const done = result && !result.needsPermission;
  const first = all ? null : products[0];
  const now = Number(price) > 0 ? Number(price) : first && first.prices ? first.prices[0] : 499;
  const was = Number(compareAt) > now ? Number(compareAt) : 0;
  const amount = (label, value, set, placeholder, err, hint) => (
    <Field label={label} error={err} hint={hint}>
      <span className="lo-ix"><span>{sym}</span>
        <input className="lo-i" type="number" min={0} step={0.01} inputMode="decimal" autoComplete="off" aria-label={label} aria-invalid={!!err} placeholder={placeholder}
          value={value} onChange={(e) => { set(e.target.value); setResult(null); }} />
      </span>
    </Field>
  );

  return (
    <Page
      title="Discounts"
      {...frame}
      note={<>
        {result && result.needsPermission ? (
          <Note bad onClose={() => setResult(null)} action={<Button small disabled={approving} onClick={approvePermission}>Approve permission</Button>}>
            <b>The app needs your permission to change prices.</b> Approve it once, then apply the price again.
            {result.updatedProducts > 0 ? ` ${result.updatedProducts} product${result.updatedProducts === 1 ? ' was' : 's were'} already updated.` : ''}
          </Note>
        ) : null}
        {done ? (
          <Note bad={failed.length > 0 || !result.updatedProducts} onClose={() => setResult(null)}>
            <b>{result.updatedProducts > 0
              ? `Price updated on ${result.updatedProducts} product${s(result.updatedProducts)} (${result.updatedVariants} variant${s(result.updatedVariants)})`
              : 'No prices were changed'}</b>
            {failed.map((r) => <span key={r.productId || r.title} className="pe-x">{r.title || `Product ${r.productId}`}: {r.error}</span>)}
          </Note>
        ) : null}
        {error ? <Note bad onClose={() => setError('')}>{error}</Note> : null}
      </>}
      side={(
        <Side auto>
          <Shop store={String(shopDomain || '').split('.')[0]} photo={first && first.image}>
            <div className="ds-nm">{(first && first.title) || 'Example product'}
              <span className="pe-n"><b>{fmt(now)}</b>{was ? <s>{fmt(was)}</s> : null}</span>
            </div>
            <div className="ds-by">Add to cart</div>
          </Shop>
        </Side>
      )}
    >
      <InlineStyle css={PARTS_CSS + CSS} />
      <Section title="Products">
        <div className="ds-op" role="radiogroup" aria-label="Apply to">
          <Option name="pe-scope" value="picked" checked={!all} onChange={() => { setScope('picked'); setResult(null); }}>Picked products</Option>
          <Option name="pe-scope" value="all" checked={all} onChange={() => { setScope('all'); setResult(null); }}>All products</Option>
        </div>
        {all ? null : (
          <div className="pe-l">
            {products.length ? (
              <ul>
                {products.map((p) => (
                  <li key={p.id} className="lo-rw">
                    <span className="lo-sq">{p.image ? <img src={p.image} alt="" /> : <Icon name="cart" />}</span>
                    <span className="lo-nm">{p.title || `Product ${p.id}`}</span>
                    <span className="lo-co pe-v">{p.variants} variant{s(p.variants)}</span>
                    <span className="lo-vl">{priceRange(p)}</span>
                    <button type="button" className="lo-xx" aria-label={`Remove ${p.title || 'product'}`} onClick={() => setProducts((l) => l.filter((x) => x.id !== p.id))}><Icon name="close" /></button>
                  </li>
                ))}
              </ul>
            ) : null}
            <Button kind="l" small onClick={pick}>{products.length ? 'Change products' : 'Pick products'}</Button>
          </div>
        )}
      </Section>
      <Section title="New price">
        <div className="lo-g pe-g">
          {amount('Price', price, setPrice, '499', priceError(), 'For every size and colour')}
          {amount('Compare-at price (optional)', compareAt, setCompareAt, '999', compareError(), 'The crossed-out price. Empty keeps it, 0 removes it.')}
        </div>
      </Section>
      <Foot stick><Button disabled={!ready || saving} onClick={() => setConfirm(true)}>{saving ? 'Changing prices…' : 'Apply price'}</Button></Foot>

      {confirm ? (
        <Window title={`Change the price of ${what}?`} onClose={() => setConfirm(false)} footer={<>
          <Button kind="l" onClick={() => setConfirm(false)}>Cancel</Button>
          <Button onClick={apply}>Yes, change prices</Button>
        </>}>
          <p>
            They all get the price <b>{fmt(Number(price))}</b>
            {String(compareAt).trim() !== '' ? (Number(compareAt) === 0 ? ' with no compare-at price' : ` with compare-at ${fmt(Number(compareAt))}`) : ''}.
            Prices change in your store right away.
          </p>
        </Window>
      ) : null}
    </Page>
  );
}

const CSS = `
.pe-l{margin-top:12px}.pe-l ul{margin:0 -12px 10px}.pe-l .lo-rw{padding-right:12px}.pe-g{max-width:560px}
.pe-n{display:flex!important;align-items:baseline;gap:10px;margin-top:2px}.pe-n b{font-weight:600;font-size:18px;line-height:26px;color:#0B0B12}.pe-n s{color:#78716C}
.pe-x{display:block}
@media (max-width:759px){.pe-v{display:none}}
`;
