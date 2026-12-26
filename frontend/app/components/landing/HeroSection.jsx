import { AccessButton } from './Navbar';
import AppIcon from './AppIcon';
import Icon from './icons';
import { WA_MESSAGES, WA_FOOTER } from './WhatsAppChat';
import { WhatsAppIcon } from './whatsapp';
import { ALL_APPS, LIVE_APPS, META_RATE, TYPICAL_RATE, PRICE_MONTHLY, SMS_PER_MONTH, OTP_SMS, EXAMPLE, inr } from './content';

export const HERO_CTA_ID = 'hero-cta';

// The tagline compares like with like: one WhatsApp order update at other apps vs Meta's own price.
export const THEIR_UPDATE = inr(TYPICAL_RATE.utility[1], 2); // ₹0.60, the most other apps charge
export const OUR_UPDATE = `₹${META_RATE.utility}`; // ₹0.115, Meta's India rate, nothing added

// What we are, in words the brand rules allow (docs/claims-and-proof-2027.md): no Meta or Shopify logo without
// their written permission, so only the WhatsApp mark, unchanged and in WhatsApp green, next to its line.
export const HERO_TRUST = ['Built on Meta’s WhatsApp Business Platform', 'Made by a Shopify Partner in Surat'];

// Desktop: the admin as a seller sees it, with the two things that sell it floating on top.
const LIVE_LIST = [
  'COD order form',
  'Partial COD',
  'Fake order check',
  'WhatsApp messages',
  'Web push',
  'Quantity offers',
  'Size finder',
  'Photo reviews',
  'Play and win',
];
const CHART = [34, 46, 40, 58, 52, 66, 61, 74, 70, 86, 80, 94];

function AdminWindow() {
  const live = LIVE_LIST.map((n) => ALL_APPS.find((a) => a.name === n));
  return (
    <div className="relative mx-auto w-full max-w-[600px]">
      <div className="overflow-hidden rounded-[20px] bg-white text-stone-900 shadow-[0_50px_120px_-40px_rgba(79,70,229,0.65)] ring-1 ring-white/15">
        <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-3">
          <span className="flex gap-1.5" aria-hidden="true">
            <i className="h-2.5 w-2.5 rounded-full bg-stone-300" />
            <i className="h-2.5 w-2.5 rounded-full bg-stone-300" />
            <i className="h-2.5 w-2.5 rounded-full bg-stone-300" />
          </span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" className="ml-3 h-5 w-5 rounded" />
          <span className="text-[13px] font-medium">ShopiReachBoost</span>
          <span className="text-[11px] text-stone-400">· Example store</span>
        </div>

        <div className="grid grid-cols-[1fr_210px]">
          <div className="flex flex-col border-r border-stone-200 p-5">
            <div className="grid grid-cols-2 divide-x divide-stone-200">
              <div className="pr-4">
                <p className="text-[11px] text-stone-500">Money earned · this month</p>
                <p className="mt-1 font-display text-[30px] font-semibold leading-none tracking-[-0.03em]">₹38,420</p>
              </div>
              <div className="pl-4">
                <p className="text-[11px] text-stone-500">COD orders · this month</p>
                <p className="mt-1 font-display text-[30px] font-semibold leading-none tracking-[-0.03em]">412</p>
              </div>
            </div>
            {/* grows with the screen's height, so the window fills a taller hero card */}
            <div className="mt-8 flex min-h-[clamp(150px,34vh,300px)] flex-1 items-end gap-[5px]" aria-hidden="true">
              {CHART.map((h, i) => (
                <span key={i} className="flex-1 rounded-[3px] bg-gradient-to-t from-[#4F46E5] to-[#818CF8]" style={{ height: `${h}%`, opacity: 0.45 + i * 0.045 }} />
              ))}
            </div>
          </div>
          <ul className="space-y-[13px] bg-stone-50/70 px-4 pb-6 pt-10">
            {live.map((a) => (
              <li key={a.name} className="flex items-center gap-2.5 text-[12px] text-stone-800">
                <AppIcon app={a} size={22} />
                <span className="truncate">{a.name}</span>
                <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-[#16A34A]" />
              </li>
            ))}
            <li className="pl-[32px] text-[12px] text-stone-400">+{LIVE_APPS.length - live.length} more</li>
          </ul>
        </div>
      </div>

      {/* The real order confirmation template, as the shopper gets it */}
      <div className="absolute -bottom-16 -left-12 w-[290px] overflow-hidden rounded-2xl bg-[#EFEAE2] shadow-[0_30px_60px_-24px_rgba(0,0,0,0.6)] ring-1 ring-black/5">
        <div className="flex items-center gap-2 bg-[#075E54] px-3.5 py-2.5 text-white">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-[11px] font-medium">M</span>
          <span className="text-[12px] font-medium">My store</span>
          <WhatsAppIcon className="ml-auto h-3.5 w-3.5 opacity-80" />
        </div>
        <div className="p-3">
          <div className="rounded-lg rounded-tl-none bg-white px-3 py-2 text-[11.5px] leading-relaxed text-stone-800 shadow-sm">
            <p>{WA_MESSAGES.order_confirmation.text}</p>
            <p className="mt-1 text-[10px] text-stone-500">{WA_FOOTER}</p>
          </div>
        </div>
      </div>

      {/* What that costs: the headline's order update price, times 1,000 */}
      <div className="absolute -right-10 -top-14 w-[226px] rounded-2xl bg-[#0F1A14] p-4 text-white shadow-[0_30px_60px_-24px_rgba(0,0,0,0.7)] ring-1 ring-[#25D366]/30">
        <p className="text-[11px] text-white/55">{EXAMPLE.updates.toLocaleString('en-IN')} order updates</p>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="text-[12px] text-white/70">To Meta</span>
          <span className="font-display text-[22px] font-semibold tracking-[-0.02em]">{inr(EXAMPLE.updates * META_RATE.utility)}</span>
        </div>
        <div className="mt-1 flex items-baseline justify-between">
          <span className="text-[12px] text-white/70">To us</span>
          <span className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[#4ADE80]">₹0</span>
        </div>
      </div>

      {/* The code SMS, as it lands on the shopper's phone. Below 1280 px there is no room beside the WhatsApp card. */}
      <div className="absolute -bottom-16 -right-10 hidden w-[250px] rounded-2xl bg-[#15142B] p-3.5 text-white shadow-[0_30px_60px_-24px_rgba(0,0,0,0.7)] ring-1 ring-[#818CF8]/40 xl:block">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#4F46E5]">
            <Icon name="lock" className="h-3.5 w-3.5" />
          </span>
          <span className="text-[12px] font-medium">SMS · {OTP_SMS.from}</span>
          <span className="ml-auto text-[11px] text-white/45">now</span>
        </div>
        <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-white/75">
          <span className="font-semibold text-white">{OTP_SMS.code}</span> {OTP_SMS.text}
        </p>
      </div>
    </div>
  );
}

// Phone: the whole product as one app folder.
function AppFolder() {
  return (
    <div className="mx-auto w-full max-w-[340px] rounded-[30px] bg-white/[0.06] p-5 ring-1 ring-white/10 backdrop-blur">
      <div className="flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" className="h-5 w-5 rounded" />
        <span className="text-[13px] font-medium text-white/80">ShopiReachBoost</span>
        <span className="ml-auto text-[12px] text-white/45">{LIVE_APPS.length} apps</span>
      </div>
      <ul className="mt-4 grid grid-cols-7 gap-2.5">
        {ALL_APPS.map((a) => (
          <li key={a.name} className={a.soon ? 'opacity-35' : ''} title={a.name}>
            <AppIcon app={a} size={34} solid />
            <span className="sr-only">{a.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-[#0B0B12] text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(55% 55% at 78% 30%, rgba(79,70,229,0.38), transparent 70%), radial-gradient(40% 45% at 8% 100%, rgba(37,211,102,0.14), transparent 70%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage: 'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '72px 72px',
          // no grid line on the very edge, where the card's glass edge starts
          backgroundPosition: '-1px -1px',
          maskImage: 'radial-gradient(ellipse at 60% 40%, #000 20%, transparent 75%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 60% 40%, #000 20%, transparent 75%)',
        }}
      />

      <div className="relative mx-auto max-w-[1200px] px-5 py-12 sm:px-8 lg:grid lg:grid-cols-[1fr_1.05fr] lg:items-center lg:gap-16 lg:py-20">
        <div>
          <ul data-trust="" className="mb-8 flex flex-col gap-2.5 text-[14px] text-white/85 sm:flex-row sm:flex-wrap sm:gap-x-7 lg:mb-10 lg:text-[15px]">
            <li className="flex items-center gap-2.5">
              <WhatsAppIcon className="h-5 w-5 shrink-0 text-[#25D366]" />
              {HERO_TRUST[0]}
            </li>
            <li className="flex items-center gap-2.5">
              <Icon name="check" className="h-5 w-5 shrink-0 text-[#4ADE80]" />
              {HERO_TRUST[1]}
            </li>
          </ul>
          <h1 className="font-display text-[44px] font-semibold leading-[1.0] tracking-[-0.04em] sm:text-[58px] lg:text-[64px]">
            <span className="block">{LIVE_APPS.length} Shopify apps.</span>
            <span className="block">One subscription.</span>
            <span className="mt-5 block text-[30px] tracking-[-0.03em] sm:text-[38px] lg:text-[42px]">
              <span className="bg-gradient-to-r from-[#4ADE80] to-[#22C55E] bg-clip-text text-transparent">WhatsApp</span>{' '}
              <span className="whitespace-nowrap">
                <span className="sr-only">others charge up to </span>
                <s className="text-white/35 decoration-[#F87171] decoration-[2px]">{THEIR_UPDATE}</s>
                <span className="sr-only">, you pay</span>{' '}
                <span className="bg-gradient-to-r from-[#4ADE80] to-[#22C55E] bg-clip-text text-transparent">{OUR_UPDATE}</span>
              </span>
            </span>
            <span className="mt-2 block whitespace-nowrap text-[28px] tracking-[-0.03em] min-[380px]:text-[30px] sm:text-[38px] lg:text-[42px]">
              <span className="bg-gradient-to-r from-[#C7D2FE] to-[#818CF8] bg-clip-text text-transparent">{SMS_PER_MONTH} free OTP SMS</span>{' '}
              <span className="text-[16px] font-normal tracking-normal text-white/55 lg:text-[19px]">/ month</span>
            </span>
          </h1>
          <p className="mt-7 max-w-[540px] text-[17px] leading-relaxed text-white/65 lg:text-[19px]">
            Others charge up to {THEIR_UPDATE} per WhatsApp order update. Here you pay Meta’s own price, and all{' '}
            {LIVE_APPS.length} apps cost {inr(PRICE_MONTHLY)} a month.
          </p>
          <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
            <AccessButton id={HERO_CTA_ID} size="lg" />
            <a
              href="https://demostore.shopireachboost.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[15px] text-white/70 transition-colors hover:text-white"
            >
              Try the demo store
              <Icon name="external" className="h-4 w-4" />
            </a>
          </div>

        </div>

        <div className="mt-12 lg:hidden">
          <AppFolder />
        </div>
        <div className="hidden lg:block">
          <AdminWindow />
        </div>
      </div>
    </section>
  );
}
