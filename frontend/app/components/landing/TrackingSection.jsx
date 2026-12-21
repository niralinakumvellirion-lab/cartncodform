import Icon from './icons';
import { TRACKED } from './content';
import LiveProfile from './LiveProfile';

export default function TrackingSection() {
  return (
    <section id="tracking" className="scroll-mt-16 bg-white">
      <div className="mx-auto grid max-w-[1200px] gap-12 px-5 py-12 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-20 lg:py-14">
        <div className="order-2 lg:order-1">
          <div className="hidden lg:block">
            <LiveProfile />
          </div>
          <div className="lg:hidden">
            <LiveProfile compact />
          </div>
        </div>
        <div className="order-1 lg:order-2">
          <h2 className="text-balance font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] text-[#0B0B12] sm:text-[46px] lg:text-[52px]">
            Every shopper, from first visit to order.
          </h2>
          <ul className="mt-8 divide-y lg:mt-10 divide-stone-100 border-y border-stone-100">
            {TRACKED.map((t) => (
              <li key={t} className="flex items-center gap-3 py-3 text-[15px] text-stone-700 sm:text-[16px] lg:py-4 lg:text-[17px]">
                <Icon name="check" className="h-4 w-4 shrink-0 text-[#4F46E5]" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
