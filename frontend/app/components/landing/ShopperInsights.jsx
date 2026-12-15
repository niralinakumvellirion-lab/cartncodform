import Icon from './icons';
import { Swatch, ProductArt } from './previews';

// What the seller sees about each shopper. Every label below exists in the admin:
// customer profile (admin/screens/CustomerDetail.jsx: details, "What they want", "What's happened"
// timeline events and message statuses) and Insights (product views, time on page, add-to-cart rate).
// The app records events, not screens: the copy must never promise a screen recording.

export const POINTS = [
  'A timeline for each shopper, from first visit to latest order',
  'The products each shopper keeps coming back to',
  'Product views, time on page and add-to-cart rate every week',
  'A short list of shoppers to follow up today',
];

const DETAILS = [
  ['First seen', '3 Dec'],
  ['Last seen', 'Today'],
  ['Orders', '1 order'],
  ['Push', 'Subscribed'],
  ['WhatsApp', 'Opted in'],
];

const WANTS = [
  { name: 'Mirror-work lehenga', seen: 'Viewed 4 times', tone: 'marigold' },
  { name: 'Block-print dupatta', seen: 'Viewed 2 times', tone: 'terracotta' },
];

// Newest first, as in the admin timeline.
export const TIMELINE = [
  { when: 'Today 9:12', what: 'Placed an order', detail: '₹2,499 · Cash on Delivery', dot: '#16a34a' },
  { when: 'Today 9:05', what: 'Clicked', detail: 'Cart reminder · push', dot: '#2563eb' },
  { when: 'Yesterday 19:30', what: 'Delivered', detail: 'Cart reminder · push', dot: '#16a34a' },
  { when: 'Yesterday 18:22', what: 'Added to cart', detail: 'Mirror-work lehenga, M', dot: '#f97316' },
  { when: 'Yesterday 18:15', what: 'Viewed product', detail: 'Mirror-work lehenga', dot: '#4A4A4A' },
  { when: '3 Dec', what: 'Accepted notifications', detail: 'From the push prompt', dot: '#10b981' },
  { when: '3 Dec', what: 'Visited website', detail: 'First visit', dot: '#3b82f6' },
];

const STATS = [
  ['Product views this week', '1,284'],
  ['Add-to-cart rate', '6.8%'],
  ['Time on product page', '1m 42s'],
];

function ShopperMock() {
  return (
    <div className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-[0_20px_40px_-28px_rgba(28,25,23,0.5)]">
      <div className="flex items-center gap-2 border-b border-stone-200 bg-stone-50 px-4 py-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" className="h-5 w-5 rounded" />
        <span className="text-[13px] font-medium text-stone-800">ShopiReachBoost</span>
        <span className="ml-auto text-[11px] text-stone-400">Customers</span>
      </div>

      <div className="grid sm:grid-cols-[0.9fr_1.1fr]">
        {/* The shopper and what they want (the admin's wording) */}
        <div className="border-b border-stone-200 p-5 sm:border-b-0 sm:border-r">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand/10 text-[13px] font-medium text-brand">
              PS
            </span>
            <div>
              <p className="text-[14px] font-medium text-stone-900">Priya S.</p>
              <span className="mt-0.5 inline-block rounded-full bg-[#dbeafe] px-2 py-0.5 text-[10px] font-medium text-[#2563eb]">
                Bought once
              </span>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
            {DETAILS.map(([k, v]) => (
              <div key={k}>
                <dt className="text-stone-500">{k}</dt>
                <dd className="text-stone-900">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 text-[12px] text-stone-500">What they want</p>
          <ul className="mt-2 space-y-2">
            {WANTS.map((p) => (
              <li key={p.name} className="flex items-center gap-2.5">
                <ProductArt tone={p.tone} className="h-9 w-9 shrink-0 overflow-hidden rounded-md" />
                <div className="text-[12px]">
                  <p className="text-stone-900">{p.name}</p>
                  <p className="text-stone-500">{p.seen}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* What's happened */}
        <div className="p-5">
          <p className="text-[12px] text-stone-500">What&rsquo;s happened</p>
          <ol className="mt-3 space-y-2.5">
            {TIMELINE.map((e) => (
              <li key={`${e.when}-${e.what}`} className="flex gap-2.5 text-[12px]">
                <span className="mt-[5px] h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: e.dot }} />
                <div className="min-w-0">
                  <p className="text-stone-900">
                    {e.what} <span className="text-stone-400">· {e.when}</span>
                  </p>
                  <p className="truncate text-stone-500">{e.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>

      {/* Insights strip */}
      <div className="grid grid-cols-3 border-t border-stone-200 bg-stone-50">
        {STATS.map(([k, v], i) => (
          <div key={k} className={`px-3 py-3 sm:px-4 ${i > 0 ? 'border-l border-stone-200' : ''}`}>
            <p className="text-[10px] leading-tight text-stone-500 sm:text-[11px]">{k}</p>
            {/* Sans, not font-display: in Instrument Serif "1m 42s" reads as "lm 42s". */}
            <p className="mt-1.5 text-[17px] font-medium leading-none tabular-nums text-stone-900">{v}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// One of Journey's numbered chapters (`n`), laid out like a flipped Chapter: picture left, text right.
export default function ShopperInsights({ n }) {
  return (
    <section id="shoppers" className="scroll-mt-20 border-b border-stone-200">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1.2fr_1fr] lg:gap-20 lg:py-28">
        <div className="lg:order-2">
          <p className="flex items-baseline gap-3 text-sm text-stone-500">
            {n && <span className="font-display text-[28px] leading-none text-stone-300">{n}</span>}
            Know every shopper
          </p>
          <h2 className="mt-4 font-display text-[38px] leading-[1.05] text-stone-900 sm:text-[48px]">
            See what every shopper looked at and did
          </h2>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-stone-600">
            Each visitor gets a timeline in your admin: the products they viewed, what went into the cart, the
            messages they got and whether they came back to buy. You know who to follow up, and with what.
          </p>
          <ul className="mt-7 space-y-2.5">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-2.5 text-[15px] text-stone-800">
                <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                {p}
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:order-1">
          <Swatch tone="marigold" className="p-5 sm:p-8">
            <ShopperMock />
          </Swatch>
          <p className="mt-4 text-center text-[12px] text-stone-500">
            Example shopper. The app records visits, product views, carts, orders and messages. It does not record
            screens.
          </p>
        </div>
      </div>
    </section>
  );
}
