'use client';
// Phase 110: one menu for every admin page (6 groups). Phase 184: the open group's pages are a slim list beside
// Shopify's sidebar (Shopify's menu cannot hold a second level), or a menu at the top where there is no room.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { NavMenu } from '@shopify/app-bridge-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { apiGet } from '../../../lib/api';
import InlineStyle from '../../components/InlineStyle';
import { landingFont } from '../../components/landing/font';
import PagesMenu from './PagesMenu';
import { NAV_GROUPS, tabFor, keepParams, visibleTabs } from './navGroups';
import { NAV_CSS } from './navStyles';

// Pages without a widest size: the list needs room beside them on every screen.
const FULL_WIDTH = new Set(['/admin/email-templates']);

// Is WhatsApp sending on for this store? Asked only while the Messages group is open (false until known).
export function useWhatsAppAvailable(shop) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!shop) return undefined;
    let live = true;
    apiGet(`/api/whatsapp-cloud/${encodeURIComponent(shop)}`)
      .then((d) => { if (live) setAvailable(!!(d && d.available)); })
      .catch(() => { if (live) setAvailable(false); });
    return () => { live = false; };
  }, [shop]);
  return available;
}

export default function AdminNav() {
  const pathname = usePathname() || '';
  const search = useSearchParams()?.toString() || '';
  const here = tabFor(pathname);
  const shop = useSearchParams()?.get('shop') || '';
  const whatsappAvailable = useWhatsAppAvailable(here && here.group.id === 'messages' ? shop : '');
  if (!pathname.startsWith('/admin')) return null;
  const tabs = here ? visibleTabs(here.group, { whatsappAvailable, currentTab: here.tab }) : [];

  return (
    <>
      <NavMenu>
        <a href="/admin/dashboard" rel="home">Home</a>
        {NAV_GROUPS.filter((g) => g.id !== 'home').map((g) => (
          // The open group's link points at the page you are on, so Shopify keeps it highlighted.
          <a key={g.id} href={here && here.group.id === g.id ? pathname : g.tabs[0][0]}>{g.label}</a>
        ))}
      </NavMenu>
      {here && tabs.length > 1 ? (
        <>
          <InlineStyle css={NAV_CSS} />
          <nav className={`pg ${landingFont.className}${FULL_WIDTH.has(here.tab) ? ' is-wide' : ''}`} aria-label={here.group.label}>
            {tabs.map(([path, label]) => (
              <Link key={path} href={keepParams(path, search)} className={here.tab === path ? 'is-on' : ''} aria-current={here.tab === path ? 'page' : undefined}>{label}</Link>
            ))}
          </nav>
          {/* The Automation page opens this menu from its own title. */}
          {here.tab === '/admin/automation' ? null : (
            <div className={`pg-m ${landingFont.className}`}>
              <PagesMenu label={here.group.label} group={here.group.label} tabs={tabs} current={here.tab} search={search} />
            </div>
          )}
        </>
      ) : null}
    </>
  );
}
