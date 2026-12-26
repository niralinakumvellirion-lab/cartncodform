'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { keepParams } from './navGroups';

/** The pages of one menu item, opened from a button: a page's own title, or the group's name above it. */
export default function PagesMenu({ label, group, tabs, current, search }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <div className="hb">
      <button type="button" className="hb-b" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>{label}<i /></button>
      {open ? (
        <>
          <div className="hb-x" onClick={() => setOpen(false)} />
          <nav className="hb-p" aria-label={`${group} pages`}>
            {tabs.map(([path, name]) => (
              <Link key={path} href={keepParams(path, search)} className={path === current ? 'is-on' : ''} aria-current={path === current ? 'page' : undefined} onClick={() => setOpen(false)}>{name}</Link>
            ))}
          </nav>
        </>
      ) : null}
    </div>
  );
}
