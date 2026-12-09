import Navbar from './components/landing/Navbar';
import Hero from './components/landing/Hero';
import Journey from './components/landing/Journey';
import SellerSide from './components/landing/SellerSide';
import PricingSetup, { FloatingWhatsApp } from './components/landing/PricingSetup';
import FaqSection from './components/landing/FaqSection';
import Footer from './components/landing/Footer';
import { landingFont, displayFont } from './components/landing/font';
import { whatsappLink, WhatsAppIcon } from './components/landing/whatsapp';
import Icon from './components/landing/icons';

export default function LandingPage() {
  return (
    <div className={`${landingFont.className} ${displayFont.variable} min-h-screen bg-[#FBFAF8] text-stone-900 antialiased`}>
      <Navbar />

      <main>
        <Hero />
        <Journey />
        <SellerSide />

        {/* Demo store */}
        <section className="border-b border-stone-200">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-14 sm:px-8 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-[32px] leading-tight text-stone-900">See it on a real store first</h2>
              <p className="mt-2 max-w-xl text-[15px] text-stone-600">
                Our demo store runs the COD form, offers, size finder and games. Open a product and try them as a shopper.
              </p>
            </div>
            <a
              href="https://demostore.shopireachboost.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-stone-300 bg-white px-5 py-3 text-[15px] font-medium text-stone-900 hover:border-stone-500 transition-colors"
            >
              Open the demo store
              <Icon name="external" className="h-4 w-4" />
            </a>
          </div>
        </section>

        <PricingSetup />
        <FaqSection />

        {/* Closing call to action */}
        <section>
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-24">
            <h2 className="max-w-2xl font-display text-[38px] leading-[1.05] text-stone-900 sm:text-[48px]">
              Want it on your store? Send us a message.
            </h2>
            <a
              href={whatsappLink('access')}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-3 text-[15px] font-medium text-white hover:bg-brand-dark transition-colors"
            >
              <WhatsAppIcon className="h-[18px] w-[18px]" />
              Get early access on WhatsApp
            </a>
          </div>
        </section>
      </main>

      <Footer />
      <FloatingWhatsApp />
    </div>
  );
}
