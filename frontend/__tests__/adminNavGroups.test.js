// Phase 110: 6-group admin menu, group tabs, WhatsApp under Messages.
import fs from 'fs';
import path from 'path';
import { NAV_GROUPS, tabFor, keepParams, visibleTabs } from '../app/admin/components/navGroups';

const ADMIN = path.join(__dirname, '../app/admin');

test('groups in the agreed order (Features added first in phase F1)', () => {
  expect(NAV_GROUPS.map((g) => g.label)).toEqual(['Home', 'Features', 'Customers', 'Messages', 'Store widgets', 'Orders & offers', 'Settings']);
  expect(NAV_GROUPS.find((g) => g.id === 'messages').tabs.map((t) => t[1])).toContain('WhatsApp');
});

test('every screen that was in the old menu has a tab', () => {
  ['dashboard', 'activity', 'queue', 'automation', 'customers', 'messages', 'cod', 'discounts', 'popup', 'size-finder', 'pincode-checker',
    'sticky-cart', 'back-in-stock', 'price-drop', 'play-win', 'reviews', 'settings-page', 'plans', 'email-templates', 'features']
    .forEach((p) => expect(tabFor(`/admin/${p}`)).not.toBeNull());
});

test('detail pages stay in their tab; unknown pages have none', () => {
  expect(tabFor('/admin/queue/abc').tab).toBe('/admin/queue');
  expect(tabFor('/admin/customers/42/').group.id).toBe('customers');
  expect(tabFor('/admin/insights')).toBeNull();
});

test('tab links keep shop, host and embedded only', () => {
  expect(keepParams('/admin/plans', 'shop=a.myshopify.com&host=xyz&id_token=secret&embedded=1'))
    .toBe('/admin/plans?shop=a.myshopify.com&host=xyz&embedded=1');
  expect(keepParams('/admin/plans', '')).toBe('/admin/plans');
});

test('pages no longer carry their own 18-link menu; the layout has the shared one', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const pages = walk(ADMIN).filter((f) => /page\.js$/.test(f));
  pages.forEach((f) => expect(fs.readFileSync(f, 'utf8')).not.toContain('<NavMenu>'));
  expect(fs.readFileSync(path.join(ADMIN, 'layout.js'), 'utf8')).toContain('<AdminNav />');
  expect(fs.existsSync(path.join(ADMIN, 'whatsapp/page.js'))).toBe(true);
});

test('Settings has no WhatsApp row (Phase 110c)', () => {
  const src = fs.readFileSync(path.join(ADMIN, 'screens/Settings.jsx'), 'utf8');
  expect(src).not.toContain("id: 'whatsapp'");
  expect(src).not.toContain('useWhatsAppStatus');
});

test('Phase 184: Messages opens on Automation; list has a header and cut-off long emails', () => {
  expect(NAV_GROUPS.find((g) => g.id === 'messages').tabs.map((t) => t[1]))
    .toEqual(['Automation', 'Sent messages', 'Queue', 'WhatsApp', 'Email templates', 'Activity']);
  const src = fs.readFileSync(path.join(ADMIN, 'screens/Messages.jsx'), 'utf8');
  expect(src).toContain('<span>When</span><span>Customer</span><span>Message</span>');
  expect(src).toMatch(/title=\{identifier\}[\s\S]{0,300}textOverflow: 'ellipsis'/);
  expect(src).not.toContain("italic: true");
});

test('WhatsApp tab shows only when sending is on for the store, or when you are on it (phase AR4)', () => {
  const messages = NAV_GROUPS.find((g) => g.id === 'messages');
  const labels = (opts) => visibleTabs(messages, opts).map((t) => t[1]);
  expect(labels({ whatsappAvailable: false, currentTab: '/admin/messages' })).not.toContain('WhatsApp');
  expect(labels({})).not.toContain('WhatsApp');
  expect(labels({ whatsappAvailable: true, currentTab: '/admin/messages' })).toContain('WhatsApp');
  expect(labels({ whatsappAvailable: false, currentTab: '/admin/whatsapp' })).toContain('WhatsApp');
  // Other tabs are never touched.
  expect(labels({})).toEqual(['Automation', 'Sent messages', 'Queue', 'Email templates', 'Activity']);
  expect(visibleTabs(null)).toEqual([]);
});

test('Phase 116: no unreachable pages; widget pages keep full width when off; Popup has a title; one push count', () => {
  const ex = (p) => fs.existsSync(path.join(ADMIN, p));
  expect(['signals', 'insights', 'journey', 'screens/Insights.jsx', 'screens/Journey.jsx', 'screens/WhatToActOn.jsx'].some(ex)).toBe(false);
  for (const f of ['PlayWin', 'BackInStock', 'SizeFinder']) {
    expect(fs.readFileSync(path.join(ADMIN, `screens/${f}.jsx`), 'utf8')).not.toMatch(/is-off\{grid-template-columns:minmax\(0,\d+px\)/);
  }
  const st = fs.readFileSync(path.join(ADMIN, 'screens/Settings.jsx'), 'utf8');
  expect(st).not.toContain("clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>Popup</h1>");
  expect(st).toContain('ps.value?.subscribers');
  // Phase 116c: popup switch is in the title row, no separate "Popup is on" card.
  expect(st).toContain('{popupMode ? popupSwitch : null}');
  expect(st).not.toContain('popupSwitchCard');
  expect(st).toContain("<div style={popupMode ? undefined : { maxWidth: '960px', margin: '0 auto' }}>");
  expect(st).not.toContain('reachable browsers');
  expect(fs.readFileSync(path.join(ADMIN, 'activity/ActivityScreen.jsx'), 'utf8')).toContain('comes back after one of your messages');
});

test('Phase 116d: gallery thumbs centre the button words and each border frame has its own path id', () => {
  const st = fs.readFileSync(path.join(ADMIN, 'screens/Settings.jsx'), 'utf8');
  expect(st).not.toContain('id="ccfp-border-path"');
  expect(st).toContain("href={'#' + pathId}");
  expect(st).toMatch(/const look = \{ textAlign: 'center'/);
});

test('Phase 184: the open group is a list beside the sidebar, with room for it, and a menu where there is none', () => {
  const src = (p) => fs.readFileSync(path.join(ADMIN, p), 'utf8');
  expect(src('layout.js')).toContain('<div className="ad-b">{children}</div>');
  expect(src('components/navStyles.js')).toContain('.pg~.ad-b{padding-left:160px}');
  expect(src('components/navStyles.js')).toContain('.pg-m{display:none}');
  expect(src('components/AdminNav.jsx')).not.toContain('role="tablist"');
});
