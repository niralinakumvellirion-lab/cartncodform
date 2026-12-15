import { Swatch } from './previews';

// The seller's side: one admin view, then which features matter most per store type.
// Same priority order as the feature chapters (Journey.jsx).
const SWITCHES = [
  ['Cash on Delivery form', true],
  ['Prepaid offer', false],
  ['Web push and email', true],
  ['WhatsApp messages', true],
  ['Quantity offers', true],
  ['Find my size', true],
  ['Play and win', true],
];

const STORES = [
  { name: 'Ethnic wear', tone: '#F0DDD3', picks: ['Find my size with lehenga charts', 'COD form and prepaid offer', 'Buy 2, save more'] },
  { name: 'Beauty and skincare', tone: '#F2DFE2', picks: ['Bundles and buy X get Y', 'Back in stock alerts', 'Play and win for first visits'] },
  { name: 'Jewellery', tone: '#F3E3C3', picks: ['Photo reviews', 'Price drop alerts', 'Prepaid offer on high-value orders'] },
  { name: 'Home and decor', tone: '#DDE7DF', picks: ['Cart progress bar', 'Abandoned cart emails', 'Sticky add to cart'] },
];

function Toggle({ on }) {
  return (
    <span className={`relative inline-block h-5 w-9 rounded-full transition-colors ${on ? 'bg-[#2F5D50]' : 'bg-stone-300'}`}>
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow ${on ? 'left-[18px]' : 'left-0.5'}`} />
    </span>
  );
}

export default function SellerSide() {
  return (
    <>
      <section className="border-b border-stone-200 bg-white">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1.2fr] lg:gap-20 lg:py-28">
          <div>
            <p className="text-sm text-stone-500">Your side</p>
            <h2 className="mt-4 font-display text-[38px] leading-[1.05] text-stone-900 sm:text-[48px]">
              Everything switches on from your Shopify admin
            </h2>
            <p className="mt-5 max-w-md text-[17px] leading-relaxed text-stone-600">
              Turn each part on or off, see a live preview before shoppers do, and check the sales the follow-ups
              brought back. No theme code to edit.
            </p>
          </div>

          <Swatch tone="indigo" className="p-5 sm:p-8">
            <div className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-[0_20px_40px_-28px_rgba(28,25,23,0.5)]">
              <div className="flex items-center gap-2 border-b border-stone-200 bg-stone-50 px-4 py-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png" alt="" className="h-5 w-5 rounded" />
                <span className="text-[13px] font-medium text-stone-800">ShopiReachBoost</span>
                <span className="ml-auto text-[11px] text-stone-400">Shopify admin</span>
              </div>
              <div className="grid sm:grid-cols-[1fr_1fr]">
                <div className="border-b border-stone-200 p-5 sm:border-b-0 sm:border-r">
                  <p className="text-[12px] text-stone-500">Sales brought back · this month</p>
                  <p className="mt-1 font-display text-[40px] leading-none text-stone-900">₹38,420</p>
                  <p className="mt-1 text-[11px] text-stone-500">Example store</p>
                  <div className="mt-5 flex h-20 items-end gap-1.5">
                    {[30, 42, 38, 55, 48, 62, 58, 70, 66, 80, 74, 88].map((h, i) => (
                      <div key={i} className="flex-1 rounded-sm bg-brand/80" style={{ height: `${h}%` }} />
                    ))}
                  </div>
                  <div className="mt-4 space-y-1.5 text-[12px] text-stone-700">
                    <p className="flex justify-between"><span>Push</span><span>₹16,900</span></p>
                    <p className="flex justify-between"><span>Email</span><span>₹13,280</span></p>
                    <p className="flex justify-between"><span>Back in stock</span><span>₹8,240</span></p>
                  </div>
                </div>
                <div className="p-5">
                  <p className="text-[12px] text-stone-500">On your store</p>
                  <ul className="mt-3 space-y-3">
                    {SWITCHES.map(([name, on]) => (
                      <li key={name} className="flex items-center justify-between text-[13px] text-stone-800">
                        {name}
                        <Toggle on={on} />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </Swatch>
        </div>
      </section>

      <section className="border-b border-stone-200">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
          <h2 className="max-w-2xl font-display text-[38px] leading-[1.05] text-stone-900 sm:text-[48px]">
            Made for the stores Indian shoppers love
          </h2>
          <p className="mt-5 max-w-xl text-[17px] text-stone-600">
            Use only what fits your store. Here is where sellers usually start.
          </p>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STORES.map((s, i) => (
              <div key={s.name} className={`rounded-2xl p-6 ${i % 2 === 1 ? 'lg:mt-8' : ''}`} style={{ backgroundColor: s.tone }}>
                <h3 className="font-display text-[26px] leading-tight text-stone-900">{s.name}</h3>
                <ul className="mt-5 space-y-2 text-[14px] text-stone-800">
                  {s.picks.map((p) => (
                    <li key={p} className="border-t border-stone-900/10 pt-2">{p}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
