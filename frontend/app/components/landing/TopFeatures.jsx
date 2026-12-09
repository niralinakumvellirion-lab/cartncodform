'use client';

import { whatsappLink, WhatsAppIcon } from './whatsapp';

// The features sellers ask about most. Shown big, with a "Top feature" badge.
const HIGHLIGHTS = [
  {
    icon: '📦',
    badge: 'Most popular',
    title: 'Cash on Delivery Form',
    desc: 'A clean COD order form that opens as a popup right on the product page. Shoppers order in seconds, with phone and pincode checks that cut fake orders and RTO.',
    points: ['Popup COD form on product page', 'Indian pincode & phone checks', 'Optional discount on COD orders'],
    color: 'from-amber-500 to-orange-500',
    tint: 'bg-amber-50 border-amber-200',
  },
  {
    icon: '💸',
    badge: 'More prepaid orders',
    title: 'COD to Prepaid Offer',
    desc: 'Offer a small discount when a COD shopper pays online instead. More prepaid orders, less cash handling and fewer returns.',
    points: ['Discount for paying online', 'Shown at the right moment', 'Store currency, auto-rounded'],
    color: 'from-emerald-500 to-teal-500',
    tint: 'bg-emerald-50 border-emerald-200',
  },
  {
    icon: '🛒',
    badge: 'Bigger orders',
    title: 'Upsell & Quantity Offers',
    desc: 'Buy 2 get 1 free, buy more save more and bundle offers. A tier box in your shop’s own colours plus a cart progress bar that celebrates with confetti when a new discount unlocks.',
    points: ['Buy X get Y & quantity tiers', 'Cart progress bar + confetti', 'Ready-made offer templates'],
    color: 'from-brand to-purple-600',
    tint: 'bg-indigo-50 border-indigo-200',
  },
  {
    icon: '🎮',
    badge: 'New',
    title: 'Play & Win Games',
    desc: 'Turn visitors into buyers with a fun game that gives a real discount. Five games to pick from, with your product photos inside.',
    points: ['Spin the wheel & scratch card', 'Pick a gift box, Find the product', 'Tap the product (20 sec game)'],
    color: 'from-pink-500 to-rose-500',
    tint: 'bg-pink-50 border-pink-200',
  },
  {
    icon: '📏',
    badge: 'New · AI',
    title: 'Find My Size + AI Try-On',
    desc: 'Shoppers answer a few questions and get their size, with AI try-on pictures. Built for Indian wear too: lehenga and chaniya choli charts included.',
    points: ['Size charts incl. lehenga choli', 'AI try-on pictures', 'Fewer size returns'],
    color: 'from-sky-500 to-cyan-500',
    tint: 'bg-sky-50 border-sky-200',
  },
  {
    icon: '🔔',
    badge: 'Recover sales',
    title: 'Web Push + Email Automation',
    desc: 'An AI brain watches every visitor and sends the right push notification or email at the right time: abandoned cart, browse drop, price drop and back in stock.',
    points: ['Abandoned cart recovery', 'AI-written message copy', 'Quiet hours & no spam limits'],
    color: 'from-violet-500 to-fuchsia-500',
    tint: 'bg-violet-50 border-violet-200',
  },
];

export default function TopFeatures() {
  return (
    <section id="top-features" className="py-20 lg:py-28 bg-gradient-to-b from-white via-indigo-50/40 to-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto">
          <span className="inline-flex items-center gap-2 rounded-full bg-brand/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-brand">
            ⭐ Top Features
          </span>
          <h2 className="mt-4 text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-gray-900">
            Everything that grows your store, <span className="bg-gradient-to-r from-brand to-purple-600 bg-clip-text text-transparent">in one app</span>
          </h2>
          <p className="mt-4 text-base sm:text-lg text-gray-600">
            The features Indian D2C sellers use the most, ready to switch on from your Shopify admin. No coding needed.
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {HIGHLIGHTS.map((f) => (
            <div
              key={f.title}
              className={`group relative rounded-3xl border-2 ${f.tint} p-7 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-200 flex flex-col`}
            >
              <div className="flex items-start justify-between gap-3">
                <span className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${f.color} text-2xl shadow-md`}>
                  {f.icon}
                </span>
                <span className={`rounded-full bg-gradient-to-r ${f.color} px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white shadow-sm`}>
                  {f.badge}
                </span>
              </div>
              <h3 className="mt-5 text-xl font-extrabold text-gray-900">{f.title}</h3>
              <p className="mt-2 text-sm text-gray-600 leading-relaxed flex-1">{f.desc}</p>
              <ul className="mt-5 space-y-1.5 text-sm font-semibold text-gray-800">
                {f.points.map((p) => (
                  <li key={p} className="flex items-start gap-2">
                    <span className="mt-0.5 text-emerald-600">✓</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col sm:flex-row items-center justify-center gap-3">
          <a
            href={whatsappLink('setup')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-7 py-3.5 text-base font-bold text-white shadow-lg shadow-emerald-500/25 hover:bg-[#1ebe5b] transition"
          >
            <WhatsAppIcon className="h-5 w-5" />
            Get Help With App Setup
          </a>
          <a
            href="#features"
            className="inline-flex items-center gap-1 rounded-xl border border-gray-300 bg-white px-6 py-3.5 text-base font-semibold text-gray-800 hover:bg-gray-50 transition"
          >
            See all features ↓
          </a>
        </div>
      </div>
    </section>
  );
}
