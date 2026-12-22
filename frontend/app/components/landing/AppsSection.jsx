import AppsDirectory from './AppsDirectory';
import { LIVE_APPS } from './content';

export default function AppsSection() {
  return (
    <section id="apps" className="scroll-mt-16 bg-white">
      <div className="mx-auto max-w-[1200px] px-5 py-12 sm:px-8 lg:py-14">
        <AppsDirectory
          title={
            <h2 className="text-balance max-w-[640px] font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] text-[#0B0B12] sm:text-[46px] lg:text-[52px]">
              {LIVE_APPS.length} apps you’d install one by one. <span className="text-stone-400">Here in one plan.</span>
            </h2>
          }
        />
      </div>
    </section>
  );
}
