// Storefront moments drawn in HTML for the marketing page. They mirror what the app's
// own storefront blocks show; nothing here talks to the backend.

// Fabric-swatch panel behind each preview: a warm ground with a faint block-print dot pattern.
const SWATCHES = {
  marigold: { bg: '#F3E3C3', a: '#C9822B', b: '#8C3B1F' },
  indigo: { bg: '#E3E2F3', a: '#4F46E5', b: '#2E2A6B' },
  terracotta: { bg: '#F0DDD3', a: '#B4532A', b: '#5E2A17' },
  leaf: { bg: '#DDE7DF', a: '#2F5D50', b: '#1E3B33' },
  rose: { bg: '#F2DFE2', a: '#B23A5A', b: '#5C1D2E' },
};

export function Swatch({ tone = 'marigold', className = '', children }) {
  const s = SWATCHES[tone];
  return (
    <div className={`relative overflow-hidden rounded-2xl ${className}`} style={{ backgroundColor: s.bg }}>
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.18]"
        style={{
          backgroundImage: `radial-gradient(circle at 14px 14px, ${s.a} 2.5px, transparent 3px), radial-gradient(circle at 0 0, ${s.b} 1.5px, transparent 2px)`,
          backgroundSize: '28px 28px, 28px 28px',
        }}
      />
      <div className="relative">{children}</div>
    </div>
  );
}

// Plain product photo stand-in in the same textile language.
export function ProductArt({ tone = 'terracotta', className = 'h-40', style }) {
  const s = SWATCHES[tone];
  return (
    <div className={`relative ${className}`} style={{ backgroundColor: s.bg, ...style }}>
      <div
        className="absolute inset-0 opacity-60"
        style={{
          backgroundImage: `radial-gradient(circle at 10px 10px, ${s.a} 2px, transparent 2.5px), radial-gradient(circle at 0 0, ${s.b} 1.5px, transparent 2px)`,
          backgroundSize: '20px 20px, 20px 20px',
        }}
      />
    </div>
  );
}


export function Card({ children, className = '' }) {
  return (
    <div className={`rounded-xl border border-stone-200 bg-white shadow-[0_12px_32px_-20px_rgba(28,25,23,0.35)] ${className}`}>
      {children}
    </div>
  );
}

export function TierBox({ picked = 1, compact = false, big = false }) {
  const rows = [
    ['Buy 1', '₹2,499'],
    ['Buy 2, save 10%', '₹4,498'],
    ['Buy 3, save 15%', '₹6,372'],
  ];
  const pad = compact ? 'px-2.5 py-1.5' : big ? 'px-4 py-3.5' : 'px-3.5 py-2.5';
  return (
    <div className={`rounded-lg border border-stone-200 ${compact ? 'text-[9px]' : big ? 'text-[16px]' : 'text-[13px]'}`}>
      {rows.map(([l, p], i) => (
        <div
          key={l}
          className={`flex items-center justify-between ${pad} ${i > 0 ? 'border-t border-stone-200' : ''} ${
            i === picked ? 'bg-brand/[0.06] font-medium text-stone-900 ring-1 ring-inset ring-brand/50' : 'text-stone-700'
          }`}
        >
          <span className="flex items-center gap-2">
            <span className={`inline-block rounded-full border ${compact ? 'h-2 w-2' : 'h-3 w-3'} ${i === picked ? 'border-brand bg-brand' : 'border-stone-300'}`} />
            {l}
          </span>
          <span>{p}</span>
        </div>
      ))}
    </div>
  );
}

export function CartProgress({ compact = false, big = false }) {
  return (
    <div className={compact ? 'text-[9px]' : big ? 'text-[16px]' : 'text-[13px]'}>
      <p className="text-stone-800">
        Add <span className="font-medium">₹400</span> more to save 15%
      </p>
      <div className={`mt-1.5 rounded-full bg-stone-200 ${compact ? 'h-1' : 'h-1.5'}`}>
        <div className="h-full w-[78%] rounded-full bg-brand" />
      </div>
      {!compact && (
        <div className={`mt-1.5 flex justify-between text-stone-500 ${big ? 'text-[13px]' : 'text-[11px]'}`}>
          <span>10% off</span>
          <span>15% off</span>
          <span>Free gift</span>
        </div>
      )}
    </div>
  );
}

export function CodForm({ compact = false }) {
  const fields = [
    ['Full name', 'Priya Sharma'],
    ['Phone', '98250 •••••'],
    ['Pincode', '380015 · Ahmedabad'],
  ];
  return (
    <div className={compact ? 'p-2.5 text-[9px]' : 'p-5 text-[13px]'}>
      <p className={`font-medium text-stone-900 ${compact ? '' : 'text-[15px]'}`}>Cash on Delivery</p>
      <div className={compact ? 'mt-1.5 space-y-1' : 'mt-3 space-y-2'}>
        {fields.map(([l, v]) => (
          <div key={l} className={`rounded-md border border-stone-200 ${compact ? 'px-2 py-1' : 'px-3 py-2'}`}>
            {!compact && <p className="text-[10px] text-stone-500">{l}</p>}
            <p className="text-stone-900">{v}</p>
          </div>
        ))}
      </div>
      <div className={`rounded-md bg-stone-900 text-center font-medium text-white ${compact ? 'mt-1.5 py-1.5' : 'mt-3 py-2.5'}`}>
        Place order · ₹2,499
      </div>
      <p className={`text-center text-[#2F5D50] ${compact ? 'mt-1' : 'mt-2 text-[12px]'}`}>Pay online instead and save ₹100</p>
    </div>
  );
}


