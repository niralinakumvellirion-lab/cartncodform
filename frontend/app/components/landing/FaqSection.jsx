import { PHONE_DISPLAY } from './contact';
import { PRICE_MONTHLY, EMAILS_PER_MONTH, SMS_PER_MONTH, EXTRA_SMS, LIVE_APPS, inr } from './content';

export const FAQS = [
  {
    q: 'Can I install it from the Shopify App Store?',
    a: `Not yet. The app is in early access and we add stores one at a time. Request early access or call us on ${PHONE_DISPLAY}, and we set it up on your store with you.`,
  },
  {
    q: `What does ${inr(PRICE_MONTHLY)} a month include?`,
    a: `All ${LIVE_APPS.length} apps on this page, for one store, with ${EMAILS_PER_MONTH.toLocaleString('en-IN')} emails and ${SMS_PER_MONTH} SMS codes a month. SMS codes after that cost ${inr(EXTRA_SMS, 2)} each. The only other cost is WhatsApp messages, and Meta bills those to your own WhatsApp Business account at its own rate.`,
  },
  {
    q: 'How does WhatsApp work and who bills it?',
    a: 'Messages go from your own WhatsApp Business number: an order confirmation when an order comes in, and a cart reminder 5 minutes after a shopper leaves checkout. They go only to shoppers who ticked the WhatsApp box on your store, and a STOP reply stops them. Meta reviews the two messages for your number before the first one goes out, and Meta’s message charges go to your WhatsApp Business account. We add nothing per message. Back in stock alerts on WhatsApp you still send yourself, from the app.',
  },
  {
    q: 'Can it stop fake COD orders?',
    a: 'It stops the easy ones. The COD form takes only real Indian mobile numbers and pincodes on India Post’s list. When you mark an order as refused, later orders from the same phone or address are flagged. A prepaid offer and Partial COD get money paid online before the parcel ships. The COD form can also check the shopper’s phone with a code by SMS before the order is placed.',
  },
  {
    q: 'Do I need to edit my theme code?',
    a: 'No. Everything is added through Shopify’s app embed and app blocks, which you switch on in the theme editor. For the COD button you can also paste the app’s ready prompt into Sidekick in Canvas.',
  },
  {
    q: 'Will it slow down my store?',
    a: 'The storefront scripts load with defer, so they do not hold up your page from showing.',
  },
];

export default function FaqSection() {
  return (
    <section id="faq" className="scroll-mt-16 bg-white">
      {/* One centred column: the heading over the list, so neither side is left empty. */}
      <div className="mx-auto max-w-[800px] px-5 py-12 sm:px-8 lg:py-14">
        <h2 className="text-balance font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] text-[#0B0B12] sm:text-center sm:text-[46px] lg:text-[52px]">
          Questions sellers ask
        </h2>
        <div className="mt-10 divide-y divide-stone-200 border-y border-stone-200 sm:mt-12">
          {FAQS.map((f, i) => (
            <details key={f.q} className="group py-5" open={i === 0}>
              <summary className="flex cursor-pointer list-none items-start justify-between gap-6 text-[16px] font-medium text-[#0B0B12] [&::-webkit-details-marker]:hidden">
                {f.q}
                <span className="mt-0.5 text-stone-400 transition-transform group-open:rotate-45" aria-hidden="true">
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </span>
              </summary>
              <p className="mt-3 max-w-[620px] text-[15px] leading-relaxed text-stone-600">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
