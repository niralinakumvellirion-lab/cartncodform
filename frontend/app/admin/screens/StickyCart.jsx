'use client';

/**
 * Phase 95 — Sticky add to cart: settings screen (Polaris + App Bridge save bar).
 * The bar shows on product pages once the theme's own button scrolls away. Rules live in the backend
 * (utils/stickyCart.js); this screen fetches, edits and renders.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Page, Layout, Card, BlockStack, InlineStack, InlineGrid, Text, Badge, Button, ButtonGroup, Banner,
  ChoiceList, Checkbox, Select, TextField, RangeSlider, Box, Divider, SkeletonBodyText,
} from '@shopify/polaris';
import { SaveBar } from '@shopify/app-bridge-react';
import { useStoreProduct } from '../../../lib/storeProduct';
import { apiGet, apiSend } from '../../../lib/api';
import { activateEmbedUrl } from '../../../lib/themeEditor';
import CORE from '../../../lib/stickyCartCore';
import StickyCartPreview from './StickyCartPreview';

const SAVE_BAR_ID = 'sticky-cart-save-bar';

export const STYLE_OPTIONS = [
  { value: 'solid', label: 'Solid' },
  { value: 'gradient', label: 'Gradient' },
  { value: 'glow', label: 'Glow' },
  { value: 'raised', label: '3D raised' },
  { value: 'outline', label: 'Outline' },
];

/** Ready-made looks: one click sets style, shape, bar and effects together. */
export const PRESETS = [
  { id: 'classic', label: 'Classic', values: { buttonStyle: 'solid', buttonShape: 'rounded', barTheme: 'light', shine: false, attention: 'none' } },
  { id: 'shine', label: 'Shiny pill', values: { buttonStyle: 'solid', buttonShape: 'pill', barTheme: 'light', shine: true, shineSpeed: 'normal', attention: 'none' } },
  { id: 'bold', label: 'Bold gradient', values: { buttonStyle: 'gradient', buttonShape: 'pill', barTheme: 'glass', shine: true, shineSpeed: 'fast', attention: 'pulse' } },
  { id: 'glow', label: 'Glow', values: { buttonStyle: 'glow', buttonShape: 'pill', barTheme: 'dark', shine: true, shineSpeed: 'slow', attention: 'none' } },
  { id: 'pop', label: '3D pop', values: { buttonStyle: 'raised', buttonShape: 'rounded', barTheme: 'tint', shine: false, attention: 'bounce' } },
  { id: 'minimal', label: 'Minimal', values: { buttonStyle: 'outline', buttonShape: 'square', barTheme: 'light', shine: false, attention: 'none' } },
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function sameSettings(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Small clickable tile that shows a button look, drawn with the shared core. */
function StyleTile({ label, selected, onClick, settings, themeColor }) {
  const html = `<button type="button" tabindex="-1" class="${CORE.buttonClass(settings)}" style="min-width:0;width:100%;min-height:38px;font-size:13px;padding:0 10px;pointer-events:none"><span>Add to cart</span></button>`;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      style={{
        all: 'unset', cursor: 'pointer', display: 'block', boxSizing: 'border-box', borderRadius: 12, padding: 10,
        background: settings.barTheme === 'dark' ? '#121212' : '#F7F7F7',
        boxShadow: selected ? '0 0 0 2px #005BD3' : '0 0 0 1px #E3E3E3',
      }}
    >
      <div className="ccfsa" style={{ position: 'static', transform: 'none', opacity: 1, background: 'transparent', boxShadow: 'none', border: 0 }} dangerouslySetInnerHTML={{ __html: html }} />
      <div style={{ marginTop: 8, textAlign: 'center', fontSize: 12, fontWeight: 600, color: settings.barTheme === 'dark' ? '#fff' : '#303030' }}>{label}</div>
    </button>
  );
}

function ColorField({ label, value, onChange, error, helpText }) {
  const ok = HEX_RE.test(value || '');
  return (
    <TextField
      label={label}
      value={value}
      onChange={onChange}
      autoComplete="off"
      error={error}
      helpText={helpText}
      prefix={<span style={{ display: 'inline-block', width: 16, height: 16, borderRadius: 4, background: ok ? value : 'transparent', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.2)' }} />}
      connectedRight={
        <input
          type="color"
          aria-label={`${label} picker`}
          value={ok ? value : '#000000'}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          style={{ width: 40, height: 36, padding: 2, border: '1px solid #8A8A8A', borderRadius: 8, background: '#fff', cursor: 'pointer' }}
        />
      }
    />
  );
}

export default function StickyCart({ shop }) {
  const storeProduct = useStoreProduct(shop);
  const [saved, setSaved] = useState(null);
  const [s, setS] = useState(null);
  const [themeColor, setThemeColor] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null); // { message, field }
  const [toast, setToast] = useState('');
  const [device, setDevice] = useState('mobile');
  const [soldOut, setSoldOut] = useState(false);

  useEffect(() => {
    if (!shop) return;
    apiGet(`/api/sticky-cart/${shop}/config`)
      .then((d) => { setSaved(d.settings); setS(d.settings); setThemeColor(d.themeColor || ''); })
      .catch(() => setLoadError('Could not load the sticky add to cart settings. Reload the page to try again.'));
  }, [shop]);

  const dirty = !!s && !!saved && !sameSettings(s, saved);
  const set = useCallback((patch) => { setS((prev) => ({ ...prev, ...patch })); setError(null); setToast(''); }, []);

  const save = useCallback(async (override) => {
    const body = override || s;
    setSaving(true);
    setError(null);
    try {
      const d = await apiSend(`/api/sticky-cart/${shop}/config`, 'PUT', { settings: body });
      setSaved(d.settings);
      setS(d.settings);
      setThemeColor(d.themeColor || '');
      setToast(d.settings.enabled ? 'Saved. The sticky bar is live on your product pages.' : 'Saved.');
    } catch (e) {
      setError({ message: (e && e.message) || 'Could not save. Try again.', field: e && e.field });
    } finally {
      setSaving(false);
    }
  }, [s, shop]);

  const discard = useCallback(() => { setS(saved); setError(null); }, [saved]);

  const errorFor = (field) => (error && error.field === field ? error.message : undefined);
  const activePreset = useMemo(() => {
    if (!s) return '';
    const p = PRESETS.find((x) => Object.keys(x.values).every((k) => s[k] === x.values[k]));
    return p ? p.id : '';
  }, [s]);

  if (loadError) {
    return (
      <Page title="Sticky add to cart">
        <Banner tone="critical">{loadError}</Banner>
      </Page>
    );
  }
  if (!s) {
    return (
      <Page title="Sticky add to cart">
        <Layout><Layout.Section><Card><SkeletonBodyText lines={8} /></Card></Layout.Section></Layout>
      </Page>
    );
  }

  const shopColorKnown = HEX_RE.test(themeColor || '');

  return (
    <Page
      title="Sticky add to cart"
      subtitle="Keep Add to cart on screen while shoppers scroll a product page, on phones and computers."
      titleMetadata={s.enabled ? <Badge tone="success">On</Badge> : <Badge>Off</Badge>}
    >
      <SaveBar id={SAVE_BAR_ID} open={dirty}>
        <button variant="primary" onClick={() => save()} loading={saving ? '' : undefined} disabled={saving}>Save</button>
        <button onClick={discard} disabled={saving}>Discard</button>
      </SaveBar>

      <BlockStack gap="400">
        {error ? <Banner tone="critical" onDismiss={() => setError(null)}>{error.message}</Banner> : null}
        {toast ? <Banner tone="success" onDismiss={() => setToast('')}>{toast}</Banner> : null}

        <Layout>
          {/* Live preview first (left on wide screens), and it stays on screen while the settings scroll. */}
          <Layout.Section variant="oneThird">
            <div style={{ position: 'sticky', top: 16 }}>
              <Card>
                <BlockStack gap="300">
                  <InlineStack align="space-between" blockAlign="center">
                    <Text as="h2" variant="headingMd">Live preview</Text>
                    <ButtonGroup variant="segmented">
                      <Button pressed={device === 'mobile'} onClick={() => setDevice('mobile')}>Mobile</Button>
                      <Button pressed={device === 'desktop'} onClick={() => setDevice('desktop')}>Desktop</Button>
                    </ButtonGroup>
                  </InlineStack>
                  <StickyCartPreview settings={s} themeColor={themeColor} device={device} soldOut={soldOut} product={storeProduct} />
                  <Checkbox label="Show it sold out" checked={soldOut} onChange={setSoldOut} />
                  <Text as="p" variant="bodySm" tone="subdued">
                    {storeProduct ? 'One of your products. On your store the bar uses each product\u2019s own photo, price and sizes.' : 'Sample product. On your store the bar uses each product\u2019s own photo, price and sizes.'}
                    {s.devices === 'mobile' && device === 'desktop' ? ' This bar is set to show on phones only.' : ''}
                    {s.devices === 'desktop' && device === 'mobile' ? ' This bar is set to show on computers only.' : ''}
                  </Text>
                </BlockStack>
              </Card>
            </div>
          </Layout.Section>

          <Layout.Section>
            <BlockStack gap="400">
              {/* Status */}
              <Card>
                <BlockStack gap="300">
                  <InlineStack align="space-between" blockAlign="center" gap="300">
                    <BlockStack gap="100">
                      <Text as="h2" variant="headingMd">Sticky add to cart is {s.enabled ? 'on' : 'off'}</Text>
                      <Text as="p" tone="subdued">
                        {s.enabled ? 'Shoppers see the bar on every product page.' : 'Turn it on to show the bar on every product page.'}
                      </Text>
                    </BlockStack>
                    <Button
                      variant={s.enabled ? 'secondary' : 'primary'}
                      loading={saving}
                      onClick={() => save({ ...s, enabled: !s.enabled })}
                    >
                      {s.enabled ? 'Turn off' : 'Turn on'}
                    </Button>
                  </InlineStack>
                  <Banner tone="info">
                    The bar needs the ShopiReachBoost app embed switched on in your theme.{' '}
                    <Button variant="plain" url={activateEmbedUrl(shop)} target="_blank">Check the app embed</Button>
                  </Banner>
                </BlockStack>
              </Card>

              {/* Looks */}
              <Card>
                <BlockStack gap="400">
                  <BlockStack gap="100">
                    <Text as="h2" variant="headingMd">Ready-made looks</Text>
                    <Text as="p" tone="subdued">Pick one to start, then change anything below.</Text>
                  </BlockStack>
                  <InlineGrid columns={{ xs: 2, md: 3 }} gap="300">
                    {PRESETS.map((p) => (
                      <StyleTile
                        key={p.id}
                        label={p.label}
                        selected={activePreset === p.id}
                        onClick={() => set(p.values)}
                        settings={{ ...s, ...p.values }}
                        themeColor={themeColor}
                      />
                    ))}
                  </InlineGrid>
                </BlockStack>
              </Card>

              {/* Button design */}
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">Button design</Text>
                  <BlockStack gap="200">
                    <Text as="p" fontWeight="medium">Style</Text>
                    <InlineGrid columns={{ xs: 2, md: 5 }} gap="200">
                      {STYLE_OPTIONS.map((o) => (
                        <StyleTile
                          key={o.value}
                          label={o.label}
                          selected={s.buttonStyle === o.value}
                          onClick={() => set({ buttonStyle: o.value })}
                          settings={{ ...s, buttonStyle: o.value, attention: 'none' }}
                          themeColor={themeColor}
                        />
                      ))}
                    </InlineGrid>
                  </BlockStack>
                  <InlineGrid columns={{ xs: 1, md: 2 }} gap="400">
                    <BlockStack gap="200">
                      <Text as="p" fontWeight="medium">Shape</Text>
                      <ButtonGroup variant="segmented">
                        {[['pill', 'Pill'], ['rounded', 'Rounded'], ['square', 'Square']].map(([v, l]) => (
                          <Button key={v} pressed={s.buttonShape === v} onClick={() => set({ buttonShape: v })}>{l}</Button>
                        ))}
                      </ButtonGroup>
                    </BlockStack>
                    <Select
                      label="Bar background"
                      options={[
                        { label: 'White', value: 'light' },
                        { label: 'Dark', value: 'dark' },
                        { label: 'Frosted glass', value: 'glass' },
                        { label: 'Soft tint of the button colour', value: 'tint' },
                      ]}
                      value={s.barTheme}
                      onChange={(v) => set({ barTheme: v })}
                    />
                  </InlineGrid>
                  <Checkbox label="Show a cart icon on the button" checked={s.showIcon} onChange={(v) => set({ showIcon: v })} />
                </BlockStack>
              </Card>

              {/* Effects */}
              <Card>
                <BlockStack gap="400">
                  <BlockStack gap="100">
                    <Text as="h2" variant="headingMd">Effects</Text>
                    <Text as="p" tone="subdued">Gentle movement draws the eye to the button. Shoppers who turn off motion on their phone see no movement.</Text>
                  </BlockStack>
                  <Checkbox
                    label="Shine"
                    helpText="A light sweeps across the button every few seconds."
                    checked={s.shine}
                    onChange={(v) => set({ shine: v })}
                  />
                  {s.shine ? (
                    <Box paddingInlineStart="600">
                      <Select
                        label="Shine speed"
                        options={[{ label: 'Slow', value: 'slow' }, { label: 'Normal', value: 'normal' }, { label: 'Fast', value: 'fast' }]}
                        value={s.shineSpeed}
                        onChange={(v) => set({ shineSpeed: v })}
                      />
                    </Box>
                  ) : null}
                  <Divider />
                  <Select
                    label="Attention move"
                    options={[
                      { label: 'None', value: 'none' },
                      { label: 'Pulse (a soft ring around the button)', value: 'pulse' },
                      { label: 'Shake', value: 'shake' },
                      { label: 'Bounce', value: 'bounce' },
                      { label: 'Heartbeat', value: 'heartbeat' },
                    ]}
                    value={s.attention}
                    onChange={(v) => set({ attention: v })}
                  />
                  {s.attention === 'shake' || s.attention === 'bounce' || s.attention === 'heartbeat' ? (
                    <RangeSlider
                      label="Repeat every"
                      min={3}
                      max={20}
                      value={s.attentionEvery}
                      onChange={(v) => set({ attentionEvery: Number(v) })}
                      output
                      suffix={<Text as="span">{s.attentionEvery} s</Text>}
                      error={errorFor('attentionEvery')}
                    />
                  ) : null}
                  <Select
                    label="How the bar appears"
                    options={[{ label: 'Slide in', value: 'slide' }, { label: 'Fade in', value: 'fade' }]}
                    value={s.appear}
                    onChange={(v) => set({ appear: v })}
                  />
                </BlockStack>
              </Card>

              {/* Colours */}
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">Colours</Text>
                  <ChoiceList
                    title="Button colour"
                    titleHidden
                    choices={[
                      {
                        label: 'Match my store',
                        value: 'theme',
                        helpText: shopColorKnown
                          ? `Uses your theme's button colour (${themeColor}).`
                          : "Uses your theme's button colour on the store. The preview shows it after a product page with the app is opened once.",
                      },
                      { label: 'Choose my own', value: 'custom' },
                    ]}
                    selected={[s.colorMode]}
                    onChange={(v) => set({ colorMode: v[0] })}
                  />
                  {s.colorMode === 'custom' ? (
                    <InlineGrid columns={{ xs: 1, md: s.buttonStyle === 'gradient' ? 3 : 2 }} gap="300">
                      <ColorField label="Button" value={s.buttonColor} onChange={(v) => set({ buttonColor: v })} error={errorFor('buttonColor')} />
                      <ColorField label="Button text" value={s.buttonTextColor} onChange={(v) => set({ buttonTextColor: v })} error={errorFor('buttonTextColor')} />
                      {s.buttonStyle === 'gradient' ? (
                        <ColorField
                          label="Gradient end"
                          value={s.gradientTo}
                          onChange={(v) => set({ gradientTo: v })}
                          error={errorFor('gradientTo')}
                          helpText="Leave empty for a shade of the button colour."
                        />
                      ) : null}
                    </InlineGrid>
                  ) : null}
                </BlockStack>
              </Card>

              {/* Content */}
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">What the bar shows</Text>
                  <InlineGrid columns={{ xs: 1, md: 2 }} gap="300">
                    <TextField label="Button text" value={s.buttonText} onChange={(v) => set({ buttonText: v })} maxLength={30} showCharacterCount autoComplete="off" error={errorFor('buttonText')} />
                    <TextField label="Sold out text" value={s.soldOutText} onChange={(v) => set({ soldOutText: v })} maxLength={30} showCharacterCount autoComplete="off" error={errorFor('soldOutText')} />
                  </InlineGrid>
                  <TextField
                    label="Small line under the price (computers)"
                    placeholder="e.g. Free delivery · Cash on delivery available"
                    value={s.subtext}
                    onChange={(v) => set({ subtext: v })}
                    maxLength={60}
                    showCharacterCount
                    autoComplete="off"
                    error={errorFor('subtext')}
                  />
                  <InlineGrid columns={{ xs: 1, md: 2 }} gap="200">
                    <Checkbox label="Product photo" checked={s.showImage} onChange={(v) => set({ showImage: v })} />
                    <Checkbox label="Product name" checked={s.showTitle} onChange={(v) => set({ showTitle: v })} />
                    <Checkbox label="Price" checked={s.showPrice} onChange={(v) => set({ showPrice: v })} />
                    <Checkbox label="Old price, crossed out" checked={s.showComparePrice} onChange={(v) => set({ showComparePrice: v })} disabled={!s.showPrice} />
                    <Checkbox label="Savings badge" checked={s.showSavings} onChange={(v) => set({ showSavings: v })} disabled={!s.showPrice} />
                    <Checkbox label="Size / colour choice (computers)" checked={s.showVariant} onChange={(v) => set({ showVariant: v })} />
                    <Checkbox label="Quantity (computers)" checked={s.showQuantity} onChange={(v) => set({ showQuantity: v })} />
                  </InlineGrid>
                  {s.showSavings && s.showPrice ? (
                    <ChoiceList
                      title="Savings badge says"
                      choices={[{ label: 'Save 33%', value: 'percent' }, { label: 'Save ₹500', value: 'amount' }]}
                      selected={[s.savingsFormat]}
                      onChange={(v) => set({ savingsFormat: v[0] })}
                    />
                  ) : null}
                </BlockStack>
              </Card>

              {/* Where and when */}
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">Where and when</Text>
                  <InlineGrid columns={{ xs: 1, md: 2 }} gap="300">
                    <Select
                      label="Show on"
                      options={[{ label: 'Phones and computers', value: 'both' }, { label: 'Phones only', value: 'mobile' }, { label: 'Computers only', value: 'desktop' }]}
                      value={s.devices}
                      onChange={(v) => set({ devices: v })}
                    />
                    <Select
                      label="Position on computers"
                      options={[{ label: 'Bottom of the screen', value: 'bottom' }, { label: 'Top of the screen', value: 'top' }]}
                      value={s.desktopPosition}
                      onChange={(v) => set({ desktopPosition: v })}
                      disabled={s.devices === 'mobile'}
                    />
                  </InlineGrid>
                  <ChoiceList
                    title="Show the bar"
                    choices={[
                      { label: 'After the page’s own Add to cart button scrolls away', value: 'scroll', helpText: 'Recommended. Never two buttons on screen at once.' },
                      { label: 'All the time', value: 'always' },
                    ]}
                    selected={[s.showWhen]}
                    onChange={(v) => set({ showWhen: v[0] })}
                  />
                  <ChoiceList
                    title="On phones"
                    choices={[
                      { label: 'Photo, price and button', value: 'bar' },
                      { label: 'Full-width button with the price', value: 'button' },
                    ]}
                    selected={[s.mobileLayout]}
                    onChange={(v) => set({ mobileLayout: v[0] })}
                    disabled={s.devices === 'desktop'}
                  />
                  <ChoiceList
                    title="When tapped"
                    choices={[
                      { label: 'Add to cart (your theme’s cart opens as usual)', value: 'cart' },
                      { label: 'Buy now (add and go straight to checkout)', value: 'checkout' },
                    ]}
                    selected={[s.action]}
                    onChange={(v) => set({ action: v[0] })}
                  />
                </BlockStack>
              </Card>
            </BlockStack>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
