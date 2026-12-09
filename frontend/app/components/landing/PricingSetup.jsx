import { whatsappLink, WhatsAppIcon, WHATSAPP_DISPLAY } from './whatsapp';
import Icon from './icons';

// Pricing, setup and questions are all handled by the team on WhatsApp.
const ROWS = [
  {
    topic: 'pricing',
    title: 'Pricing',
    text: 'Plans depend on your store’s size. Send your store link and we’ll tell you which plan fits.',
    cta: 'Ask for pricing',
  },
  {
    topic: 'setup',
    title: 'App setup',
    text: 'We switch on the COD form, offers, games and push on your theme with you, step by step.',
    cta: 'Get setup help',
  },
  {
    topic: 'contact',
    title: 'Anything else',
    text: 'Questions about a feature, or want to see it on your own products first?',
    cta: 'Message us',
  },
];

export default function PricingSetup() {
  return (
    <section id="pricing" className="border-b border-stone-200 bg-white">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.3fr] lg:py-28">
        <div>
          <h2 className="font-display text-[38px] leading-[1.05] text-stone-900 sm:text-[48px]">
            Pricing and setup, on WhatsApp
          </h2>
          <p className="mt-4 text-[17px] leading-relaxed text-stone-600">
            The app is in early access, so we talk to every store before it goes live. Message us at{' '}
            <a href={whatsappLink('contact')} target="_blank" rel="noopener noreferrer" className="text-stone-900 underline decoration-stone-300 underline-offset-4">
              {WHATSAPP_DISPLAY}
            </a>
            .
          </p>
          <a
            href={whatsappLink('access')}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-8 inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-3 text-[15px] font-medium text-white hover:bg-brand-dark transition-colors"
          >
            <WhatsAppIcon className="h-[18px] w-[18px]" />
            Get early access
          </a>
        </div>

        <ul className="divide-y divide-stone-200 border-y border-stone-200">
          {ROWS.map((r) => (
            <li key={r.topic} className="flex flex-col gap-4 py-7 sm:flex-row sm:items-start sm:justify-between sm:gap-10">
              <div className="max-w-md">
                <h3 className="text-lg font-semibold text-stone-900">{r.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-stone-600">{r.text}</p>
              </div>
              <a
                href={whatsappLink(r.topic)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1.5 text-[15px] font-medium text-brand hover:text-brand-dark transition-colors"
              >
                {r.cta}
                <Icon name="arrow" className="h-4 w-4" />
              </a>
            </li>
          ))}
        </ul>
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
      aria-label="Message us on WhatsApp"
      className="fixed bottom-5 right-5 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg hover:bg-[#1ebe5b] transition-colors"
    >
      <WhatsAppIcon className="h-6 w-6" />
    </a>
  );
}
