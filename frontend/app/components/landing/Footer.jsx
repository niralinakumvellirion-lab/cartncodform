import Link from 'next/link';
import { PHONE_HREF, PHONE_DISPLAY, EMAIL_HREF } from './contact';
import { LIVE_APPS } from './content';

export default function Footer() {
  return (
    <footer className="border-t border-stone-200 bg-[#FAFAF9]">
      <div className="mx-auto max-w-[1200px] px-5 py-12 sm:px-8">
        <div className="flex flex-col gap-10 md:flex-row md:justify-between">
          <div className="max-w-xs">
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="" width="28" height="28" className="h-7 w-7 rounded-lg" />
              <span className="font-semibold text-[#0B0B12]">ShopiReachBoost</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-stone-600">
              {LIVE_APPS.length} Shopify apps in one, for Indian D2C stores. Made by a Shopify Partner in Surat.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-14 gap-y-2 text-sm sm:grid-cols-3">
            <div className="space-y-2">
              <p className="text-stone-500">Product</p>
              <a href="/#apps" className="block text-stone-800 hover:text-stone-950">Apps</a>
              <a href="/#pricing" className="block text-stone-800 hover:text-stone-950">Pricing</a>
              <a href="https://demostore.shopireachboost.com" target="_blank" rel="noopener noreferrer" className="block text-stone-800 hover:text-stone-950">Demo store</a>
            </div>
            <div className="space-y-2">
              <p className="text-stone-500">Contact</p>
              <a href={PHONE_HREF} className="block text-stone-800 hover:text-stone-950">
                {PHONE_DISPLAY}
              </a>
              <a href={EMAIL_HREF} className="block text-stone-800 hover:text-stone-950">Email</a>
              <Link href="/support" className="block text-stone-800 hover:text-stone-950">Support</Link>
            </div>
            <div className="space-y-2">
              <p className="text-stone-500">Legal</p>
              <Link href="/privacy" className="block text-stone-800 hover:text-stone-950">Privacy</Link>
              <Link href="/terms" className="block text-stone-800 hover:text-stone-950">Terms</Link>
              <Link href="/security" className="block text-stone-800 hover:text-stone-950">Security</Link>
            </div>
          </div>
        </div>

        <p className="mt-12 text-xs text-stone-500">
          © {new Date().getFullYear()} ShopiReachBoost, 253, Abhishek Arcade, Yogi Chowk, Punagam, Surat, Gujarat 395010, India. Shopify is a trademark of Shopify Inc. ShopiReachBoost is not made or endorsed by Shopify.
        </p>
      </div>
    </footer>
  );
}
