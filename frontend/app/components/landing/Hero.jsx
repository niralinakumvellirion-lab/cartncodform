import { whatsappLink, WhatsAppIcon } from './whatsapp';
import Icon from './icons';
import PhoneFrame from './PhoneFrame';
import { GameScreen, SizeScreen, OfferScreen, CodScreen, LockScreen } from './screens';

// One shopper's visit in five real-size phone screens: the page's signature.
const STEPS = [
  { n: '01', label: 'Arrives', screen: <GameScreen /> },
  { n: '02', label: 'Picks a size', screen: <SizeScreen /> },
  { n: '03', label: 'Adds one more', screen: <OfferScreen /> },
  { n: '04', label: 'Orders', screen: <CodScreen /> },
  { n: '05', label: 'Comes back', screen: <LockScreen />, lock: true },
];

export default function Hero() {
  return (
    <section className="border-b border-stone-200">
      <div className="mx-auto max-w-6xl px-5 pt-16 sm:px-8 lg:pt-24">
        <div className="grid gap-10 lg:grid-cols-[1.25fr_1fr] lg:items-end">
          <div>
            <p className="text-sm text-stone-600">For Indian D2C stores on Shopify</p>
            <h1 className="mt-4 font-display text-[46px] leading-[1.02] text-stone-900 sm:text-[64px] lg:text-[72px]">
              Every visitor is a chance. <span className="text-brand">Stop letting them leave quietly.</span>
            </h1>
          </div>
          <div className="lg:pb-3">
            <p className="text-[17px] leading-relaxed text-stone-600">
              Games, offers and follow-ups that turn a visit into an order, and an order into a repeat.
              Play-and-win discounts, quantity offers, a size finder, a COD form, push and email, in one
              Shopify app.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-4">
              <a
                href={whatsappLink('access')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-3 text-[15px] font-medium text-white hover:bg-brand-dark transition-colors"
              >
                <WhatsAppIcon className="h-[18px] w-[18px]" />
                Get early access on WhatsApp
              </a>
              <a
                href="https://demostore.shopireachboost.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[15px] text-stone-800 underline decoration-stone-300 underline-offset-4 hover:decoration-stone-800 transition-colors"
              >
                Try the demo store
                <Icon name="external" className="h-4 w-4" />
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Journey strip: scrolls sideways on phones */}
      <div className="mx-auto mt-14 max-w-6xl pb-16 lg:pb-24">
        <div className="flex snap-x gap-5 overflow-x-auto px-5 pb-4 pt-1 sm:px-8 lg:justify-between lg:overflow-visible">
          {STEPS.map((s, i) => (
            <a
              key={s.n}
              href={`#chapter-${i + 1}`}
              className={`group shrink-0 snap-start ${i % 2 === 1 ? 'lg:mt-10' : ''}`}
            >
              <div className="lp-anim" style={{ animation: `phoneFloat 6s ease-in-out ${i * 0.7}s infinite` }}>
                <PhoneFrame width={196} mode={s.lock ? 'lock' : 'browser'}>
                  {s.screen}
                </PhoneFrame>
              </div>
              <p className="mt-3 flex items-baseline gap-2 text-[14px] text-stone-900">
                <span className="font-display text-[18px] text-stone-400">{s.n}</span>
                <span className="group-hover:underline underline-offset-4">{s.label}</span>
              </p>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
