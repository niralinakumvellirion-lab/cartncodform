import Link from 'next/link';
import { whatsappLink, WHATSAPP_DISPLAY } from './whatsapp';

export default function Footer() {
  return (
    <footer className="border-t border-stone-200 bg-[#FBFAF8]">
      <div className="mx-auto max-w-6xl px-5 sm:px-8 py-12">
        <div className="flex flex-col gap-10 md:flex-row md:justify-between">
          <div className="max-w-xs">
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="" width="28" height="28" className="h-7 w-7 rounded-md" />
              <span className="font-semibold text-stone-900">ShopiReachBoost</span>
            </div>
            <p className="mt-3 text-sm text-stone-600 leading-relaxed">
              Games, offers and follow-ups for Indian Shopify stores, in one app.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-14 gap-y-2 text-sm sm:grid-cols-3">
            <div className="space-y-2">
              <p className="text-stone-500">Product</p>
              <a href="/#journey" className="block text-stone-800 hover:text-stone-950">How it works</a>
              <a href="/#pricing" className="block text-stone-800 hover:text-stone-950">Pricing &amp; setup</a>
              <a href="https://demostore.shopireachboost.com" target="_blank" rel="noopener noreferrer" className="block text-stone-800 hover:text-stone-950">Demo store</a>
            </div>
            <div className="space-y-2">
              <p className="text-stone-500">Contact</p>
              <a href={whatsappLink('contact')} target="_blank" rel="noopener noreferrer" className="block text-stone-800 hover:text-stone-950">
                WhatsApp {WHATSAPP_DISPLAY}
              </a>
              <Link href="/support" className="block text-stone-800 hover:text-stone-950">Support</Link>
            </div>
            <div className="space-y-2">
              <p className="text-stone-500">Legal</p>
              <Link href="/privacy" className="block text-stone-800 hover:text-stone-950">Privacy</Link>
              <Link href="/terms" className="block text-stone-800 hover:text-stone-950">Terms</Link>
            </div>
          </div>
        </div>

        <p className="mt-12 text-xs text-stone-500">
          © {new Date().getFullYear()} ShopiReachBoost, 253, Abhishek Arcade, Yogi Chowk, Punagam, Surat, Gujarat 395010, India. Shopify is a trademark of Shopify Inc.
        </p>
      </div>
    </footer>
  );
}
