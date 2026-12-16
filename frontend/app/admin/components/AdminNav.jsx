'use client';
// Phase 110: one menu for every admin page (6 groups) plus the group's tabs.
import Link from 'next/link';
import { NavMenu } from '@shopify/app-bridge-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { NAV_GROUPS, tabFor, keepParams } from './navGroups';

export default function AdminNav() {
  const pathname = usePathname() || '';
  const search = useSearchParams()?.toString() || '';
  const here = tabFor(pathname);
  if (!pathname.startsWith('/admin')) return null;

  return (
    <>
      <NavMenu>
        <a href="/admin/dashboard" rel="home">Home</a>
        {NAV_GROUPS.filter((g) => g.id !== 'home').map((g) => (
          // The open group's link points at the page you are on, so Shopify keeps it highlighted.
          <a key={g.id} href={here && here.group.id === g.id ? pathname : g.tabs[0][0]}>{g.label}</a>
        ))}
      </NavMenu>
      {here && here.group.tabs.length > 1 ? (
        <nav aria-label={here.group.label} style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 20px 0',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#616161', marginBottom: 8 }}>{here.group.label}</div>
          <div role="tablist" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', borderBottom: '1px solid #e3e3e3' }}>
            {here.group.tabs.map(([path, label]) => {
              const on = here.tab === path;
              return (
                <Link key={path} href={keepParams(path, search)} role="tab" aria-selected={on}
                  aria-current={on ? 'page' : undefined}
                  style={{ padding: '10px 12px', fontSize: 14, fontWeight: on ? 650 : 500, textDecoration: 'none',
                    color: on ? '#303030' : '#616161', borderBottom: on ? '2px solid #303030' : '2px solid transparent',
                    marginBottom: -1, minHeight: 44, boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center' }}>
                  {label}
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
    </>
  );
}
