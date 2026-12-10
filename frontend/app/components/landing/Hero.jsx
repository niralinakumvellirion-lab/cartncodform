import { whatsappLink, WhatsAppIcon } from './whatsapp';
import Icon from './icons';
import HeroCarousel from './HeroCarousel';

// One shopper's visit in five real-size phone screens (HeroCarousel): the page's signature.
export default function Hero() {
  return (
    <section className="border-b border-stone-200">
      <div className="mx-auto max-w-6xl px-5 pt-16 sm:px-8 lg:pt-24">
        <div className="grid gap-10 lg:grid-cols-[1.25fr_1fr] lg:items-end">
          <div>
            <p className="text-sm text-stone-600">For Indian D2C stores on Shopify</p>
            <h1 className="mt-4 font-display text-[46px] leading-[1.02] text-stone-900 sm:text-[64px] lg:text-[72px]">
              Every visitor is a chance. <span className="text-brand">Stop letting them leave quietly.</span>
            </h1>
          </div>
          <div className="lg:pb-3">
            <p className="text-[17px] leading-relaxed text-stone-600">
              Games, offers and follow-ups that turn a visit into an order, and an order into a repeat.
              Play-and-win discounts, quantity offers, a size finder, a COD form, push and email, in one
              Shopify app.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-4">
              <a
                href={whatsappLink('access')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-3 text-[15px] font-medium text-white hover:bg-brand-dark transition-colors"
              >
                <WhatsAppIcon className="h-[18px] w-[18px]" />
                Get early access on WhatsApp
              </a>
              <a
                href="https://demostore.shopireachboost.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[15px] text-stone-800 underline decoration-stone-300 underline-offset-4 hover:decoration-stone-800 transition-colors"
              >
                Try the demo store
                <Icon name="external" className="h-4 w-4" />
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Journey strip: the phones slide one place at a time */}
      <div className="mx-auto mt-14 max-w-6xl px-5 pb-16 sm:px-8 lg:pb-24">
        <HeroCarousel />
      </div>
    </section>
  );
}
