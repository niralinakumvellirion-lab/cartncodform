// Phone screens for the marketing page, drawn at a real 412px phone width
// (PhoneFrame scales them down). Each one shows a storefront block of the app on the demo product.
import { ProductArt, TierBox, CartProgress } from './previews';

function ProductPage({ imageH = 412 }) {
  return (
    <div className="bg-white">
      <div className="relative">
        <ProductArt tone="terracotta" className="w-full" style={{ height: imageH }} />
        <div className="absolute bottom-[14px] left-1/2 flex -translate-x-1/2 gap-[6px]">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={`h-[7px] w-[7px] rounded-full ${i === 0 ? 'bg-stone-900' : 'bg-white/80'}`} />
          ))}
        </div>
      </div>
      <div className="px-[18px] pt-[16px]">
        <p className="text-[13px] uppercase tracking-[0.08em] text-stone-500">Rangrez Studio</p>
        <p className="mt-[6px] text-[21px] leading-[1.25] text-stone-900">Muslin cotton Navratri lehenga choli with mirror work</p>
        <p className="mt-[10px] text-[21px] text-stone-900">
          ₹2,499 <span className="ml-[6px] text-[16px] text-stone-400 line-through">₹2,999</span>
          <span className="ml-[8px] text-[15px] text-[#2F5D50]">17% off</span>
        </p>
        <p className="mt-[4px] text-[13px] text-stone-500">Inclusive of all taxes</p>
        <p className="mt-[10px] text-[14px] text-stone-700"><span className="text-[#C9822B]">★★★★★</span> 4.6 · 41 reviews</p>
      </div>
    </div>
  );
}

function Dim() {
  return <div className="absolute inset-0 bg-stone-950/45" />;
}

function Sheet({ children }) {
  return (
    <div className="absolute inset-x-0 bottom-0 rounded-t-[24px] bg-white pb-[34px] shadow-[0_-10px_30px_rgba(0,0,0,0.15)]">
      <div className="mx-auto mt-[10px] h-[5px] w-[40px] rounded-full bg-stone-300" />
      {children}
    </div>
  );
}

const WHEEL = ['#F3E3C3', '#4F46E5', '#F0DDD3', '#2F5D50', '#E7E5E4', '#B4532A'];

export function GameScreen() {
  const bg = `conic-gradient(${WHEEL.map((c, i) => `${c} ${i * 60}deg ${(i + 1) * 60}deg`).join(', ')})`;
  return (
    <div className="relative h-full">
      <ProductPage />
      <Dim />
      <div className="absolute inset-x-[24px] top-[70px] rounded-[24px] bg-white px-[24px] pb-[26px] pt-[28px] text-center shadow-xl">
        <p className="text-[24px] font-medium text-stone-900">Spin to win a discount</p>
        <p className="mt-[6px] text-[15px] text-stone-600">One spin for an extra discount on your order</p>
        <div className="relative mx-auto mt-[22px] h-[230px] w-[230px]">
          <div className="absolute left-1/2 top-[-8px] z-10 h-0 w-0 -translate-x-1/2 border-x-[12px] border-t-[18px] border-x-transparent border-t-stone-900" />
          <div className="h-full w-full rounded-full border-[6px] border-white shadow-[0_10px_24px_-10px_rgba(0,0,0,0.4)]" style={{ background: bg }} />
          <div className="absolute left-1/2 top-1/2 h-[36px] w-[36px] -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-stone-900" />
        </div>
        <div className="mt-[22px] rounded-[12px] border border-stone-300 px-[16px] py-[13px] text-left text-[16px] text-stone-400">Your email</div>
        <div className="mt-[12px] rounded-[12px] bg-stone-900 py-[14px] text-[17px] font-medium text-white">Spin the wheel</div>
        <p className="mt-[14px] text-[14px] text-stone-500">No thanks</p>
      </div>
    </div>
  );
}

export function SizeScreen() {
  return (
    <div className="relative h-full">
      <ProductPage />
      <Dim />
      <Sheet>
        <div className="px-[22px] pt-[18px]">
          <p className="text-[22px] font-medium text-stone-900">Find my size</p>
          <p className="mt-[4px] text-[15px] text-stone-600">Enter your height and weight</p>
          <div className="mt-[16px] grid grid-cols-2 gap-[10px]">
            {[['Height', '5′ 4″'], ['Weight', '58 kg']].map(([l, v]) => (
              <div key={l} className="rounded-[12px] border border-stone-300 px-[14px] py-[10px]">
                <p className="text-[12px] text-stone-500">{l}</p>
                <p className="text-[18px] text-stone-900">{v}</p>
              </div>
            ))}
          </div>
          <div className="mt-[16px] flex items-center gap-[18px] rounded-[16px] bg-[#DDE7DF] p-[18px]">
            <p className="font-display text-[72px] leading-none text-stone-900">M</p>
            <div className="text-[14px] leading-[1.45] text-stone-700">
              <p className="text-[16px] font-medium text-stone-900">Your size</p>
              <p>Blouse fits your bust</p>
              <p>Chaniya touches the floor at your height</p>
            </div>
          </div>
          <div className="mt-[16px] rounded-[12px] bg-stone-900 py-[15px] text-center text-[17px] font-medium text-white">Choose size M</div>
        </div>
      </Sheet>
    </div>
  );
}

export function OfferScreen() {
  return (
    <div className="relative h-full bg-white">
      <ProductPage imageH={250} />
      <div className="px-[18px] pt-[18px]">
        <p className="text-[16px] font-medium text-stone-900">Buy more, save more</p>
        <div className="mt-[10px] text-[15px]">
          <TierBox picked={1} big />
        </div>
        <div className="mt-[16px] rounded-[12px] border border-stone-200 p-[14px] text-[15px]">
          <CartProgress big />
        </div>
      </div>
      {/* sticky add to cart */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-stone-200 bg-white px-[18px] pb-[30px] pt-[12px]">
        <div>
          <p className="text-[18px] text-stone-900">₹4,498</p>
          <p className="text-[13px] text-[#2F5D50]">You save ₹500</p>
        </div>
        <span className="rounded-[12px] bg-brand px-[24px] py-[14px] text-[17px] font-medium text-white">Add 2 to cart</span>
      </div>
    </div>
  );
}

export function CodScreen() {
  return (
    <div className="relative h-full">
      <ProductPage />
      <Dim />
      <Sheet>
        <div className="px-[22px] pt-[18px]">
          <div className="flex items-center justify-between">
            <p className="text-[22px] font-medium text-stone-900">Cash on Delivery</p>
            <span className="text-[26px] leading-none text-stone-400">×</span>
          </div>
          <div className="mt-[14px] space-y-[10px]">
            {[['Full name', 'Priya Sharma'], ['Phone number', '98250 •••••'], ['Pincode', '380015'], ['City', 'Ahmedabad, Gujarat']].map(([l, v]) => (
              <div key={l} className="rounded-[12px] border border-stone-300 px-[14px] py-[9px]">
                <p className="text-[12px] text-stone-500">{l}</p>
                <p className="text-[17px] text-stone-900">{v}</p>
              </div>
            ))}
          </div>
          <div className="mt-[14px] flex items-center justify-between text-[15px] text-stone-700">
            <span>Total, pay on delivery</span>
            <span className="text-[17px] text-stone-900">₹2,499</span>
          </div>
          <div className="mt-[12px] rounded-[12px] bg-stone-900 py-[15px] text-center text-[17px] font-medium text-white">Place order</div>
          <p className="mt-[10px] rounded-[10px] bg-[#DDE7DF] py-[10px] text-center text-[15px] text-[#1E3B33]">Pay online instead and save ₹100</p>
        </div>
      </Sheet>
    </div>
  );
}

function Notice({ title, body, art }) {
  return (
    <div className="rounded-[26px] bg-white/[0.93] p-[16px] shadow-sm backdrop-blur">
      <div className="flex items-center gap-[8px] text-[13px] text-stone-600">
        {/* Chrome delivers web push on Android */}
        <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full" style={{ background: 'conic-gradient(#DB4437 0 120deg, #F4B400 0 240deg, #0F9D58 0)' }}>
          <span className="h-[9px] w-[9px] rounded-full border-2 border-white bg-[#4285F4]" />
        </span>
        Chrome · demostore.shopireachboost.com · now
      </div>
      <div className="mt-[10px] flex gap-[12px]">
        <div className="flex-1">
          <p className="text-[17px] font-medium text-stone-900">{title}</p>
          <p className="mt-[2px] text-[15px] leading-snug text-stone-700">{body}</p>
        </div>
        <ProductArt tone={art} className="h-[60px] w-[60px] shrink-0 rounded-[12px]" />
      </div>
    </div>
  );
}

export function LockScreen() {
  return (
    <div className="relative h-full overflow-hidden" style={{ background: 'linear-gradient(170deg, #3A3566 0%, #26233F 45%, #1B1930 100%)' }}>
      <div
        className="absolute inset-0 opacity-[0.12]"
        style={{ backgroundImage: 'radial-gradient(circle at 16px 16px, #F3E3C3 2.5px, transparent 3px)', backgroundSize: '32px 32px' }}
      />
      <div className="relative px-[16px] pt-[90px]">
        <p className="text-center text-[16px] text-white/80">Sat, 14 Dec</p>
        <p className="mt-[4px] text-center text-[104px] font-light leading-none tracking-[-0.02em] text-white">7:42</p>
        <div className="mt-[48px] space-y-[10px]">
          <Notice title="Priya, your size is back" body="The mirror-work lehenga in M is in stock again." art="terracotta" />
          <Notice title="Price dropped to ₹2,199" body="The block-print dupatta you looked at." art="marigold" />
        </div>
      </div>
      <div className="absolute bottom-[56px] left-1/2 -translate-x-1/2 text-white/80">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z" /></svg>
      </div>
    </div>
  );
}
