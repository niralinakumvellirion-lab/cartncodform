'use client';

import { useState } from 'react';
import {
  Card, BlockStack, InlineStack, InlineGrid, Text, TextField, ChoiceList, Button, Banner, Thumbnail, Box, Divider,
} from '@shopify/polaris';
import { apiSend } from '../../../lib/api';
import { useCurrency, currencySymbol, money } from '../components/money';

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

const PLACEHOLDER_IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><rect width="20" height="20" fill="#F1F1F1"/></svg>'
);

/**
 * Price editor (Phase 88): the seller chooses all products or picks some, types one price, and every
 * variant of those products gets it in Shopify. Compare-at price is optional.
 */
export default function PriceEditor({ shopDomain }) {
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

  return (
    <BlockStack gap="400">
      {result && result.needsPermission && (
        <Banner tone="warning" title="Approve permission to edit prices" onDismiss={() => setResult(null)}>
          <BlockStack gap="200">
            <Text as="p">
              To change prices, the app needs permission to edit your products. Approve it once, then apply the price again.
              {result.updatedProducts > 0 ? ` ${result.updatedProducts} product${result.updatedProducts === 1 ? ' was' : 's were'} already updated.` : ''}
            </Text>
            <InlineStack>
              <Button variant="primary" loading={approving} onClick={approvePermission}>Approve permission</Button>
            </InlineStack>
          </BlockStack>
        </Banner>
      )}
      {result && !result.needsPermission && (
        <Banner tone={failed.length || !result.updatedProducts ? 'warning' : 'success'} onDismiss={() => setResult(null)}
          title={result.updatedProducts > 0
            ? `Price updated on ${result.updatedProducts} product${result.updatedProducts === 1 ? '' : 's'} (${result.updatedVariants} variant${result.updatedVariants === 1 ? '' : 's'})`
            : 'No prices were changed'}>
          {failed.length > 0 && (
            <BlockStack gap="100">
              {failed.map((r) => <Text key={r.productId || r.title} as="p">{r.title || `Product ${r.productId}`}: {r.error}</Text>)}
            </BlockStack>
          )}
        </Banner>
      )}
      {error && <Banner tone="critical" onDismiss={() => setError('')}>{error}</Banner>}

      <Card>
        <BlockStack gap="400">
          <BlockStack gap="100">
            <Text as="h2" variant="headingMd">Products</Text>
            <Text as="p" tone="subdued">Every size and colour of these products gets the same price.</Text>
          </BlockStack>
          <ChoiceList
            title="Apply to"
            titleHidden
            choices={[
              { label: 'All products', value: 'all', helpText: 'Every product in your store.' },
              { label: 'Specific products', value: 'picked', helpText: `Pick up to ${MAX_PRICE_PRODUCTS} products.` },
            ]}
            selected={[scope]}
            onChange={(v) => { setScope(v[0]); setResult(null); }}
          />
          {!all && (
            <BlockStack gap="300">
              {products.length > 0 && (
                <Box borderColor="border" borderWidth="025" borderRadius="200">
                  {products.map((p, i) => (
                    <div key={p.id}>
                      {i > 0 && <Divider />}
                      <Box padding="300">
                        <InlineStack gap="300" blockAlign="center" wrap={false}>
                          <Thumbnail source={p.image || PLACEHOLDER_IMG} alt="" size="small" />
                          <Box width="100%">
                            <BlockStack gap="050">
                              <Text as="span" variant="bodyMd" fontWeight="semibold" truncate>{p.title || `Product ${p.id}`}</Text>
                              <Text as="span" variant="bodySm" tone="subdued">
                                {p.variants} variant{p.variants === 1 ? '' : 's'}{p.prices ? ` · ${priceRange(p)}` : ''}
                              </Text>
                            </BlockStack>
                          </Box>
                          <Button variant="plain" tone="critical" accessibilityLabel={`Remove ${p.title || 'product'}`}
                            onClick={() => setProducts((l) => l.filter((x) => x.id !== p.id))}>Remove</Button>
                        </InlineStack>
                      </Box>
                    </div>
                  ))}
                </Box>
              )}
              <InlineStack>
                <Button onClick={pick}>{products.length ? 'Change products' : 'Pick products'}</Button>
              </InlineStack>
            </BlockStack>
          )}
        </BlockStack>
      </Card>

      <Card>
        <BlockStack gap="400">
          <BlockStack gap="100">
            <Text as="h2" variant="headingMd">New price</Text>
            <Text as="p" tone="subdued">Type the price once. It is set on all the products above.</Text>
          </BlockStack>
          <InlineGrid columns={{ xs: 1, sm: 2 }} gap="400">
            <TextField
              label="Price"
              type="number"
              min={0}
              step={0.01}
              inputMode="decimal"
              prefix={sym}
              placeholder="499"
              value={price}
              onChange={(v) => { setPrice(v); setResult(null); }}
              error={priceError() || undefined}
              autoComplete="off"
            />
            <TextField
              label="Compare-at price (optional)"
              type="number"
              min={0}
              step={0.01}
              inputMode="decimal"
              prefix={sym}
              placeholder="999"
              value={compareAt}
              onChange={(v) => { setCompareAt(v); setResult(null); }}
              error={compareError() || undefined}
              helpText="The crossed-out price. Empty keeps it, 0 removes it."
              autoComplete="off"
            />
          </InlineGrid>
        </BlockStack>
      </Card>

      {confirm ? (
        <Banner tone="warning" title={`Change the price of ${what}?`}>
          <BlockStack gap="300">
            <Text as="p">
              They all get the price {fmt(Number(price))}
              {String(compareAt).trim() !== '' ? (Number(compareAt) === 0 ? ' with no compare-at price' : ` with compare-at ${fmt(Number(compareAt))}`) : ''}.
              Prices change in your store right away.
            </Text>
            <InlineStack gap="200">
              <Button variant="primary" onClick={apply}>Yes, change prices</Button>
              <Button onClick={() => setConfirm(false)}>Cancel</Button>
            </InlineStack>
          </BlockStack>
        </Banner>
      ) : (
        <InlineStack align="space-between" blockAlign="center">
          <Text as="p" tone="subdued">{all ? 'All products in your store' : products.length ? what : 'No products picked yet'}</Text>
          <Button variant="primary" disabled={!ready} loading={saving} onClick={() => setConfirm(true)}>Apply price</Button>
        </InlineStack>
      )}
    </BlockStack>
  );
}
