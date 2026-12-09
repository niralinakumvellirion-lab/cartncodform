import Navbar from './Navbar';
import Footer from './Footer';
import { landingFont, displayFont } from './font';

export default function LegalLayout({ children }) {
  return (
    <div className={`${landingFont.className} ${displayFont.variable} min-h-screen bg-[#FBFAF8] text-stone-900 antialiased`}>
      <Navbar />
      <main className="mx-auto max-w-3xl px-5 sm:px-8 py-16 sm:py-24">
        {children}
      </main>
      <Footer />
    </div>
  );
}
