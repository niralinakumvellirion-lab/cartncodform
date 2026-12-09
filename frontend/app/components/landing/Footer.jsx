'use client';

import Link from 'next/link';
import { whatsappLink, WhatsAppIcon, WHATSAPP_DISPLAY } from './whatsapp';

export default function Footer({ onOpenInstall }) {
  return (
    <footer className="bg-white border-t border-gray-100 pt-16 pb-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-gray-100">
          {/* Brand Col */}
          <div className="md:col-span-4 space-y-4">
            <Link href="/" className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="ShopiReachBoost logo" width="36" height="36" className="h-9 w-9 rounded-xl shadow-md shadow-brand/20" />
              <span className="text-xl font-extrabold tracking-tight text-gray-900">
                ShopiReachBoost <span className="text-brand">AI</span>
              </span>
            </Link>
            <p className="text-sm text-gray-500 max-w-sm leading-relaxed">
              The autonomous retention engine built for Indian D2C Shopify stores. Web push, relationship email, verified COD phone identity, and AI decisions that convert.
            </p>
            <a
              href={whatsappLink('contact')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-[#25D366] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#1ebe5b] transition w-fit"
            >
              <WhatsAppIcon className="h-4 w-4" />
              <span>Contact Us: {WHATSAPP_DISPLAY}</span>
            </a>
          </div>

          {/* Quick Links */}
          <div className="md:col-span-2 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-400">Navigation</p>
            <ul className="space-y-2 text-sm text-gray-600">
              <li><a href="#top-features" className="hover:text-gray-900 transition">Top Features</a></li>
              <li><a href="#features" className="hover:text-gray-900 transition">All Features</a></li>
              <li><a href="#pricing" className="hover:text-gray-900 transition">Pricing &amp; Setup</a></li>
              <li><a href="#calculator" className="hover:text-gray-900 transition">Revenue Calculator</a></li>
              <li><a href="#faq" className="hover:text-gray-900 transition">FAQ</a></li>
            </ul>
          </div>

          {/* Ecosystem Links */}
          <div className="md:col-span-3 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-400">Ecosystem</p>
            <ul className="space-y-2 text-sm text-gray-600">
              <li>
                <a
                  href="https://demostore.shopireachboost.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-brand transition flex items-center gap-1.5 text-emerald-600 font-semibold"
                >
                  <span>Explore Demo Store (demostore.shopireachboost.com)</span>
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                </a>
              </li>
              <li>
                <button
                  onClick={onOpenInstall}
                  className="hover:text-brand transition text-left"
                >
                  Connect Your Shopify Store
                </button>
              </li>
              <li>
                <a
                  href="https://admin.shopify.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-gray-900 transition"
                >
                  Shopify Admin Login
                </a>
              </li>
            </ul>
          </div>

          {/* Legal Links */}
          <div className="md:col-span-3 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-400">Legal</p>
            <ul className="space-y-2 text-sm text-gray-600">
              <li><Link href="/privacy" className="hover:text-gray-900 transition">Privacy Policy</Link></li>
              <li><Link href="/terms" className="hover:text-gray-900 transition">Terms of Service</Link></li>
              <li><Link href="/support" className="hover:text-gray-900 transition">Support</Link></li>
              <li><a href={whatsappLink('contact')} target="_blank" rel="noopener noreferrer" className="hover:text-gray-900 transition">Contact Us (WhatsApp)</a></li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-400">
          <p>© {new Date().getFullYear()} ShopiReachBoost AI. All rights reserved.</p>
          <p>Shopify is a trademark of Shopify Inc. ShopiReachBoost AI is an independent software application.</p>
        </div>
      </div>
    </footer>
  );
}
