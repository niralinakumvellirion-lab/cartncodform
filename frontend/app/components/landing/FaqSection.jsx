import { WHATSAPP_DISPLAY } from './whatsapp';

const FAQS = [
  {
    q: 'Can I install it from the Shopify App Store today?',
    a: `Not yet. The app is in early access and we add stores one at a time. Message us on WhatsApp at ${WHATSAPP_DISPLAY} and we’ll set it up for your store.`,
  },
  {
    q: 'Do I need to edit my theme code?',
    a: 'No. Everything is added through Shopify’s theme app embed and app blocks, which you switch on in the theme editor. We do this with you during setup.',
  },
  {
    q: 'Will it slow down my store?',
    a: 'The app’s storefront scripts load with defer, so they do not hold up your page from showing.',
  },
  {
    q: 'Why push and email instead of WhatsApp messages?',
    a: 'Bulk WhatsApp messages cost money per message and can get your number blocked. Web push reaches visitors who never gave a phone number, and email reaches those who did. Back in stock is the one place shoppers can leave a WhatsApp number, and you message them yourself.',
  },
  {
    q: 'Who writes the push and email text?',
    a: 'You set your brand’s tone and language once in Settings. The app writes the message text in that tone.',
  },
  {
    q: 'How much does it cost?',
    a: `It depends on your store’s size. Message us on WhatsApp at ${WHATSAPP_DISPLAY} with your store link and we’ll share the plan that fits.`,
  },
];

export default function FaqSection() {
  return (
    <section id="faq" className="border-b border-stone-200">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.3fr] lg:py-28">
        <h2 className="font-display text-[38px] leading-[1.05] text-stone-900 sm:text-[48px]">
          Questions sellers ask
        </h2>
        <div className="divide-y divide-stone-200 border-y border-stone-200">
          {FAQS.map((f, i) => (
            <details key={f.q} className="group py-5" open={i === 0}>
              <summary className="flex cursor-pointer list-none items-start justify-between gap-6 text-[16px] font-medium text-stone-900 [&::-webkit-details-marker]:hidden">
                {f.q}
                <span className="mt-0.5 text-stone-400 transition-transform group-open:rotate-45" aria-hidden="true">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
              </summary>
              <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-stone-600">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
