import AppsDirectory from './AppsDirectory';
import { GROUPS, LIVE_APPS } from './content';

export default function AppsSection() {
  return (
    <section id="apps" className="scroll-mt-16 bg-white">
      <div className="mx-auto max-w-[1200px] px-5 py-12 sm:px-8 lg:py-14">
        <div className="lg:flex lg:items-end lg:justify-between lg:gap-12">
          <h2 className="text-balance max-w-[640px] font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] text-[#0B0B12] sm:text-[46px] lg:text-[52px]">
            {LIVE_APPS.length} apps you’d install one by one. <span className="text-stone-400">Here in one plan.</span>
          </h2>
          <ul className="mt-8 hidden flex-wrap gap-x-5 gap-y-2 text-[13px] text-stone-600 lg:mt-0 lg:flex lg:max-w-[420px] lg:justify-end">
            {GROUPS.map((g) => (
              <li key={g.key} className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full" style={{ background: g.color }} />
                {g.name}
              </li>
            ))}
          </ul>
        </div>
        <AppsDirectory />
      </div>
    </section>
  );
}
