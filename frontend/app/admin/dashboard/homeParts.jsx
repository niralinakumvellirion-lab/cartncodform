'use client';

/** Small pieces and styles shared by the Dashboard's two views (phase 157). Design: the approved preview. */

const P = {
  bell: <><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  chat: <path d="M21 12a8 8 0 0 1-8 8H4l1.6-3.2A8 8 0 1 1 21 12z" />,
  cart: <><circle cx="9" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" /><path d="M3 4h2.5l2.2 11h10.3l2-8H6.5" /></>,
  cod: <><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /></>,
  tag: <><path d="M3 12V4h8l10 10-8 8L3 12z" /><circle cx="7.5" cy="8.5" r="1" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  img: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 16l5-5 5 5 3-3 5 5" /></>,
  eye: <><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" /></>,
};

export function Icon({ name, color = '#303030', size = 18 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, display: 'block' }}>{P[name] || P.mail}</svg>
  );
}

export const IconBox = ({ name }) => <span className="dh-box"><Icon name={name} /></span>;

export function Head({ title, sub, children }) {
  return (
    <div className="dh-head">
      <div style={{ minWidth: 0 }}>
        <h2>{title}</h2>
        {sub ? <p>{sub}</p> : null}
      </div>
      {children}
    </div>
  );
}

export const HOME_CSS = `
.dh{box-sizing:border-box;min-height:100vh;background:#F1F1F1;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#303030;font-size:13px;line-height:20px;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
.dh *{box-sizing:border-box}
.dh-in{max-width:1120px;margin:0 auto;padding:24px 20px 32px;display:flex;flex-direction:column;gap:16px}
.dh h1{margin:0;font-size:22px;line-height:28px;font-weight:600;letter-spacing:-.01em}
.dh h2{margin:0;font-size:15px;line-height:22px;font-weight:600}
.dh h3{margin:0;font-size:14px;line-height:24px;font-weight:600}
.dh p{margin:0}
.dh b{font-weight:600}
.dh ul,.dh ol{list-style:none;margin:0;padding:0}
.dh a{color:#005BD3;font-weight:600;text-decoration:none}.dh a:hover{color:#00449E;text-decoration:underline}
.dh button:focus-visible,.dh a:focus-visible{outline:2px solid #005BD3;outline-offset:2px}
.dh-sub{color:#616161}
.dh-top{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;justify-content:space-between}
.dh-card{background:#fff;border-radius:12px;box-shadow:0 1px 0 rgba(26,26,26,.07),0 0 0 1px rgba(0,0,0,.06);overflow:hidden}
.dh-row{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}
.dh-main{flex:999 1 600px;min-width:0;display:flex;flex-direction:column;gap:16px}
.dh-side{flex:1 1 310px;min-width:0;display:flex;flex-direction:column;gap:16px}
.dh-head{padding:16px;display:flex;gap:12px;justify-content:space-between;align-items:center}
.dh-head p{margin-top:2px;color:#616161}
.dh-link{white-space:nowrap;line-height:44px}
button.dh-link{border:0;padding:0;background:none;color:#005BD3;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer}button.dh-link:hover{color:#00449E;text-decoration:underline}
.dh-btn{min-height:40px;padding:0 16px;border-radius:10px;font-size:13px;font-weight:600;font-family:inherit;cursor:pointer;background:#fff;color:#303030;border:1px solid #D0D0D0}
.dh-btn:hover{background:#F7F7F7}
.dh-btn.is-pri{background:#303030;color:#fff;border-color:#303030}.dh-btn.is-pri:hover{background:#1A1A1A}
.dh-btn:disabled{opacity:.55;cursor:default}
.dh-box{width:36px;height:36px;border-radius:10px;background:#F3F3F3;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.dh-seg{display:inline-flex;gap:2px;padding:3px;border-radius:11px;background:#E3E3E3}
.dh-seg button{min-height:38px;padding:0 16px;border:0;border-radius:9px;background:transparent;color:#4A4A4A;font-size:13px;font-weight:600;font-family:inherit;cursor:pointer}
.dh-seg button[aria-pressed=true]{background:#fff;color:#303030}
.dh-kpis{display:flex;flex-wrap:wrap;gap:4px;padding:8px;border-bottom:1px solid #EBEBEB}
.dh-kpi{flex:1 1 200px;min-width:0;text-align:left;font-size:13px;line-height:20px;font-family:inherit;color:#303030;padding:14px 16px 12px;border:0;border-radius:10px;background:#fff;display:flex;flex-direction:column;gap:2px}
button.dh-kpi{cursor:pointer}button.dh-kpi:hover{background:#F9F9F9}button.dh-kpi[aria-pressed=true]{background:#F3F3F3}
.dh-kpi .n{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px}
.dh-kpi .n>span:first-child{font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.02em}
.dh-kpi small{font-size:12px;line-height:17px;color:#616161}
.dh-up{color:#1F6B48;font-weight:600}.dh-down{color:#8E1F0B;font-weight:600}
.dh-t{width:100%;border-collapse:separate;border-spacing:0;font-size:13px;line-height:20px;table-layout:fixed}
.dh-t th,.dh-t td{text-align:left;font-weight:400;padding:11px 16px;border-bottom:1px solid #EBEBEB;overflow-wrap:anywhere}
.dh-t thead th{padding:9px 16px;font-size:12px;line-height:18px;font-weight:500;color:#616161;background:#F7F7F7}
.dh-t tbody tr:last-child>*{border-bottom:0}
.dh-t .r{text-align:right}
.dh-t small{display:block;color:#616161;font-size:12px;line-height:17px}
.dh-chip{display:inline-flex;align-items:center;gap:7px}
.dh .dh-ph{display:none}
.dh-empty{padding:6px 16px 20px;color:#616161}
.dh-jobs li{display:flex;gap:12px;padding:14px 0;border-top:1px solid #EBEBEB}.dh-jobs li:first-child{border-top:0}
.dh-jobs b{display:block}
.dh-fest li{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid #EBEBEB;min-height:56px}
.dh-fest small{display:block;color:#616161;font-size:12px;line-height:17px}
.dh-steps li{display:flex;gap:12px;padding:12px}
.dh-steps li.is-now{padding:16px 12px;background:#F7F7F7;border-radius:10px}
.dh-circ{width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-weight:600;font-size:12px;border:1.5px dashed #8A8A8A}
.dh-circ.is-now{border:1.5px solid #303030}.dh-circ.is-done{border:0;background:#29845A}
.dh-feat{display:flex;align-items:center;gap:14px;padding:14px 16px;border-top:1px solid #EBEBEB}
.dh-feat b{display:block}
.dh-gets{border-radius:12px;background:#E3EEE8;padding:18px 16px 16px;display:flex;flex-direction:column;gap:14px}
.dh-gets li{display:flex;gap:12px;padding:14px;background:#fff;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.1),0 0 0 1px rgba(0,0,0,.04)}
.dh-gets b{display:block}
.dh-sk{background:#E8E8E8;border-radius:12px;animation:dh-p 1.4s ease-in-out infinite}
@keyframes dh-p{50%{opacity:.55}}
@media(prefers-reduced-motion:reduce){.dh-sk{animation:none}}
@media(max-width:640px){
.dh-in{padding:20px 12px 32px}.dh-main,.dh-side{flex-basis:100%}
.dh-kpi{flex:1 1 40%;padding:12px}
.dh-wide{display:none!important}.dh .dh-ph{display:block}
.dh-btn{min-height:44px}
}
`;

/** Two placeholder shapes while the numbers load, so the page does not jump. */
export function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your dashboard" role="status" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="dh-sk" style={{ height: 380 }} />
      <div className="dh-sk" style={{ height: 240 }} />
    </div>
  );
}
