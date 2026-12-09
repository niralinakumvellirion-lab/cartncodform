'use client';

import { whatsappLink, WhatsAppIcon, WHATSAPP_DISPLAY } from './whatsapp';

// Pricing and app setup are handled by the team on WhatsApp: every card opens a chat.
const CARDS = [
  {
    topic: 'pricing',
    icon: '💰',
    title: 'Pricing',
    desc: 'Simple plans for every store size. Message us your store link and we’ll share the right plan for you.',
    cta: 'Ask for Pricing',
    points: ['30-day free trial', 'Plans for small and growing stores', 'Billed safely through Shopify'],
  },
  {
    topic: 'setup',
    icon: '🛠️',
    title: 'App Setup',
    desc: 'Not technical? Our team helps you switch on COD form, offers, games and push on your store.',
    cta: 'Get Setup Help',
    points: ['We guide you step by step', 'Set up to match your theme', 'COD, offers, games & push'],
    featured: true,
  },
  {
    topic: 'contact',
    icon: '💬',
    title: 'Contact Us',
    desc: 'Questions about a feature, a demo or your store? Chat with us directly on WhatsApp.',
    cta: 'Chat on WhatsApp',
    points: ['Questions about any feature', 'Demo for your store', 'Help after you install'],
  },
];

export default function PricingSetup() {
  return (
    <section id="pricing" className="py-20 lg:py-28 bg-gradient-to-b from-emerald-50/50 to-white">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto">
          <h2 className="text-xs font-bold uppercase tracking-widest text-emerald-700">Pricing &amp; Setup</h2>
          <p className="mt-3 text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight">
            Talk to us on WhatsApp
          </p>
          <p className="mt-4 text-base text-gray-600">
            Tap any button below to chat with our team on WhatsApp at <span className="font-semibold text-gray-900">{WHATSAPP_DISPLAY}</span>.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          {CARDS.map((c) => (
            <div
              key={c.topic}
              className={`relative rounded-3xl p-7 flex flex-col bg-white shadow-sm ${
                c.featured ? 'border-2 border-[#25D366] shadow-xl md:-translate-y-2' : 'border border-gray-200'
              }`}
            >
              {c.featured && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#25D366] px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
                  Most asked
                </span>
              )}
              <span className="text-3xl">{c.icon}</span>
              <h3 className="mt-4 text-2xl font-extrabold text-gray-900">{c.title}</h3>
              <p className="mt-2 text-sm text-gray-600 leading-relaxed">{c.desc}</p>
              <ul className="mt-5 space-y-1.5 text-sm text-gray-800 flex-1">
                {c.points.map((p) => (
                  <li key={p} className="flex items-start gap-2">
                    <span className="text-emerald-600">✓</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
              <a
                href={whatsappLink(c.topic)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 py-3 text-base font-bold text-white shadow-md hover:bg-[#1ebe5b] transition"
              >
                <WhatsAppIcon className="h-5 w-5" />
                {c.cta}
              </a>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FloatingWhatsApp() {
  return (
    <a
      href={whatsappLink('contact')}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Contact us on WhatsApp"
      className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-sm font-bold text-white shadow-2xl shadow-emerald-600/30 hover:bg-[#1ebe5b] hover:scale-105 transition"
    >
      <WhatsAppIcon className="h-6 w-6" />
      <span className="hidden sm:inline">Contact Us</span>
    </a>
  );
}
