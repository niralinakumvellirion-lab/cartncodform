'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from './icons';
import { ACCESS_HREF } from './contact';

export const NAV_LINKS = [
  { href: '/#apps', label: 'Apps' },
  { href: '/#whatsapp', label: 'WhatsApp' },
  { href: '/#pricing', label: 'Pricing' },
  { href: '/#faq', label: 'FAQ' },
];

export function AccessButton({ id, className = '', size = 'md', tabIndex }) {
  const pad = size === 'lg' ? 'h-12 px-6 text-[15px]' : 'h-9 px-4 text-[14px]';
  return (
    <a
      id={id}
      tabIndex={tabIndex}
      href={ACCESS_HREF}
      className={`inline-flex items-center justify-center gap-2 rounded-full bg-white font-medium text-[#0B0B12] transition hover:bg-white/90 ${pad} ${className}`}
    >
      Request early access
      <Icon name="arrow" className={size === 'lg' ? 'h-[18px] w-[18px]' : 'h-4 w-4'} />
    </a>
  );
}

/**
 * Dark top bar. `watch` lists the ids of the page's own early access buttons: the bar's button stays hidden
 * while any of them is on screen, so the page never shows the same button twice.
 */
export default function Navbar({ watch = [] }) {
  const ids = watch.join(' ');
  const [open, setOpen] = useState(false);
  const [showCta, setShowCta] = useState(!ids);

  useEffect(() => {
    if (!ids) return undefined;
    const els = ids.split(' ').map((id) => document.getElementById(id)).filter(Boolean);
    if (!els.length || typeof IntersectionObserver === 'undefined') {
      setShowCta(true);
      return undefined;
    }
    const onScreen = new Set();
    // A button under another stacked card (Stack.jsx) is not on screen, though the observer still counts it.
    const seen = (el) => {
      if (el.closest('[data-covered]')) return false;
      if (typeof document.elementFromPoint !== 'function') return true;
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !hit || el.contains(hit);
    };
    const update = () => setShowCta(![...onScreen].some(seen));
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => (e.isIntersecting ? onScreen.add(e.target) : onScreen.delete(e.target)));
        update();
      },
      { rootMargin: '-64px 0px 0px 0px' },
    );
    els.forEach((el) => io.observe(el));
    window.addEventListener('stack:change', update);
    return () => {
      io.disconnect();
      window.removeEventListener('stack:change', update);
    };
  }, [ids]);

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0B12] text-white">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label="ShopiReachBoost home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width="28" height="28" className="h-7 w-7 rounded-lg" />
          <span className="text-[16px] font-semibold tracking-[-0.01em]">ShopiReachBoost</span>
        </Link>

        <nav className="hidden items-center gap-8 text-[14px] text-white/65 md:flex" aria-label="Main">
          {NAV_LINKS.map((l) => (
            <a key={l.href} href={l.href} className="transition-colors hover:text-white">
              {l.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <div className={`hidden transition-opacity duration-200 md:block ${showCta ? 'opacity-100' : 'pointer-events-none opacity-0'}`} aria-hidden={!showCta}>
            <AccessButton tabIndex={showCta ? undefined : -1} />
          </div>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            className="rounded-full p-2 text-white/80 hover:bg-white/10 md:hidden"
            aria-label="Menu"
            aria-expanded={open}
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              {open ? <path d="M6 18L18 6M6 6l12 12" /> : <path d="M4 8h16M4 16h16" />}
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-white/10 bg-[#0B0B12] px-5 pb-6 pt-2 md:hidden">
          <nav className="flex flex-col text-[16px] text-white/85" aria-label="Menu">
            {NAV_LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="border-b border-white/10 py-3.5">
                {l.label}
              </a>
            ))}
          </nav>
          <AccessButton size="lg" className="mt-5 w-full" />
        </div>
      )}
    </header>
  );
}
