// One look for every admin page (phase 191), taken from the Automation page the user approved: the same width, title
// line, white sheet with tabs, round buttons, green switches and dark side. Loaded once, in app/admin/layout.js.
// Sizes follow the window: a phone (<760), Sidekick open or a tablet (<1100), a laptop, a big desktop (1620 and up).
// :where() adds no weight, so a store preview inside a page keeps its own styles.
const icon = (d, w) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='${w}' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='${d}'/%3E%3C/svg%3E")`;
const DOWN = icon('M6 9.500l6 6 6-6', 2);
const TICK = icon('m6 12.500 4 4 8-8.500', 3);

export const lookCss = (font) => `
:root{--lo-font:${font || 'inherit'};--p-font-family-sans:var(--lo-font)}
html,body{background:#F4F4F2!important}ui-save-bar{display:none}
.ad-b,.lo{--disp:var(--font-display),"Inter Tight Fallback",sans-serif;--body:var(--lo-font);--ac:#4F46E5;--ease:cubic-bezier(.2,.8,.2,1);--dn:${DOWN}}
.lo{min-height:100vh;background:#F4F4F2;color:#1C1917;font-family:var(--lo-font);font-size:14px;line-height:20px;-webkit-font-smoothing:antialiased}
:where(.lo,.lo-md) :where(*,*::before,*::after){box-sizing:border-box}
:where(.lo,.lo-md) :where(h1,h2,h3,p,ul,ol,dl,dd,figure){margin:0;padding:0}:where(.lo,.lo-md) :where(ul,ol){list-style:none}
:where(.lo,.lo-md) :where(button,input,textarea,select){font:inherit;letter-spacing:inherit;color:inherit}
:where(.lo,.lo-md) :where(button){padding:0;border:0;background:none;text-align:left;cursor:pointer}
:where(.lo,.lo-md) :where(button,a,select,input,textarea):focus-visible{outline:2px solid #4F46E5;outline-offset:2px}
.lo-in{max-width:1300px;margin:0 auto;padding:22px 20px 96px 12px}
.lo-ic,:where(.lo .au-i){display:block;flex:none;width:18px;height:18px}

/* the line on top */
.lo-top{display:flex;align-items:center;gap:18px;min-height:34px;margin-bottom:14px}
.lo-top h1{flex:none;font-family:var(--disp);font-weight:600;font-size:22px;line-height:30px;letter-spacing:-.025em;color:#0B0B12;white-space:nowrap}
.lo-r{display:flex;align-items:center;justify-content:flex-end;gap:18px;margin-left:auto;min-width:0}
.lo-bk{display:grid;place-items:center;flex:none;width:34px;height:34px;margin:0 -8px 0 -4px;border-radius:50%;background:#E6E4E0;color:#292524;transition:background .16s}.lo-bk:hover{background:#DAD7D2}
.lo-on{display:flex;align-items:center;gap:12px;font-weight:500;white-space:nowrap}

/* controls */
.lo-seg{display:inline-flex;flex:none;padding:3px;border-radius:99px;background:#E6E4E0}
.lo-seg button{height:28px;padding:0 13px;border-radius:99px;font-size:13.5px;font-weight:550;color:#57534E;white-space:nowrap}.lo-seg button.on{background:#fff;color:#0B0B12;box-shadow:0 1px 3px rgba(28,25,23,.14)}
.lo-sel{appearance:none;-webkit-appearance:none;max-width:100%;border:0;background:var(--dn) right 0 center/13px no-repeat;padding:0 20px 0 0;font-weight:500;color:#0B0B12;cursor:pointer;field-sizing:content}
.lo-sw{position:relative;z-index:1;display:block;flex:none;width:36px;height:22px;border-radius:99px;background:#C9C6C1;transition:background .16s}.lo-sw::after{content:"";position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .16s}.lo-sw.on{background:#29845A}.lo-sw.on::after{transform:translateX(14px)}.lo-sw:disabled{opacity:.45;cursor:default}
.lo-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;flex:none;height:38px;padding:0 20px;border-radius:99px;background:#0B0B12;color:#fff;font-weight:600;white-space:nowrap;text-decoration:none;cursor:pointer;transition:background .2s}.lo-btn:hover{background:#2A2A33}.lo-btn:disabled{background:#E7E5E4;color:#6B6560;cursor:default;box-shadow:none}
.lo-btn.is-l{padding:0 17px;background:none;color:#0B0B12;box-shadow:inset 0 0 0 1px #D6D3CE}.lo-btn.is-l:hover{background:#F4F3F0}.lo-btn.is-l:disabled{color:#A8A29E}
.lo-btn.is-w{background:#fff;color:#0B0B12}.lo-btn.is-w:hover{background:#E4E4F4}
.lo-btn.is-s{height:32px;padding:0 15px;font-size:13.5px}
.lo-btn.is-bad{padding:0 17px;background:none;color:#B42318;box-shadow:inset 0 0 0 1px #E8C9C5}.lo-btn.is-bad:hover{background:#FDF3F2}
.lo-a{color:#0B0B12;font-weight:500;text-decoration:underline;text-decoration-color:#C9C6C1;text-underline-offset:3px;cursor:pointer}.lo-a:hover{text-decoration-color:#0B0B12}
.lo-xx{display:grid;place-items:center;flex:none;width:34px;height:34px;border-radius:50%;color:#57534E}.lo-xx:hover{background:#F1F0ED}

/* one line that says what to do next, or what went wrong */
.lo-nx{display:flex;align-items:center;gap:12px;min-height:50px;margin-bottom:14px;padding:8px 8px 8px 16px;border-radius:16px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.08)}.lo-nx>.lo-ic{width:20px;height:20px;color:#16A34A}.lo-nx.is-bad>.lo-ic{color:#C2410C}
.pg-n{min-height:0!important}.pg-n>.lo-in{padding-bottom:0}.pg-n .lo-nx{margin-bottom:0}.pg-n .lo-in>*+*{margin-top:8px}
.lo-nx p{flex:1;min-width:0;color:#57534E}.lo-nx b{font-weight:600;color:#0B0B12}.lo-nx .lo-btn{height:34px;padding:0 18px}
/* the same line inside the sheet, for what belongs to one tab only */
.lo-l>.lo-nx,.lo-l>[role=status]>.lo-nx{margin:0 0 6px;border-radius:14px;background:#F7F6F3;box-shadow:none}

/* the white sheet, its tabs growing out of it */
.lo-wk{position:relative;--h:42px}.lo-wk.is-bare{--h:0px}
.lo-bg{position:absolute;inset:0;pointer-events:none;filter:drop-shadow(0 0 .7px rgba(28,25,23,.34)) drop-shadow(0 26px 30px rgba(28,25,23,.07))}.lo-bg b{position:absolute;inset:var(--h) 0 0;border-radius:22px;background:#fff}.is-first>.lo-bg b{border-top-left-radius:0}
.lo-tabs{position:relative;display:flex;gap:2px;height:var(--h)}
.lo-tb{position:relative;display:flex;align-items:center;gap:8px;padding:0 18px 0 16px;border-radius:13px 13px 0 0;white-space:nowrap;font-weight:550;color:#57534E}
.lo-tb .lo-ic{color:#6B6560}.lo-tb small{font-size:13px;font-weight:500;color:#6B6560;font-variant-numeric:tabular-nums}.lo-tb.on,.lo-tb:hover{color:#0B0B12}.lo-tb.on .lo-ic,.lo-tb:hover .lo-ic{color:var(--c,#4F46E5)}
.lo-tb.on{z-index:1;height:calc(var(--h) + 1px);padding-bottom:1px;background:#fff;filter:drop-shadow(0 0 .7px rgba(28,25,23,.34));clip-path:inset(-3px -14px 0 -14px)}
.lo-tb.on::before,.lo-tb.on::after{content:"";position:absolute;bottom:0;width:12px;height:12px;pointer-events:none}.lo-tb.on::before{right:100%;margin-right:-.5px;background:radial-gradient(circle at 0 0,transparent 11.5px,#fff 12px)}.lo-tb.on::after{left:100%;margin-left:-.5px;background:radial-gradient(circle at 100% 0,transparent 11.5px,#fff 12px)}.is-first .lo-tb.on::before{display:none}
.lo-b{position:relative;padding:12px}.lo-tabs~.lo-b{min-height:460px}.lo-b.has-side{display:grid;grid-template-columns:minmax(0,1fr) 468px;gap:12px;min-height:616px}
.lo-l{display:flex;flex-direction:column;min-width:0}
.lo-card{border-radius:22px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.08),0 26px 30px -14px rgba(28,25,23,.07)}
.lo-stack{display:grid;gap:14px}
.lo-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto;padding:14px 12px 4px}.lo-foot>:only-child{margin-left:auto}.lo-foot.is-stick{position:sticky;z-index:4;bottom:0;margin:auto -12px -12px;padding:14px 24px;border-radius:0 0 22px 22px;background:#fff;box-shadow:0 -1px 0 #EFEDE9}.has-side .lo-foot.is-stick{margin-right:0;border-radius:0 0 0 22px;padding-right:12px}.lo-foot p{margin-right:auto;font-weight:550;color:#0B0B12}.lo-foot p:only-child{margin-left:0}.lo-foot p.lo-er{font-weight:500;color:#B42318}

/* tones */
.t-look{--c:#4F46E5}.t-cart{--c:#E8590C}.t-done{--c:#16A34A}.t-back{--c:#0284C7}.t-offer{--c:#DB2777}

/* one line per thing. .lo-nm covers the whole line, so all of it can be pressed */
.lo-hd{display:flex;align-items:center;gap:12px;height:34px;padding:0 16px 4px 12px;font-size:13.5px;color:#6B6560}.lo-hd>*{white-space:nowrap}
.lo-ro{border-radius:13px}.lo-ro.is-now{box-shadow:inset 0 0 0 1px #4F46E5}
.lo-rw{position:relative;display:flex;align-items:center;gap:12px;min-height:50px;padding:0 16px 0 12px}
.lo-sq{position:relative;display:grid;place-items:center;flex:none;width:32px;height:32px;border-radius:10px;overflow:hidden;background:color-mix(in srgb,var(--c,#57534E) 9%,#fff);color:var(--c,#57534E)}.lo-sq .lo-ic{width:17px;height:17px}.lo-sq img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.lo-nm{flex:1;min-width:0;font-weight:550;color:#0B0B12;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}button.lo-nm::before,a.lo-nm::before{content:"";position:absolute;inset:0;border-radius:13px;transition:background .2s}a.lo-nm{text-decoration:none}
.lo-nm small{display:block;font-size:13px;line-height:18px;font-weight:400;color:#6B6560;overflow:hidden;text-overflow:ellipsis}
.lo-ro:not(.is-now) .lo-rw:hover .lo-nm::before{background:rgba(28,25,23,.035)}.lo-nm:focus-visible{outline:0!important}.lo-nm:focus-visible::before{outline:2px solid #4F46E5;outline-offset:-2px}
.lo-rw>.lo-btn,.lo-rw>.lo-sel,.lo-rw>.lo-a{position:relative;z-index:1}
.lo-co{flex:none;color:#57534E;font-variant-numeric:tabular-nums;white-space:nowrap}.lo-co.is-r{text-align:right}.lo-vl{flex:none;font-weight:550;color:#0B0B12;font-variant-numeric:tabular-nums;white-space:nowrap}
.lo-sub{padding:0 16px 6px 56px;animation:lo-in .26s var(--ease)}.lo-sub>li,.lo-sub>div{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:38px;border-top:1px solid #EFEDE9;color:#57534E}
@keyframes lo-in{from{opacity:0;transform:translateY(-5px)}}
.lo-ch{display:inline-flex;align-items:center;gap:6px;flex:none;padding:0 10px;border-radius:99px;background:#F1F0ED;color:#57534E;font-size:13px;line-height:24px;font-weight:550;white-space:nowrap}.lo-ch.is-ok{background:#E3F5E9;color:#15703A}.lo-ch.is-wait{background:#FEF2D6;color:#8A5300}.lo-ch.is-bad{background:#FDE7E4;color:#B42318}.lo-ch.is-tap{background:#EAE9FD;color:#4338CA}

/* a plain table with many columns */
.lo-t{width:100%;border-collapse:separate;border-spacing:0}.lo-t th{height:34px;padding:0 12px 4px;text-align:left;font-size:13.5px;font-weight:400;color:#6B6560;white-space:nowrap}.lo-t td{height:50px;padding:6px 12px;border-top:1px solid #EFEDE9;color:#57534E}.lo-t td:first-child,.lo-t b{font-weight:550;color:#0B0B12}.lo-t .is-r{text-align:right}

/* settings: a name, then its fields */
.lo-se{padding:18px 12px 20px}.lo-se>.lo-h:last-child{margin-bottom:0}.lo-se+.lo-se{border-top:1px solid #EFEDE9}
.lo-h{display:flex;align-items:center;gap:12px;margin-bottom:14px;font-family:var(--disp);font-weight:600;font-size:17px;line-height:24px;letter-spacing:-.02em;color:#0B0B12}.lo-h h2{font:inherit;letter-spacing:inherit}.lo-h .lo-bk{width:32px;height:32px;margin:-4px -2px}.lo-h .lo-r{gap:12px}.lo-h small{font-family:var(--lo-font);font-size:13.5px;font-weight:400;letter-spacing:0;color:#6B6560}.lo-h>:last-child:not(:first-child):not(small):not(h2){margin-left:auto}.lo-h .lo-r{font-family:var(--lo-font);font-size:14px;font-weight:500;line-height:20px;letter-spacing:0}
.lo-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px}
.lo-f{display:grid;gap:6px;align-content:start;font-weight:550;color:#1C1917}.lo-f>small{font-size:13px;line-height:18px;font-weight:400;color:#6B6560}
.lo-i{display:block;width:100%;height:40px;padding:0 14px;border:1px solid #D6D3CE;border-radius:12px;background:#fff;font-weight:400;font-size:14px;line-height:22px;color:#0B0B12;transition:border-color .16s}.lo-i:hover{border-color:#B9B5AF}.lo-i::placeholder{color:#6F6862}.lo-i[aria-invalid=true]{border-color:#B42318}
textarea.lo-i{height:auto;min-height:92px;padding:9px 14px;resize:vertical}select.lo-i{appearance:none;-webkit-appearance:none;padding-right:36px;background:#fff var(--dn) right 14px center/14px no-repeat;cursor:pointer}
.lo-ix{display:flex;align-items:center;border:1px solid #D6D3CE;border-radius:12px;background:#fff;font-weight:400;color:#6B6560}.lo-ix:focus-within{outline:2px solid #4F46E5;outline-offset:2px}.lo-ix>span{padding:0 0 0 14px}.lo-ix>span:last-child{padding:0 14px 0 0}.lo-ix>.lo-i{border:0;background:none;outline:0!important}
.lo-rd{display:flex;align-items:flex-start;gap:11px;font-weight:500;color:#0B0B12;cursor:pointer}.lo-rd small{display:block;font-size:13px;line-height:18px;font-weight:400;color:#6B6560}
.lo-rd input[type=radio],.lo-rd input[type=checkbox]{appearance:none;-webkit-appearance:none;flex:none;width:18px;height:18px;margin:1px 0 0;border-radius:50%;box-shadow:inset 0 0 0 1.5px #B9B5AF;background:#fff;cursor:pointer;transition:box-shadow .16s}.lo-rd input[type=radio]:checked{box-shadow:inset 0 0 0 5.5px #4F46E5}
.lo-rd input[type=checkbox]{border-radius:6px}.lo-rd input[type=checkbox]:checked{box-shadow:none;background:#0B0B12;position:relative}.lo-rd input[type=checkbox]:checked::after{content:"";position:absolute;inset:0;background:#fff;-webkit-mask:${TICK} 50%/14px no-repeat;mask:${TICK} 50%/14px no-repeat}
.lo-rd.is-box{padding:13px 14px;border-radius:14px;box-shadow:inset 0 0 0 1px #E1DFDB}.lo-rd.is-box:has(input:checked){box-shadow:inset 0 0 0 1px #4F46E5}
.lo-er{color:#B42318}.lo-q{color:#6B6560}

/* numbers in a row */
.lo-nu{display:flex;flex-wrap:wrap;gap:14px 44px;padding:14px 12px 16px}.lo-nu>div{display:flex;flex-direction:column-reverse}.lo-nu dt{font-size:13.5px;line-height:18px;color:#6B6560}.lo-nu dd{font-family:var(--disp);font-weight:600;font-size:25px;line-height:32px;letter-spacing:-.035em;font-variant-numeric:tabular-nums;color:#0B0B12}.lo-nu .is-gr dd{color:#15803D}

/* nothing here yet */
.lo-no{display:grid;justify-items:center;align-content:center;gap:6px;flex:1;min-height:300px;padding:40px 24px;text-align:center;color:#57534E}.lo-no b{font-family:var(--disp);font-weight:600;font-size:19px;line-height:26px;letter-spacing:-.025em;color:#0B0B12}.lo-no p{max-width:400px;text-wrap:balance}.lo-no .lo-btn{margin-top:12px}

/* the dark side: the same ground as the website. What shoppers see stands here */
.lo-dk{position:sticky;top:12px;align-self:start;display:flex;flex-direction:column;align-items:center;gap:18px;height:592px;padding:22px 20px 24px;border-radius:14px;overflow:hidden;isolation:isolate;background:radial-gradient(58% 60% at 74% 34%,rgba(79,70,229,.62),transparent 72%),radial-gradient(46% 52% at 4% 100%,rgba(37,211,102,.2),transparent 70%),#0B0B12;color:#fff}
.lo-dk::before{content:"";position:absolute;z-index:-1;inset:0;opacity:.07;background:linear-gradient(to right,#fff 1px,transparent 1px) -1px -1px/64px 64px,linear-gradient(to bottom,#fff 1px,transparent 1px) -1px -1px/64px 64px;-webkit-mask:radial-gradient(ellipse at 60% 40%,#000 20%,transparent 78%);mask:radial-gradient(ellipse at 60% 40%,#000 20%,transparent 78%)}
.lo-dk.is-auto{height:auto;min-height:592px}
.lo-pc{display:flex;flex-wrap:wrap;justify-content:center;gap:0 22px}.lo-pc button{display:flex;align-items:center;gap:9px;height:30px;white-space:nowrap;font-weight:500;color:rgba(255,255,255,.72)}.lo-pc button.on,.lo-pc button:hover{color:#fff}.lo-pc i{width:16px;height:16px;flex:none;border-radius:50%;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.5);transition:box-shadow .18s}.lo-pc .on i{box-shadow:inset 0 0 0 4.5px #fff}
.lo-dk>.lo-btn:last-child{margin-top:auto}
.lo-fo{position:relative;flex:1;align-self:stretch;min-height:0}.lo-fo .fo{right:50%;top:0;margin-right:-146px;transform-origin:50% 0;transform:none}
.lo-fo+.lo-btn{position:relative;z-index:3}
.lo-dk:has(.lo-fo)::after{content:"";position:absolute;inset:auto 0 0;height:130px;pointer-events:none;background:linear-gradient(transparent,rgba(11,11,18,.9))}
.lo-win{width:100%;border-radius:18px;background:#fff;color:#1C1917;overflow:hidden;box-shadow:0 0 0 1px rgba(255,255,255,.16),0 40px 80px -20px rgba(0,0,0,.75)}

/* while it loads */
.lo-wr{height:14px;border-radius:7px;background:linear-gradient(90deg,#E7E5E1 30%,#F5F4F1 50%,#E7E5E1 70%) 0/300% 100%;animation:lo-w 1.3s linear infinite}@keyframes lo-w{from{background-position:100% 0}to{background-position:0 0}}
.lo-wt{display:grid;gap:26px;align-content:start;min-height:560px;padding:26px 14px}.lo-wt .lo-wr{width:46%}.lo-wt .lo-wr:first-child{width:28%}

/* a window on top of the page */
.lo-mb{position:fixed;z-index:80;inset:0;display:grid;place-items:center;padding:20px;overflow-y:auto;background:rgba(11,11,18,.42);animation:lo-fade .2s}@keyframes lo-fade{from{opacity:0}}
.lo-md{width:100%;max-width:560px;max-height:calc(100vh - 40px);display:flex;flex-direction:column;border-radius:22px;background:#fff;color:#1C1917;font-family:var(--lo-font);font-size:14px;line-height:20px;box-shadow:0 40px 80px -30px rgba(11,11,18,.5);-webkit-font-smoothing:antialiased;outline:0;animation:lo-in .26s cubic-bezier(.2,.8,.2,1)}.lo-md.is-wide{max-width:920px}
.lo-md>header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex:none;height:60px;padding:0 14px 0 22px}.lo-md>header h2{font-family:var(--font-display),"Inter Tight Fallback",sans-serif;font-weight:600;font-size:18px;line-height:24px;letter-spacing:-.02em;color:#0B0B12}
.lo-md>div{flex:1;min-height:0;overflow-y:auto;padding:4px 22px 20px}.lo-md>footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none;padding:14px 22px 18px;border-top:1px solid #EFEDE9}.lo-md>footer>:only-child{margin-left:auto}

/* a big desktop */
@media (min-width:1620px){
.lo-in{max-width:1448px;padding:30px 24px 96px}.lo-top{margin-bottom:18px;font-size:14.5px}.lo-top h1{font-size:26px;line-height:34px}
.lo-wk:not(.is-bare){--h:46px}.lo-tb{gap:9px;padding:0 22px 0 20px;font-size:15px}
.lo-b.has-side{grid-template-columns:minmax(0,1fr) 560px;min-height:824px}.lo-dk{height:800px}.lo-dk.is-auto{height:auto;min-height:800px}
.lo-nx{min-height:52px;margin-bottom:18px;padding:9px 9px 9px 18px;font-size:15px}.lo-stack{gap:18px}
.lo-hd{height:38px}.lo-rw{min-height:54px}.lo-nm{font-size:15px}.lo-nm small{font-size:13.5px}.lo-t td{height:54px}
.lo-fo .fo{transform:scale(1.225)}.lo-dk>.lo-btn{height:42px;padding:0 24px;font-size:14.5px}
}
@media (min-width:1620px) and (max-height:960px){.lo-b.has-side{min-height:704px}.lo-dk{height:680px}.lo-dk.is-auto{height:auto;min-height:680px}}

/* On a computer Shopify's "Work with Sidekick" bar floats over the bottom 62 px of the app: a foot that stays in view stands above it, the sheet's white below it */
@media (min-width:760px){
.lo-foot.is-stick{bottom:72px}.lo-b:has(.lo-foot.is-stick){overflow:clip;border-radius:0 0 22px 22px}.lo-foot.is-stick::after{content:"";position:absolute;z-index:-1;left:0;right:0;top:calc(100% - 22px);height:94px;background:#fff}
.lo-mb{padding-bottom:76px}.lo-md{max-height:calc(100vh - 96px)}
}
/* Sidekick open beside the page, a tablet, a phone: AdminNav's menu stands right over the title */
@media (max-width:1099px){
.lo-in{padding:14px 18px 96px}.lo-top{flex-wrap:wrap;gap:10px 14px;margin-bottom:12px}
.pg-m:has(~.ad-b .lo-top){position:absolute;z-index:6;left:18px;top:14px;padding:0}.pg-m:has(~.ad-b .lo-top.is-sub){display:none}.pg-m~.ad-b .lo-top:not(.is-sub) h1{padding-right:33px;opacity:0;pointer-events:none}
.lo-b.has-side{grid-template-columns:minmax(0,1fr) 304px}.lo-dk{padding:16px 12px 20px}.lo-pc{gap:0 12px}
.lo-tb{padding:0 13px 0 12px}
}
@media (max-width:759px){
.lo-in{padding:12px 14px 36px}.pg-m:has(~.ad-b .lo-top){left:14px;top:12px}.pg-m:has(~.ad-b .lo-top) .hb-b{font-size:24px}.lo-r{gap:12px}.lo-top h1{font-size:24px}
.lo-tabs{flex-wrap:nowrap;gap:8px;height:auto;margin:0 -14px;padding:1px 14px 10px;overflow-x:auto;scrollbar-width:none}.lo-tabs::-webkit-scrollbar{display:none}
.lo-tb,.lo-tb.on{flex:none;height:40px;padding:0 14px;border-radius:99px;background:#fff;filter:none;clip-path:none;box-shadow:0 0 0 1px rgba(28,25,23,.09)}.lo-tb.on{box-shadow:0 0 0 1px #4F46E5}.lo-tb .lo-ic,.lo-tb.on::before,.lo-tb.on::after{display:none}
.lo-wk{--h:50px}.is-first>.lo-bg b,.lo-bg b{border-radius:20px}.lo-b{padding:6px}.lo-tabs~.lo-b,.lo-b.has-side{min-height:0}.lo-b.has-side{display:block}
.lo-dk,.lo-dk.is-auto{position:relative;top:0;height:auto;min-height:420px;margin-top:10px}.lo-dk:has(.lo-fo){height:520px}
.lo-btn{height:42px}.lo-btn.is-s{height:36px}.lo-i{font-size:16px;height:44px}.lo-rw{min-height:56px;padding:8px 10px 8px 8px}.lo-hd{display:none}.lo-top .lo-on.is-q{gap:0;font-size:0}
.lo-nx{flex-wrap:wrap;padding:12px 12px 12px 14px}.lo-nx>.lo-ic{display:none}
.lo-foot{padding:12px 8px 8px}.lo-foot.is-stick,.has-side .lo-foot.is-stick{margin:auto -6px -6px;padding:12px 14px;border-radius:0 0 20px 20px}.lo-se{padding:16px 10px 18px}.lo-nu{gap:14px 28px}
.lo-mb{padding:24px 0 0;place-items:end stretch}.lo-md{max-width:none;max-height:calc(100vh - 24px);border-radius:26px 26px 0 0}
}
@media(prefers-reduced-motion:reduce){.lo *,.lo *::before,.lo *::after,.lo-mb,.lo-md{animation:none!important;transition:none!important}}
`;
