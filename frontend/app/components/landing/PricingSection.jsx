import Icon from './icons';
import { ACCESS_HREF, PHONE_HREF, PHONE_DISPLAY, PhoneIcon } from './contact';
import { PRICE_MONTHLY, PLAN_POINTS, EXAMPLE, exampleMetaBill, inr } from './content';

export const PRICING_CTA_ID = 'pricing-cta';

export default function PricingSection() {
  const meta = exampleMetaBill();
  return (
    <section id="pricing" className="relative scroll-mt-16 overflow-hidden bg-[#0B0B12] text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(50% 60% at 85% 40%, rgba(79,70,229,0.32), transparent 70%)' }}
      />
      <div className="relative mx-auto grid max-w-[1200px] gap-12 px-5 py-12 sm:px-8 lg:grid-cols-[1fr_480px] lg:items-center lg:gap-20 lg:py-14">
        <div>
          <h2 className="text-balance font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-[46px] lg:text-[52px]">
            One plan. <span className="text-white/45">Every app in it.</span>
          </h2>

          {/* Desktop: what a real month costs, all in */}
          <dl className="mt-12 hidden max-w-[520px] text-[17px] lg:block">
            <div className="flex items-baseline justify-between border-b border-white/10 py-5">
              <dt className="text-white/65">Early access plan</dt>
              <dd className="font-display text-[26px] font-semibold tracking-[-0.02em]">{inr(PRICE_MONTHLY)}</dd>
            </div>
            <div className="flex items-baseline justify-between border-b border-white/10 py-5">
              <dt className="text-white/65">
                WhatsApp to Meta
                <span className="mt-1 block text-[13px] text-white/40">
                  {EXAMPLE.updates.toLocaleString('en-IN')} order updates + {EXAMPLE.reminders} cart reminders
                </span>
              </dt>
              <dd className="font-display text-[26px] font-semibold tracking-[-0.02em]">{inr(meta)}</dd>
            </div>
            <div className="flex items-baseline justify-between pt-6">
              <dt className="text-white">Your month, every app</dt>
              <dd className="font-display text-[44px] font-semibold leading-none tracking-[-0.035em] text-[#4ADE80]">{inr(PRICE_MONTHLY + meta)}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-3xl bg-white/[0.06] p-7 ring-1 ring-white/15 backdrop-blur sm:p-9 lg:rounded-[28px] lg:p-11">
          <p className="text-[15px] font-medium text-white/80 lg:text-[16px]">Early access</p>
          <p className="mt-3 flex items-baseline gap-2 lg:mt-4">
            <span className="font-display text-[56px] font-semibold leading-none tracking-[-0.04em] lg:text-[76px]">{inr(PRICE_MONTHLY)}</span>
            <span className="text-[15px] text-white/55 lg:text-[17px]">/ month</span>
          </p>
          <ul className="mt-7 space-y-3 lg:mt-9 lg:space-y-4">
            {PLAN_POINTS.map((p) => (
              <li key={p} className="flex items-start gap-3 text-[15px] text-white/80 lg:text-[17px]">
                <Icon name="check" className="mt-0.5 h-5 w-5 shrink-0 text-[#4ADE80]" />
                {p}
              </li>
            ))}
          </ul>
          <a
            id={PRICING_CTA_ID}
            href={ACCESS_HREF}
            className="mt-8 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[15px] font-medium text-[#0B0B12] transition hover:bg-white/90 lg:mt-10 lg:h-14 lg:text-[16px]"
          >
            Request early access
            <Icon name="arrow" className="h-[18px] w-[18px]" />
          </a>
          <a href={PHONE_HREF} className="mt-4 flex items-center justify-center gap-2 text-[14px] text-white/65 transition-colors hover:text-white lg:mt-5 lg:text-[15px]">
            <PhoneIcon />
            Or call {PHONE_DISPLAY}
          </a>
        </div>
      </div>
    </section>
  );
}
