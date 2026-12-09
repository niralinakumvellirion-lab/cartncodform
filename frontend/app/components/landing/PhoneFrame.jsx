// A realistic Android phone (Pixel-like, 20:9 screen) for the marketing previews.
// The screen is laid out at a real phone viewport (412 CSS px wide) and scaled down to fit,
// so text, spacing and proportions match what a shopper actually sees.

const VIEW_W = 412; // CSS width of a common Android phone
const BODY_RATIO = 2.13; // outer body height / width (Pixel 8 class)

function StatusBar({ dark = false, time = '9:41' }) {
  const c = dark ? '#fff' : '#1C1917';
  return (
    <div className="relative flex h-[36px] items-center justify-between px-[22px] text-[14px] font-medium" style={{ color: c }}>
      <span>{time}</span>
      {/* punch-hole camera */}
      <span className="absolute left-1/2 top-[9px] h-[18px] w-[18px] -translate-x-1/2 rounded-full bg-black ring-[3px] ring-black/80" />
      <span className="flex items-center gap-[6px]">
        {/* signal */}
        <svg width="17" height="12" viewBox="0 0 17 12" fill={c}><path d="M1 9h2.5v3H1zM5.5 6.5H8V12H5.5zM10 4h2.5v8H10zM14.5 1H17v11h-2.5z" /></svg>
        {/* wifi */}
        <svg width="16" height="12" viewBox="0 0 16 12" fill={c}><path d="M8 12L0 3.2C2.2 1.2 5 0 8 0s5.8 1.2 8 3.2L8 12z" /></svg>
        {/* battery */}
        <svg width="24" height="12" viewBox="0 0 24 12" fill="none"><rect x="0.5" y="0.5" width="20" height="11" rx="2.5" stroke={c} opacity="0.5" /><rect x="2" y="2" width="14" height="8" rx="1.5" fill={c} /><rect x="21.5" y="4" width="2" height="4" rx="1" fill={c} opacity="0.5" /></svg>
      </span>
    </div>
  );
}

function ChromeBar({ url }) {
  return (
    <div className="flex h-[56px] items-center gap-[12px] border-b border-stone-200 bg-white px-[14px]">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#57534E" strokeWidth="2" strokeLinecap="round"><path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z" /></svg>
      <div className="flex h-[40px] flex-1 items-center gap-[8px] rounded-full bg-[#F1F0EE] px-[14px] text-[15px] text-stone-700">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#57534E" strokeWidth="2.2" strokeLinecap="round"><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 018 0v3" /></svg>
        <span className="truncate">{url}</span>
      </div>
      <span className="flex h-[22px] w-[22px] items-center justify-center rounded-[5px] border-2 border-stone-600 text-[11px] font-semibold text-stone-700">3</span>
      <svg width="4" height="18" viewBox="0 0 4 18" fill="#57534E"><circle cx="2" cy="2" r="2" /><circle cx="2" cy="9" r="2" /><circle cx="2" cy="16" r="2" /></svg>
    </div>
  );
}

/**
 * width: outer body width in px.
 * mode: 'browser' (status bar + Chrome) or 'lock' (status bar only, light icons, content fills screen).
 */
export default function PhoneFrame({ width = 280, mode = 'browser', url = 'demostore.shopireachboost.com', time, children, className = '' }) {
  const clock = time || (mode === 'lock' ? '7:42' : '9:41');
  const height = Math.round(width * BODY_RATIO);
  const bezel = Math.max(5, Math.round(width * 0.03));
  const radius = Math.round(width * 0.135);
  const screenW = width - bezel * 2;
  const screenH = height - bezel * 2;
  const scale = screenW / VIEW_W;
  const viewH = Math.round(screenH / scale);

  return (
    <div className={`relative shrink-0 ${className}`} style={{ width, height }}>
      {/* side buttons: power + volume on the right edge */}
      <span className="absolute rounded-r-[2px] bg-[#2A2A2C]" style={{ right: -2, top: height * 0.2, width: 3, height: height * 0.075 }} />
      <span className="absolute rounded-r-[2px] bg-[#2A2A2C]" style={{ right: -2, top: height * 0.31, width: 3, height: height * 0.13 }} />

      {/* body: satin aluminium edge, black glass */}
      <div
        className="absolute inset-0"
        style={{
          borderRadius: radius,
          background: 'linear-gradient(150deg, #4A4A4D 0%, #1F1F21 18%, #2B2B2E 55%, #121214 100%)',
          boxShadow:
            'inset 0 0 0 1px rgba(255,255,255,0.10), inset 0 0 0 2px rgba(0,0,0,0.6), 0 2px 4px rgba(28,25,23,0.18), 0 30px 60px -30px rgba(28,25,23,0.55)',
          padding: bezel,
        }}
      >
        <div className="relative h-full w-full overflow-hidden bg-white" style={{ borderRadius: radius - bezel }}>
          <div style={{ width: VIEW_W, height: viewH, transform: `scale(${scale})`, transformOrigin: 'top left' }} className="relative flex flex-col">
            {mode === 'lock' ? (
              <div className="relative flex h-full flex-col">
                <div className="absolute inset-x-0 top-0 z-10">
                  <StatusBar dark time={clock} />
                </div>
                {children}
              </div>
            ) : (
              <>
                <div className="bg-white">
                  <StatusBar time={clock} />
                </div>
                <ChromeBar url={url} />
                <div className="relative flex-1 overflow-hidden">{children}</div>
              </>
            )}
            {/* gesture bar */}
            <div className="pointer-events-none absolute bottom-[10px] left-1/2 h-[5px] w-[110px] -translate-x-1/2 rounded-full" style={{ background: mode === 'lock' ? 'rgba(255,255,255,0.8)' : 'rgba(28,25,23,0.85)' }} />
          </div>
          {/* faint glass reflection */}
          <div className="pointer-events-none absolute inset-0" style={{ borderRadius: radius - bezel, background: 'linear-gradient(115deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0) 28%)' }} />
        </div>
      </div>
    </div>
  );
}
