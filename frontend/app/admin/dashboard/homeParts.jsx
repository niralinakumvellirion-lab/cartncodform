'use client';

import { HOME_TOP_CSS, LOOK_VARS, SHARED_CSS } from '../guide/styles';

/** Small pieces and styles of the Dashboard (phase 157; phase 180: the website's look, like the setup guide). */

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

export function Head({ title, children }) {
  return (
    <div className="dh-head">
      <div style={{ minWidth: 0 }}>
        <h2>{title}</h2>
      </div>
      {children}
    </div>
  );
}

export const HOME_CSS = `${SHARED_CSS}
.dh{${LOOK_VARS};box-sizing:border-box;min-height:100vh;background:#F4F4F2;color:#1C1917;font-size:14px;line-height:21px;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
.dh *{box-sizing:border-box}
.dh-in{max-width:1300px;margin:0 auto;padding:22px 20px 60px 12px;display:flex;flex-direction:column;gap:18px}
.dh h1{margin:0;font-family:var(--disp);font-size:22px;line-height:30px;font-weight:600;letter-spacing:-.025em;color:#0B0B12}
.dh h2{margin:0;font-family:var(--disp);font-size:17px;line-height:24px;font-weight:600;letter-spacing:-.02em}
.dh p{margin:0}
.dh b{font-weight:600}
.dh ul,.dh ol{list-style:none;margin:0;padding:0}
.dh a,.dh button.dh-link{color:#0B0B12;font-weight:500;text-decoration:underline;text-decoration-color:#C9C6C1;text-underline-offset:3px}.dh a:hover,.dh button.dh-link:hover{text-decoration-color:#0B0B12}
.dh button:focus-visible,.dh a:focus-visible{outline:2px solid var(--ind);outline-offset:2px}
.dh-sub{color:#57534E}
.dh-top{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;justify-content:space-between}
.dh-card{background:#fff;border-radius:22px;box-shadow:0 0 0 1px rgba(28,25,23,.08),0 26px 30px -14px rgba(28,25,23,.07);overflow:hidden}
.dh .dh-cardh{padding:20px 22px 8px}
.dh-row{display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start}
.dh-main{flex:999 1 600px;min-width:0;display:flex;flex-direction:column;gap:18px}
.dh-side{flex:1 1 310px;min-width:0;display:flex;flex-direction:column;gap:18px}
.dh-head{padding:14px 22px 10px;min-height:56px;display:flex;gap:12px;justify-content:space-between;align-items:center}
.dh-link{white-space:nowrap;line-height:44px}
button.dh-link{border:0;padding:0;background:none;font-family:inherit;font-size:14px;cursor:pointer}
.dh-btn{min-height:38px;padding:0 18px;border-radius:99px;font-size:14px;font-weight:600;font-family:inherit;cursor:pointer;background:#fff;color:#0B0B12;border:1px solid #D6D3CE}
.dh-btn:hover{background:#F4F3F0}
.dh-btn.is-pri{background:#0B0B12;color:#fff;border-color:#0B0B12}.dh-btn.is-pri:hover{background:#27272F}
.dh-btn:disabled{opacity:.55;cursor:default}
.dh-btn.is-quiet{border-color:transparent;color:#57534E}
.dh-off{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 20px;padding:18px 22px}.dh-off>div{display:flex;gap:8px}.dh-off p{flex-basis:100%;color:#B91C1C}
.dh-box{width:36px;height:36px;border-radius:11px;background:#F4F4F2;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.dh-kpis{display:flex;flex-wrap:wrap;border-bottom:1px solid #EFEDEA}
.dh-kpi{position:relative;flex:1 1 200px;min-width:0;text-align:left;font-size:14px;line-height:20px;font-family:inherit;color:#57534E;padding:20px 22px 18px;border:0;border-left:1px solid #EFEDEA;background:none;display:flex;flex-direction:column;gap:3px}
.dh-kpi:first-child{border-left:0}
.dh-kpi::after{content:"";position:absolute;left:22px;right:22px;bottom:-1px;height:2px;border-radius:2px;background:var(--ind);transform:scaleX(0);transform-origin:0 0;transition:transform .35s var(--ease)}
button.dh-kpi{cursor:pointer}button.dh-kpi:hover{color:#1C1917}button.dh-kpi[aria-pressed=true]{color:#0B0B12}button.dh-kpi[aria-pressed=true]::after{transform:none}
.dh-kpi .n{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 9px;font-size:13px}
.dh-kpi .n>span:first-child{font-family:var(--disp);font-size:34px;line-height:40px;font-weight:600;letter-spacing:-.035em;color:#0B0B12}
.dh-up{color:#15803D;font-weight:500}.dh-down{color:#B91C1C;font-weight:500}
.dh-first{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:18px}
.dh-first .dh-card{min-height:300px}
.dh-kp3{display:grid;grid-template-columns:repeat(3,1fr);padding:22px 0 0}
.dh-kp3>div{padding:0 22px;border-left:1px solid #E7E5E4;color:#57534E}.dh-kp3>div:first-child{border-left:0}
.dh-kp3 b{display:block;margin-top:3px;font-family:var(--disp);font-size:34px;line-height:40px;font-weight:600;letter-spacing:-.035em;color:#0B0B12}
.dh-res{display:flex;flex-direction:column}
.dh-bars{flex:1;min-height:150px;display:flex;align-items:flex-end;gap:8px;padding:26px 24px 24px}
.dh-bars i{flex:1;border-radius:5px;background:linear-gradient(to top,var(--ind),var(--ind2));opacity:.13}
.dh-t{width:100%;border-collapse:separate;border-spacing:0;font-size:14px;line-height:20px;table-layout:fixed}
.dh-t th,.dh-t td{text-align:left;font-weight:400;padding:13px 22px;border-top:1px solid #EFEDEA;overflow-wrap:anywhere}
.dh-t thead th{padding:4px 22px 10px;border-top:0;font-size:13px;line-height:18px;color:#57534E}
.dh-t .r{text-align:right}.dh-t .dh-amt{width:24%}
.dh-t small{display:block;color:#57534E;font-size:13px;line-height:18px}
.dh-chip{display:inline-flex;align-items:center;gap:7px}
.dh .dh-ph{display:none}
.dh-empty{padding:2px 22px 22px;color:#57534E}
.dh-jobs li{display:flex;gap:12px;padding:14px 0;border-top:1px solid #EFEDEA}.dh-jobs li:first-child{border-top:0}
.dh-jobs b{display:block}
.dh-fest li{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid #EFEDEA;min-height:56px}.dh-fest li:first-child{border-top:0}
.dh-fest small{display:block;color:#57534E;font-size:13px;line-height:18px}
.dh-know{padding:18px 22px 22px}.dh-know p{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:0 12px;margin:4px 0 12px}
.dh-know p b{font-family:var(--disp);font-size:34px;line-height:40px;font-weight:600;letter-spacing:-.035em;color:#0B0B12}
.dh-meter{height:8px;border-radius:99px;background:#EFEDEA;overflow:hidden}.dh-meter i{display:block;height:100%;border-radius:99px;background:linear-gradient(to right,var(--ind2),var(--ind))}
.dh-sk{background:#E7E5E4;border-radius:24px;animation:dh-p 1.4s ease-in-out infinite}
@keyframes dh-p{50%{opacity:.55}}
@media(min-width:1620px){.dh-in{max-width:1448px;padding:30px 24px 60px}.dh h1{font-size:26px;line-height:34px}.dh-kpi,.dh-t{font-size:15px}.dh-t th,.dh-t td{padding:14px 22px}}
@media(prefers-reduced-motion:reduce){.dh *{animation:none!important;transition:none!important}}
@media(max-width:1000px){.dh-first{grid-template-columns:minmax(0,1fr)}}
@media(max-width:760px){.dh-first>:last-child{order:-1}.dh-first .dh-card{min-height:0}.dh-bars{display:none}.dh-kp3{padding:20px 0}.dh-kp3>div{padding:0 14px;font-size:13px}.dh-kp3 b{font-size:26px;line-height:32px}.dh .dh-cardh{padding:18px 16px 6px}}
@media(max-width:640px){
.dh-in{padding:12px 14px 36px;gap:14px}.dh h1{font-size:24px}.dh-main,.dh-side{flex-basis:100%;gap:14px}.dh-row{gap:14px}
.dh-kpi{flex:1 1 40%;padding:14px 16px;font-size:13px}.dh-kpi:nth-child(odd){border-left:0}.dh-kpi:nth-child(n+3){border-top:1px solid #EFEDEA}.dh-kpi::after{left:16px;right:16px}
.dh-kpi .n>span:first-child{font-size:26px;line-height:32px}
.dh-head{padding:12px 16px 8px}.dh-t th,.dh-t td{padding:12px 16px}.dh-t thead th{padding:4px 16px 10px}.dh-empty{padding:2px 16px 18px}
.dh-t .dh-amt{width:38%}.dh-wide{display:none!important}.dh .dh-ph{display:block}
.dh-btn{min-height:44px}
}
${HOME_TOP_CSS}`;

/** Two placeholder shapes while the numbers load, so the page does not jump. */
export function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your dashboard" role="status" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="dh-sk" style={{ height: 380 }} />
      <div className="dh-sk" style={{ height: 240 }} />
    </div>
  );
}
