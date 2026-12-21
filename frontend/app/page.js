import Navbar from './components/landing/Navbar';
import HeroSection, { HERO_CTA_ID } from './components/landing/HeroSection';
import AppsSection from './components/landing/AppsSection';
import WhatsAppSection from './components/landing/WhatsAppSection';
import TrackingSection from './components/landing/TrackingSection';
import ShopifySection from './components/landing/ShopifySection';
import RtoSection from './components/landing/RtoSection';
import PricingSection, { PRICING_CTA_ID } from './components/landing/PricingSection';
import FaqSection from './components/landing/FaqSection';
import Footer from './components/landing/Footer';
import Stack from './components/landing/Stack';
import { landingFont, displayFont } from './components/landing/font';

export default function LandingPage() {
  return (
    <div className={`${landingFont.className} ${displayFont.variable} min-h-screen bg-[#0B0B12] text-stone-900 antialiased`}>
      <Navbar watch={[HERO_CTA_ID, PRICING_CTA_ID]} />
      <Stack>
        <HeroSection />
        <AppsSection />
        <WhatsAppSection />
        <TrackingSection />
        <ShopifySection />
        <RtoSection />
        <PricingSection />
        {/* the last card ends the page: the questions, then the footer */}
        <div>
          <FaqSection />
          <Footer />
        </div>
      </Stack>
    </div>
  );
}
