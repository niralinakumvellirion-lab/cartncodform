'use client';

// Every feature in the app, in one grid. Top features (see TopFeatures.jsx) carry a star.
const FEATURES = [
  { icon: '📦', title: 'Cash on Delivery form', desc: 'Popup COD order form on the product page.', top: true },
  { icon: '💸', title: 'COD to Prepaid offer', desc: 'Small discount to pay online instead of cash.', top: true },
  { icon: '🛒', title: 'Upsell & quantity offers', desc: 'Buy 2 get 1, buy more save more, bundle offers.', top: true },
  { icon: '🎉', title: 'Cart progress bar', desc: 'Shows the next discount step, confetti on unlock.', isNew: true },
  { icon: '📌', title: 'Sticky add to cart', desc: 'Add to cart bar that stays on screen, phone and computer.', isNew: true },
  { icon: '🎮', title: 'Play & win games', desc: 'Spin wheel, scratch card, gift box and more.', top: true, isNew: true },
  { icon: '📏', title: 'Find my size', desc: 'Size finder with lehenga charts and AI try-on.', top: true },
  { icon: '⭐', title: 'Product reviews', desc: 'Star ratings, photo reviews, verified owner badge.' },
  { icon: '📬', title: 'Back in stock alerts', desc: 'Shoppers leave their email or WhatsApp; alert them when it’s back.' },
  { icon: '📉', title: 'Price drop alerts', desc: 'Tell interested shoppers when the price goes down.' },
  { icon: '🔔', title: 'Web push notifications', desc: 'Reach visitors even without their email or phone.', top: true },
  { icon: '✉️', title: 'Email templates', desc: 'Ready-made emails in your brand colours.' },
  { icon: '🧠', title: 'AI decision brain', desc: 'Decides who gets which message and when.' },
  { icon: '✍️', title: 'AI message copy', desc: 'Writes push and email text in your brand voice.' },
  { icon: '👤', title: 'Customer profiles', desc: 'Visits, cart, orders and messages in one place.' },
  { icon: '📊', title: 'Money dashboard', desc: 'See the sales the app brought back for you.' },
];

export default function AllFeatures() {
  return (
    <section id="features" className="py-20 lg:py-28 bg-white border-y border-gray-100">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto">
          <h2 className="text-xs font-bold uppercase tracking-widest text-brand">All Features</h2>
          <p className="mt-3 text-3xl sm:text-4xl font-extrabold text-gray-900 tracking-tight">
            {FEATURES.length} tools. One app. One bill.
          </p>
          <p className="mt-4 text-base text-gray-600">
            Stop paying for separate COD, upsell, review, size chart and push apps. ShopiReachBoost does it all.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className={`relative rounded-2xl border p-5 transition hover:shadow-md ${
                f.top ? 'border-brand/40 bg-indigo-50/60 ring-1 ring-brand/20' : 'border-gray-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-2xl">{f.icon}</span>
                <div className="flex gap-1">
                  {f.isNew && (
                    <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold uppercase text-white">New</span>
                  )}
                  {f.top && (
                    <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold uppercase text-white">★ Top</span>
                  )}
                </div>
              </div>
              <h3 className="mt-3 text-base font-bold text-gray-900">{f.title}</h3>
              <p className="mt-1 text-sm text-gray-600 leading-snug">{f.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
