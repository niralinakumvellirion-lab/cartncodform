'use client';

import { useState } from 'react';
import Link from 'next/link';
import { whatsappLink, WhatsAppIcon } from './whatsapp';

const LINKS = [
  { href: '/#journey', label: 'How it works' },
  { href: '/#pricing', label: 'Pricing & setup' },
  { href: '/#faq', label: 'FAQ' },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-[#FBFAF8]/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width="32" height="32" className="h-8 w-8 rounded-lg" />
          <span className="text-[17px] font-semibold text-stone-900">ShopiReachBoost</span>
        </Link>

        <nav className="hidden md:flex items-center gap-8 text-sm text-stone-600">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="hover:text-stone-900 transition-colors">
              {l.label}
            </a>
          ))}
          <a
            href="https://demostore.shopireachboost.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-stone-900 transition-colors"
          >
            Demo store
          </a>
        </nav>

        <div className="flex items-center gap-2">
          <a
            href={whatsappLink('access')}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark transition-colors"
          >
            <WhatsAppIcon className="h-4 w-4" />
            Get early access
          </a>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            className="md:hidden rounded-lg p-2 text-stone-700 hover:bg-stone-100"
            aria-label="Menu"
            aria-expanded={open}
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              {open ? <path d="M6 18L18 6M6 6l12 12" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <div className="md:hidden border-t border-stone-200 bg-[#FBFAF8] px-5 py-4">
          <div className="flex flex-col text-[15px] text-stone-800">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="py-2.5">
                {l.label}
              </a>
            ))}
            <a href="https://demostore.shopireachboost.com" target="_blank" rel="noopener noreferrer" className="py-2.5">
              Demo store
            </a>
          </div>
          <a
            href={whatsappLink('access')}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-brand py-2.5 text-sm font-medium text-white"
          >
            <WhatsAppIcon className="h-4 w-4" />
            Get early access
          </a>
        </div>
      )}
    </header>
  );
}
