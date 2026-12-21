import Icon from './icons';
import { SHOPIFY_FIT } from './content';

export default function ShopifySection() {
  return (
    <section id="shopify" className="scroll-mt-16 bg-[#FAFAF9]">
      <div className="mx-auto max-w-[1200px] px-5 py-12 sm:px-8 lg:py-14">
        <h2 className="text-balance max-w-[720px] font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] text-[#0B0B12] sm:text-[46px] lg:text-[52px]">
          Built into Shopify. <span className="text-stone-400">Not bolted on.</span>
        </h2>
        {/* Phone: one compact row per point. Desktop: a 3 by 2 grid of tiles that fills the card. */}
        <ul className="mt-10 grid overflow-hidden rounded-2xl border border-stone-200 bg-stone-200 sm:grid-cols-2 sm:gap-px lg:mt-12 lg:grid-cols-3 lg:rounded-3xl">
          {SHOPIFY_FIT.map((f, i) => (
            <li
              key={f.title}
              className={`flex gap-4 bg-white px-5 py-5 sm:block sm:p-7 lg:px-8 lg:py-9 ${i > 0 ? 'border-t border-stone-200 sm:border-t-0' : ''}`}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4F46E5] lg:h-12 lg:w-12">
                <Icon name={f.icon} className="h-5 w-5 lg:h-6 lg:w-6" />
              </span>
              <div className="sm:mt-5 lg:mt-7">
                <h3 className="text-[16px] font-semibold text-[#0B0B12] lg:text-[18px]">{f.title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-stone-500 lg:mt-2 lg:text-[15px]">{f.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
