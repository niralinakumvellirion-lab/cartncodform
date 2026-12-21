import Icon from './icons';
import { WhatsAppIcon } from './whatsapp';
import { WA_MESSAGES, WA_FOOTER } from './WhatsAppChat';
import { META_RATE, TYPICAL_RATE, EXAMPLE, EXAMPLE_TYPICAL, exampleMetaBill, inr, roundTo } from './content';

// What the code really does (services/whatsappAutomation.js, routes/whatsappWebhook.js).
export const WA_POINTS = [
  // Meta's brand rules: say what it is built on, never "official", "partner" or "powered by"
  'Built on Meta’s WhatsApp Business Platform',
  'From your own WhatsApp Business number',
  'Meta bills your own account',
  'Order confirmation as each order comes in',
  'Cart reminder 5 minutes after checkout',
  'Only to shoppers who ticked the box',
];

const rs = (n, digits = 2) => `₹${n.toFixed(digits)}`;
const range = ([a, b]) => `${rs(a)}–${b.toFixed(2)}`;

export const ROWS = [
  ['Order update', rs(META_RATE.utility, 3), range(TYPICAL_RATE.utility)],
  ['Cart reminder', rs(META_RATE.marketing), range(TYPICAL_RATE.marketing)],
];

export const OURS = inr(exampleMetaBill());
export const THEIRS = `${inr(roundTo(EXAMPLE_TYPICAL[0], 100))}–${inr(roundTo(EXAMPLE_TYPICAL[1], 100)).slice(1)}`;

function Compare() {
  const max = EXAMPLE_TYPICAL[1];
  const pct = (n) => `${Math.max(4, (n / max) * 100)}%`;
  return (
    <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-[0_30px_80px_-50px_rgba(11,11,18,0.35)] sm:p-8">
      <table className="w-full text-left">
        <thead>
          <tr className="text-[12px] text-stone-500">
            <th className="pb-3 font-normal">Per message</th>
            <th className="pb-3 text-right font-medium text-[#15803D]">You pay</th>
            <th className="pb-3 pl-3 text-right font-normal sm:pl-6">Typical app</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100 border-t border-stone-100">
          {ROWS.map(([what, ours, theirs]) => (
            <tr key={what}>
              <td className="py-3.5 text-[14px] text-stone-700 sm:text-[15px]">{what}</td>
              <td className="py-3.5 text-right font-display text-[19px] font-semibold tracking-[-0.02em] text-[#0B0B12] sm:text-[22px]">{ours}</td>
              <td className="py-3.5 pl-3 text-right text-[14px] text-stone-500 sm:pl-6 sm:text-[15px]">{theirs}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-8 border-t border-stone-100 pt-6">
        <p className="text-[15px] font-medium text-[#0B0B12]">
          {EXAMPLE.updates.toLocaleString('en-IN')} order updates + {EXAMPLE.reminders} cart reminders a month
        </p>
        <div className="mt-5 space-y-4">
          <div>
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="text-stone-600">You pay Meta</span>
              <span className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[#15803D]">{OURS}</span>
            </div>
            <div className="mt-2 h-3 rounded-full bg-stone-100">
              <div className="h-3 rounded-full bg-gradient-to-r from-[#22C55E] to-[#16A34A]" style={{ width: pct(exampleMetaBill()) }} />
            </div>
          </div>
          <div>
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="text-stone-600">Typical WhatsApp app</span>
              <span className="font-display text-[20px] font-semibold tracking-[-0.02em] text-stone-700">{THEIRS}</span>
            </div>
            <div className="relative mt-2 h-3 rounded-full bg-stone-100">
              <div
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: '100%',
                  backgroundImage: 'repeating-linear-gradient(135deg, #D6D3D1 0 6px, #E7E5E4 6px 12px)',
                }}
              />
              <div className="absolute inset-y-0 left-0 rounded-full bg-stone-400" style={{ width: pct(EXAMPLE_TYPICAL[0]) }} />
            </div>
          </div>
        </div>
      </div>

      <p className="mt-6 text-[12px] leading-relaxed text-stone-400">
        Before 18% GST. Meta’s India rates, December 2026. Typical: published prices of WhatsApp apps for Shopify,
        with their plan fee.
      </p>
    </div>
  );
}

export default function WhatsAppSection() {
  return (
    <section id="whatsapp" className="scroll-mt-16 bg-[#F5F7F3]">
      <div className="mx-auto grid max-w-[1200px] gap-12 px-5 py-12 sm:px-8 lg:grid-cols-2 lg:items-start lg:gap-20 lg:py-14">
        <div>
          <h2 className="text-balance font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] text-[#0B0B12] sm:text-[46px] lg:text-[52px]">
            WhatsApp at Meta’s price. <span className="text-[#15803D]">We add nothing.</span>
          </h2>
          <ul className="mt-8 space-y-3">
            {WA_POINTS.map((p) => (
              <li key={p} className="flex items-start gap-3 text-[15px] text-stone-700 sm:text-[16px]">
                <Icon name="check" className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A]" />
                {p}
              </li>
            ))}
          </ul>

          {/* Desktop: the cart reminder exactly as the shopper gets it */}
          <div className="mt-10 hidden max-w-[420px] overflow-hidden rounded-2xl bg-[#EFEAE2] ring-1 ring-black/5 lg:block">
            <div className="flex items-center gap-2 bg-[#075E54] px-4 py-2.5 text-white">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-[11px] font-medium">M</span>
              <span className="text-[13px] font-medium">My store</span>
              <WhatsAppIcon className="ml-auto h-4 w-4 opacity-80" />
            </div>
            <div className="p-4">
              <div className="max-w-[92%] rounded-lg rounded-tl-none bg-white px-3.5 py-2.5 text-[13px] leading-relaxed text-stone-800 shadow-sm">
                <p>{WA_MESSAGES.abandoned_cart.text}</p>
                <p className="mt-1 text-[11px] text-stone-500">{WA_FOOTER}</p>
                <p className="text-right text-[10px] text-stone-400">{WA_MESSAGES.abandoned_cart.time}</p>
              </div>
            </div>
          </div>
        </div>

        <Compare />
      </div>
    </section>
  );
}
