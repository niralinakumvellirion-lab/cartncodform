// Phase 110: the admin menu is 6 groups (7 with Features, phase F1); each group's screens are its tabs.
// Shopify's app menu is a flat list, so the open group's screens are listed on the page (AdminNav.jsx).
export const NAV_GROUPS = [
  { id: 'home', label: 'Home', tabs: [['/admin/dashboard', 'Dashboard']] },
  // Phase F1: first in the menu, every feature with How it works.
  { id: 'features', label: 'Features', tabs: [['/admin/features', 'Features']] },
  { id: 'customers', label: 'Customers', tabs: [['/admin/customers', 'Customers']] },
  { id: 'messages', label: 'Messages', tabs: [
    // Phase 184: Messages opens on Automation, where every automatic message is.
    ['/admin/automation', 'Automation'], ['/admin/messages', 'Sent messages'], ['/admin/queue', 'Queue'],
    ['/admin/whatsapp', 'WhatsApp'], ['/admin/email-templates', 'Email templates'], ['/admin/activity', 'Activity'],
  ] },
  { id: 'widgets', label: 'Store widgets', tabs: [
    ['/admin/popup', 'Popup'], ['/admin/reels', 'Reels'], ['/admin/play-win', 'Play & win'], ['/admin/sticky-cart', 'Sticky add to cart'],
    ['/admin/size-finder', 'Find my size'], ['/admin/pincode-checker', 'Pincode checker'], ['/admin/back-in-stock', 'Back in stock'],
    ['/admin/price-drop', 'Price drop'], ['/admin/reviews', 'Reviews'],
  ] },
  { id: 'orders', label: 'Orders & offers', tabs: [['/admin/cod', 'Cash on delivery'], ['/admin/discounts', 'Discounts'], ['/admin/order-tracking', 'Order tracking']] },
  { id: 'settings', label: 'Settings', tabs: [['/admin/settings-page', 'Settings'], ['/admin/plans', 'Plans']] },
];

// Tabs shown for a group. WhatsApp sending is only on for some stores (beta): its tab shows when the
// backend says it is available, or when you are on that page already.
export function visibleTabs(group, { whatsappAvailable = false, currentTab = null } = {}) {
  if (!group) return [];
  return group.tabs.filter(([path]) => path !== '/admin/whatsapp' || whatsappAvailable || currentTab === path);
}

const clean = (p) => String(p || '').replace(/\/+$/, '') || '/';

// The tab a path belongs to (a detail page like /admin/queue/123 counts as Queue).
export function tabFor(pathname) {
  const p = clean(pathname);
  for (const g of NAV_GROUPS) {
    for (const t of g.tabs) {
      if (p === t[0] || p.startsWith(`${t[0]}/`)) return { group: g, tab: t[0] };
    }
  }
  return null;
}

// Keeps shop / host / embedded on in-app links.
export function keepParams(path, search) {
  const keep = new URLSearchParams(search || '');
  const out = new URLSearchParams();
  ['shop', 'host', 'embedded'].forEach((k) => { if (keep.get(k)) out.set(k, keep.get(k)); });
  const s = out.toString();
  return s ? `${path}?${s}` : path;
}
