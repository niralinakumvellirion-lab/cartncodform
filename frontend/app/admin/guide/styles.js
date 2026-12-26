// Phase 180: the setup guide, Home's new parts and the walkthrough, in the website's look (app/components/landing).
// Class names start with g- (shared), gd- (guide), gh- (Home), gt- (walkthrough). The approved preview:
// docs/previews/setup-guide.

/** Colours and type. The font files come from the class names in font.js. */
export const LOOK_VARS = '--ink:#0B0B12;--ind:#4F46E5;--ind2:#818CF8;--line:rgba(255,255,255,.12);--dim:rgba(255,255,255,.66);--disp:var(--font-display),"Inter Tight Fallback",sans-serif;--ease:cubic-bezier(.2,.8,.2,1);--spring:cubic-bezier(.3,1.5,.5,1)';

export const SHARED_CSS = `
.g-svg{display:block;width:18px;height:18px;flex:none}
.g-ic{display:inline-flex;align-items:center;justify-content:center;flex:none;width:34px;height:34px;border-radius:10px;background:var(--c);color:#fff}
.g-pill{display:inline-flex;align-items:center;justify-content:center;gap:10px;height:50px;padding:0 24px;border:0;border-radius:99px;font:inherit;font-weight:500;font-size:16px;line-height:1;background:#fff;color:var(--ink);cursor:pointer;white-space:nowrap;transition:transform .25s var(--ease),background .2s}
.g-pill .g-svg{transition:transform .25s var(--ease)}
.g-pill:hover{background:#E9E9F2}.g-pill:hover .g-svg{transform:translateX(3px)}.g-pill:active{transform:scale(.97)}
.g-pill:disabled{background:rgba(255,255,255,.16);color:rgba(255,255,255,.55);cursor:default}.g-pill:disabled .g-svg{transform:none}
.g-pill.is-busy{background:rgba(255,255,255,.16);color:#fff}
.g-ghost{height:50px;padding:0 4px;border:0;background:none;font:inherit;font-size:16px;color:var(--dim);cursor:pointer;white-space:nowrap}
.g-ghost:hover{color:#fff}.g-ghost:disabled{visibility:hidden}
.g-spin{width:16px;height:16px;border-radius:50%;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;animation:g-spin .8s linear infinite}
@keyframes g-spin{to{transform:rotate(1turn)}}
@keyframes g-in{from{opacity:0;transform:translateY(16px)}}
`;

export const GUIDE_CSS = `
.gd{${LOOK_VARS};position:fixed;inset:0;z-index:900;overflow:hidden;background:#0B0B12;color:#fff;font-size:15px;line-height:1.5;color-scheme:dark;-webkit-font-smoothing:antialiased}
.gd *,.gd *::before,.gd *::after{box-sizing:border-box}
.gd h1,.gd p,.gd ul{margin:0;padding:0}.gd ul{list-style:none}
.gd button,.gd input{font-family:inherit;letter-spacing:inherit}
.gd button:focus-visible,.gd input:focus-visible{outline:2px solid var(--ind2);outline-offset:3px}
.gd-fit{position:absolute;left:0;top:0;transform-origin:0 0;isolation:isolate}
.gd-fit>canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.gd-back{z-index:0}.gd-front{z-index:3}
.gd-in{position:absolute;inset:0;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px}
.gd-brand{display:flex;align-items:center;gap:10px;font-weight:600;font-size:16px;letter-spacing:-.01em}
.gd-brand img{width:30px;height:30px;border-radius:8px;display:block}
.gd-card{position:relative;width:min(1220px,calc(100% - 72px));height:min(690px,calc(100% - 118px));border-radius:36px;overflow:hidden;display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);
 background:radial-gradient(52% 62% at 80% 42%,rgba(79,70,229,.42),transparent 72%),radial-gradient(40% 45% at 4% 104%,rgba(37,211,102,.13),transparent 70%),var(--ink)}
.gd-card::before{content:"";position:absolute;inset:0;opacity:.06;background-image:linear-gradient(to right,#fff 1px,transparent 1px),linear-gradient(to bottom,#fff 1px,transparent 1px);background-size:72px 72px;background-position:-1px -1px;-webkit-mask-image:radial-gradient(ellipse at 70% 40%,#000 20%,transparent 75%);mask-image:radial-gradient(ellipse at 70% 40%,#000 20%,transparent 75%);pointer-events:none}
.gd.is-flat .gd-card{box-shadow:inset 0 0 0 1px rgba(255,255,255,.16)}
.gd-panel{position:relative;z-index:2;padding:52px 20px 44px 56px;display:flex;flex-direction:column;gap:30px;overflow-y:auto;scrollbar-width:none}
.gd-panel::-webkit-scrollbar{display:none}
.gd-panel>*{animation:g-in .55s var(--ease) both}
.gd-panel>:nth-child(2){animation-delay:60ms}.gd-panel>:nth-child(3){animation-delay:120ms}.gd-panel>:nth-child(4){animation-delay:180ms}
.gd-panel h1{font-family:var(--disp);font-weight:600;font-size:50px;line-height:1.02;letter-spacing:-.04em;text-wrap:balance;color:#fff}
.gd-panel h1 span{display:block;color:rgba(255,255,255,.42)}
.gd-panel.is-step h1{margin-top:auto;font-size:54px}
.gd-foot{margin-top:auto;display:flex;align-items:center;gap:22px;padding-top:6px}
.gd-foot>:first-child{margin-right:auto}
.gd-err{color:#FCA5A5;font-size:15px}

/* what they want: one hairline grid, like the website's apps grid */
.gd-pick{flex:0 1 340px;min-height:248px;display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:1fr;border:1px solid var(--line);border-radius:22px;overflow:hidden}
.gd-pick>button{position:relative;display:flex;align-items:center;gap:13px;min-width:0;padding:0 18px;border:0;border-top:1px solid var(--line);margin-top:-1px;background:none;color:#fff;text-align:left;font-weight:500;font-size:16px;cursor:pointer}
.gd-pick>button:nth-child(odd){border-right:1px solid var(--line)}
.gd-pick>button>.gd-t{flex:1;min-width:0}
.gd-pick>button::after{content:"";position:absolute;inset:0;border:1px solid transparent;transition:border-color .2s;pointer-events:none}
.gd-pick>button:nth-child(even)::after{left:-1px}
.gd-pick>button[aria-checked=true]::after{border-color:var(--ind2)}
.gd-pick>button:nth-child(1)::after{border-radius:21px 0 0 0}.gd-pick>button:nth-child(2)::after{border-radius:0 21px 0 0}
.gd-pick:not(.has-text)>button:nth-child(7)::after{border-radius:0 0 0 21px}.gd-pick:not(.has-text)>button:nth-child(8)::after{border-radius:0 0 21px 0}
.gd-pick>button:focus-visible{outline-offset:-4px;border-radius:20px}
.gd-dot{width:20px;height:20px;border-radius:50%;border:1.5px solid rgba(255,255,255,.4);display:grid;place-items:center;flex:none;transition:border-color .2s}
.gd-dot::after{content:"";width:10px;height:10px;border-radius:50%;background:var(--ind2);transform:scale(0);transition:transform .3s var(--spring)}
[aria-checked=true]>.gd-dot{border-color:var(--ind2)}[aria-checked=true]>.gd-dot::after{transform:none}
.gd-pick>input{grid-column:1/-1;min-width:0;padding:0 18px;border:0;border-top:1px solid var(--line);background:none;color:#fff;font-size:16px}
.gd-pick>input:focus-visible{outline:0}.gd-pick>input::placeholder{color:rgba(255,255,255,.5)}

/* steps */
.gd-bar{display:flex;gap:6px;max-width:300px}
.gd-bar i{height:4px;flex:1;border-radius:4px;background:rgba(255,255,255,.16);overflow:hidden}
.gd-bar i::after{content:"";display:block;height:100%;border-radius:4px;background:var(--ind2);transform:scaleX(0);transform-origin:0 0;transition:transform .5s var(--ease)}
.gd-bar i.is-on::after{transform:none}
.gd-opts{border:1px solid var(--line);border-radius:22px}
.gd-opts>li{border-top:1px solid var(--line)}.gd-opts>li:first-child{border-top:0}
.gd-row{display:flex;align-items:center;gap:14px;min-height:66px;padding:0 18px;font-size:16px;font-weight:500}
.gd-row>.gd-t{flex:1;min-width:0}
.gd-sw{position:relative;width:44px;height:26px;padding:0;border:0;border-radius:26px;background:rgba(255,255,255,.2);flex:none;cursor:pointer;transition:background .25s}
.gd-sw::before{content:"";position:absolute;inset:-10px}
.gd-sw::after{content:"";position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:transform .3s var(--spring)}
.gd-sw[aria-checked=true]{background:var(--ind)}.gd-sw[aria-checked=true]::after{transform:translateX(18px)}
.gd-rng{display:block;padding:18px 20px 16px}
.gd-rng>span{display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-size:16px;font-weight:500}
.gd-rng b{font-family:var(--disp);font-weight:600;font-size:24px;line-height:1;letter-spacing:-.02em}
.gd-rng input{-webkit-appearance:none;appearance:none;display:block;width:100%;height:28px;margin:6px 0 0;padding:0;background:none;cursor:pointer}
.gd-rng input::-webkit-slider-runnable-track{height:6px;border-radius:6px;background:linear-gradient(to right,var(--ind2) var(--p),rgba(255,255,255,.18) var(--p))}
.gd-rng input::-moz-range-track{height:6px;border-radius:6px;background:linear-gradient(to right,var(--ind2) var(--p),rgba(255,255,255,.18) var(--p))}
.gd-rng input::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;margin-top:-8px;border-radius:50%;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.5);transition:transform .2s var(--spring)}
.gd-rng input::-moz-range-thumb{width:22px;height:22px;border:0;border-radius:50%;background:#fff}
.gd-rng input:active::-webkit-slider-thumb{transform:scale(1.2)}
.gd-kinds{display:flex;flex-wrap:wrap;gap:0 22px;padding:0 18px 10px}
.gd-kinds button{display:inline-flex;align-items:center;gap:9px;height:44px;padding:0;border:0;background:none;color:#fff;font-size:15px;cursor:pointer}
.gd-kinds .gd-dot{width:18px;height:18px}.gd-kinds .gd-dot::after{width:9px;height:9px}
.gd-ok{display:inline-flex;align-items:center;gap:12px;font-size:18px;font-weight:500}
.gd-ok b{width:30px;height:30px;border-radius:50%;background:#16A34A;display:grid;place-items:center;flex:none;animation:gd-pop .5s var(--spring) both}
@keyframes gd-pop{from{transform:scale(0)}}
.gd-wait{color:var(--dim)}
.gd-code{display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.gd-code input{width:200px;height:56px;padding:0 18px;border:1px solid rgba(255,255,255,.3);border-radius:16px;background:none;color:#fff;font-family:var(--disp);font-weight:600;font-size:26px;letter-spacing:.14em}

/* the seller's own shop, live */
.gd-shop{position:relative;z-index:1;perspective:1400px;line-height:1.35}
.gd-tilt{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateX(var(--rx,0deg)) rotateY(var(--ry,-6deg));transition:transform .5s var(--ease)}
.gd-ph{position:absolute;left:50%;top:50%;width:308px;height:624px;margin:-312px 0 0 -154px;border-radius:48px;background:linear-gradient(150deg,#3A3A46,#101017 30%,#0A0A10 70%,#2B2B36);padding:10px;box-shadow:0 60px 120px -30px rgba(79,70,229,.7),0 30px 60px -20px rgba(0,0,0,.8),inset 0 0 0 1px rgba(255,255,255,.16)}
.gd-scr{position:relative;height:100%;border-radius:39px;overflow:hidden;background:#fff;color:#18181B;display:flex;flex-direction:column;transition:filter .8s}
.is-asleep .gd-scr{filter:grayscale(1) brightness(.42)}
.gd-scr header{display:flex;align-items:center;justify-content:space-between;height:46px;padding:4px 18px 0;font-weight:600;font-size:13.5px;letter-spacing:-.01em;flex:none}
.gd-photo{flex:1;background:#E9DDCB center 3%/cover;margin:0 10px;border-radius:18px;min-height:120px}
.gd-inf{padding:12px 16px 16px;font-size:12.5px}
.gd-pt{display:flex;justify-content:space-between;gap:10px;font-weight:600;font-size:14px;letter-spacing:-.01em}
.gd-sl{display:grid;grid-template-rows:0fr;opacity:0;transform:scale(.94);transition:grid-template-rows .55s var(--ease),opacity .35s,transform .55s var(--spring)}
.gd-sl>div{overflow:hidden;min-height:0}
.gd-sl.is-on{grid-template-rows:1fr;opacity:1;transform:none}.gd-sl.is-on.is-cod>div{overflow:visible}
.gd-strs{padding-bottom:5px!important;display:flex;gap:6px;align-items:center;color:#57534E;font-size:11.5px}.gd-strs b{color:#D97706;letter-spacing:1px;font-weight:400}
.gd-szl{padding-top:6px!important;color:var(--ind);font-weight:500}
.gd-tiers{display:grid;grid-template-columns:1fr 1.12fr 1.12fr;gap:6px;padding-top:10px}
.gd-tiers>span{border:1px solid #E4E4E7;border-radius:10px;padding:6px 8px;font-size:11px;color:#57534E}
.gd-tiers>span b{display:block;color:#18181B;font-size:12px;font-weight:600}
.gd-tiers>span:nth-child(3){border-color:var(--ind)}
.gd-tiers em{font-style:normal;color:#15803D;font-weight:600}
.gd-b1,.gd-b2{height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:13px;margin-top:10px}
.gd-b1{border:1.5px solid #18181B}
.gd-b2{position:relative;background:#18181B;color:#fff;margin-top:8px;flex-direction:column;line-height:1.2}
.gd-b2 small{font-weight:400;font-size:10.5px;color:#D4D4D8;max-height:0;opacity:0;transition:.4s}.has-adv .gd-b2 small{max-height:14px;opacity:1}
.gd-b2.is-hl::after{content:"";position:absolute;inset:-2px -7px -7px;border-radius:15px;border:2px solid var(--ind);animation:gd-ring 1.8s ease-out infinite}
@keyframes gd-ring{0%{opacity:1;transform:none}70%,100%{opacity:0;transform:scale(1.07)}}
.gd-pin{display:flex;gap:8px;align-items:center;margin-top:9px!important;color:#44403C}.gd-pin .g-svg{width:16px;height:16px;color:#C2410C}

.gd-fl{position:absolute;left:50%;top:50%;opacity:0;pointer-events:none;transform:translate3d(var(--x),calc(var(--y) + 26px),70px) scale(.86);transition:opacity .3s,transform .7s var(--spring);border-radius:20px;font-size:13px;line-height:1.4;box-shadow:0 34px 70px -26px rgba(0,0,0,.85)}
.gd-fl.is-on{opacity:1;transform:translate3d(var(--x),var(--y),70px)}
.gd-fl>div{animation:gd-bob 6s ease-in-out infinite;animation-delay:var(--d,0s)}
@keyframes gd-bob{50%{transform:translateY(-7px)}}
.gd-fl b{font-weight:600}
.is-white{background:#fff;color:#18181B}.is-dark{background:#0F0F18;box-shadow:0 34px 70px -26px rgba(0,0,0,.9),inset 0 0 0 1px rgba(255,255,255,.14)}
.gd-two{display:flex;gap:12px;align-items:center;padding:14px 16px}
.gd-two b{display:block;font-size:14px}.gd-two i{font-style:normal}.is-white .gd-two i{color:#57534E}.is-dark .gd-two i{color:var(--dim)}
.gd-two img{width:38px;height:38px;border-radius:10px;object-fit:cover}
.gd-chat{overflow:hidden;background:#EFEAE2;color:#1C1917}
.gd-chat header{display:flex;align-items:center;gap:9px;background:#075E54;color:#fff;padding:10px 14px;font-weight:500}
.gd-chat header i{width:24px;height:24px;border-radius:50%;background:rgba(255,255,255,.2);display:grid;place-items:center;font-size:11px;font-style:normal}
.gd-chat header .g-svg{width:15px;height:15px;margin-left:auto;opacity:.85}
.gd-chat p{margin:12px;background:#fff;border-radius:4px 12px 12px;padding:9px 12px;font-size:12.5px}
.gd-pad{padding:15px 17px}
.gd-pad s{color:#6B6560;margin-right:7px}
.gd-big{display:block;font-family:var(--disp);font-weight:600;font-size:26px;line-height:1.1;letter-spacing:-.03em}
.gd-pad em{display:block;font-style:normal;color:#15803D;font-weight:600}
.gd-otp i{display:inline-grid;place-items:center;width:28px;height:36px;margin:9px 5px 0 0;border-radius:9px;background:#F4F4F5;font-family:var(--disp);font-weight:600;font-size:18px;font-style:normal}
.gd-join .gd-big{font-size:18px;letter-spacing:-.02em}
.gd-join u{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:9px;border-radius:99px;background:#F4F4F5;text-decoration:none;color:#6B6560;padding:5px 5px 5px 13px;font-size:12px}.gd-join u b{background:#18181B;color:#fff;border-radius:99px;padding:6px 12px;font-weight:500}
.gd-edit p{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 16px;font-weight:600}
.gd-edit p+p{border-top:1px solid #E7E5E4}
.gd-edit p>span{display:flex;align-items:center;gap:9px}.gd-edit img{width:24px;height:24px;border-radius:7px}
.gd-edit p>b{background:#18181B;color:#fff;border-radius:9px;padding:6px 15px;animation:gd-press 2.6s infinite}
@keyframes gd-press{0%,55%,100%{transform:none;box-shadow:0 0 0 0 rgba(79,70,229,.5)}62%{transform:scale(.9)}70%{transform:none;box-shadow:0 0 0 0 rgba(79,70,229,.5)}95%{box-shadow:0 0 0 14px rgba(79,70,229,0)}}
.gd-edit s{width:36px;height:22px;border-radius:22px;background:var(--ind);position:relative}.gd-edit s::after{content:"";position:absolute;right:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#fff}

/* phone: its own, simpler layout */
.gd.is-phone .gd-in{justify-content:flex-start;padding-top:22px;gap:16px}
.gd.is-phone .gd-card{width:min(540px,calc(100% - 20px));height:auto;flex:1;min-height:0;margin-bottom:10px;border-radius:36px 36px 40px 40px;display:flex;flex-direction:column}
.gd.is-phone .gd-panel{padding:28px 20px 20px;gap:20px;flex:1 1 auto;min-height:0}
.gd.is-phone .gd-panel h1{font-size:33px}.gd.is-phone .gd-panel.is-step h1{margin-top:0;font-size:32px}
.gd.is-phone .gd-pick{flex:1 1 auto;grid-template-columns:1fr;border-radius:20px;max-height:432px;min-height:352px;grid-auto-rows:minmax(0,1fr)}
.gd.is-phone .gd-pick.has-text{max-height:486px}
.gd.is-phone .gd-pick>button{padding:0 15px;border-right:0}
.gd.is-phone .gd-pick .g-ic,.gd.is-phone .gd-row .g-ic{width:32px;height:32px}
.gd.is-phone .gd-pick>button::after{left:0;border-radius:0!important}
.gd.is-phone .gd-pick>button:first-child::after{border-radius:19px 19px 0 0!important}.gd.is-phone .gd-pick:not(.has-text)>button:last-child::after{border-radius:0 0 19px 19px!important}
.gd.is-phone .gd-row{min-height:60px;padding:0 15px;font-size:15px;gap:12px}
.gd.is-phone .gd-rng{padding:14px 16px 10px}
.gd.is-phone .gd-kinds{padding:0 15px 8px}
.gd.is-phone .gd-bar{max-width:none}
.gd.is-phone .gd-foot{gap:18px}
.gd.is-phone .gd-foot .g-ghost+.g-ghost+.g-pill{padding:0 18px}
.gd.is-phone .gd-foot .g-ghost+.g-ghost+.g-pill .g-svg{display:none}
@media(max-width:380px){.gd.is-phone .gd-foot{gap:14px}.gd.is-phone .gd-foot .g-ghost,.gd.is-phone .gd-foot .g-pill{font-size:14px}}
.gd.is-phone .is-over .gd-foot{position:sticky;bottom:-20px;margin:0 -20px -20px;padding:14px 20px 20px;background:linear-gradient(transparent,#0D0D18 26%);z-index:3}
.gd.is-phone .gd-shop{display:none}
.gd.is-phone .has-shop .gd-shop{display:block;order:-1;flex:0 100 318px;min-height:120px;overflow:hidden;container-type:size;-webkit-mask-image:linear-gradient(#000 82%,transparent);mask-image:linear-gradient(#000 82%,transparent)}
.gd.is-phone .has-shop .gd-panel{padding-top:10px}
.gd.is-phone .gd-tilt{transform:none}
.gd.is-phone .gd-ph{top:34px;margin-top:0;transition:transform .8s var(--ease)}
.gd.is-phone .has-shop .gd-shop.is-low{-webkit-mask-image:linear-gradient(transparent,#000 20%);mask-image:linear-gradient(transparent,#000 20%)}
.gd.is-phone .is-low .gd-ph{transform:translateY(calc(100cqh - 670px))}
.gd.is-phone .gd-fl{top:150px;transform:translate(var(--px),calc(var(--py) + 26px)) scale(.86)}.gd.is-phone .gd-fl.is-on{transform:translate(var(--px),var(--py))}
.gd.is-phone .is-low .gd-fl.goes{opacity:0}
.gd.is-phone .gd-code input{width:170px;height:50px;font-size:22px}
@media(prefers-reduced-motion:reduce){.gd *,.gd *::before,.gd *::after{animation:none!important;transition:none!important}}
`;

/** Home (dashboard/DashboardHome.jsx): the dark band on top, "Your setup" and the goals to add. */
export const HOME_TOP_CSS = `
.gh{position:relative;overflow:hidden;border-radius:28px;color:#fff;padding:34px 36px;display:flex;align-items:center;justify-content:space-between;gap:28px;background:radial-gradient(50% 130% at 88% 20%,rgba(79,70,229,.62),transparent 72%),radial-gradient(36% 90% at 0 110%,rgba(37,211,102,.18),transparent 70%),var(--ink)}
.dh .gh-t{font-variant-numeric:normal;font-weight:600;font-size:44px;line-height:1.02;letter-spacing:-.04em;color:#fff;font-family:var(--disp)}
.gh-t span{display:block;color:rgba(255,255,255,.45)}
.gh-acts{display:flex;align-items:center;gap:22px;margin-top:24px}
.gh .g-pill,.gh .g-ghost{height:46px}
.gh-apps{display:grid;grid-template-columns:repeat(7,46px);gap:10px;flex:none}
.gh-apps .g-ic{width:46px;height:46px;border-radius:14px}.gh-apps .g-svg{width:23px;height:23px}
.gh-apps .is-off{background:rgba(255,255,255,.07);color:rgba(255,255,255,.4)}
.gh.is-slim{padding:24px 28px}
.dh .is-slim .gh-t{font-size:32px}
.gh.is-slim .gh-acts{margin-top:16px}
.gh.is-slim .gh-apps{grid-template-columns:repeat(7,34px);gap:8px}.gh.is-slim .gh-apps .g-ic{width:34px;height:34px;border-radius:10px}.gh.is-slim .gh-apps .g-svg{width:17px;height:17px}
.gh-list{padding-bottom:8px!important}
.gh-list>li{display:flex;align-items:center;gap:13px;height:54px;padding:0 22px;font-size:15px;font-weight:500}
.gh-list>li>span:nth-child(2){flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gh-list .g-ic,.gh-next .g-ic{width:32px;height:32px;background:color-mix(in srgb,var(--c) 10%,#fff);color:var(--c)}
.gh-list small{font-size:13px;font-weight:400;color:#57534E;white-space:nowrap}
.gh-on{width:8px;height:8px;border-radius:50%;background:#16A34A;flex:none}
.gh-list button{height:44px;padding:0;border:0;background:none;font:inherit;font-weight:500;color:var(--ind);cursor:pointer;white-space:nowrap}.gh-list button:hover{text-decoration:underline}
.gh-next{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}
.gh-next>button{display:flex;align-items:center;gap:13px;height:72px;min-width:0;padding:0 20px;border:0;border-left:1px solid #EFEDEA;background:none;font:inherit;font-size:15px;font-weight:500;color:inherit;text-align:left;cursor:pointer}
.gh-next>button:first-child{border-left:0}.gh-next>button>span:nth-child(2){flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gh-next>button>.g-svg{color:#A8A29E;transition:transform .25s var(--ease)}.gh-next>button:hover>.g-svg{transform:translateX(3px);color:var(--ind)}
.gh-more{display:none!important}
@media(max-width:1000px){.gh-apps{grid-template-columns:repeat(7,34px);gap:8px}.gh-apps .g-ic{width:34px;height:34px;border-radius:10px}.gh-apps .g-svg{width:17px;height:17px}}
@media(max-width:760px){
.gh,.gh.is-slim{padding:24px 22px;border-radius:26px;display:block}.dh .gh-t{font-size:36px}.dh .is-slim .gh-t{font-size:24px}
.gh-apps,.gh-next{display:none}.gh-more{display:inline-block!important}
.gh-list>li{padding:0 16px}
}
`;

/** The walkthrough on top of the real pages. */
export const TOUR_CSS = `
.gt{${LOOK_VARS};position:fixed;inset:0;z-index:2147483000;color:#fff;font-size:15px;line-height:1.5;color-scheme:dark;-webkit-font-smoothing:antialiased}
.gt *{box-sizing:border-box}
.gt-hole{position:absolute;border-radius:22px;box-shadow:0 0 0 4000px rgba(11,11,18,.66),0 0 0 2px var(--ind2),0 0 60px 6px rgba(79,70,229,.55);pointer-events:none;transition:left .5s var(--ease),top .5s var(--ease),width .5s var(--ease),height .5s var(--ease)}
.gt.is-looking{background:rgba(11,11,18,.66)}
.gt-tip{position:absolute;width:380px;border-radius:26px;padding:24px;background:radial-gradient(90% 120% at 100% 0,rgba(79,70,229,.5),transparent 70%),var(--ink);box-shadow:0 24px 50px -26px rgba(0,0,0,.6),inset 0 0 0 1px rgba(255,255,255,.14);transition:left .5s var(--ease),top .5s var(--ease)}
.gt-tip h2{margin:0;font-family:var(--disp);font-weight:600;font-size:26px;line-height:1.08;letter-spacing:-.035em;padding-right:34px;color:#fff}
.gt-tip h2 span{display:block;color:rgba(255,255,255,.55)}
.gt-foot{margin-top:22px;display:flex;justify-content:space-between;align-items:center;gap:16px}
.gt .g-pill{height:44px;padding:0 20px;font-size:15px}.gt .g-ghost{height:44px;font-size:15px}
.gt-pts{display:flex;gap:6px}.gt-pts i{width:6px;height:6px;border-radius:6px;background:rgba(255,255,255,.28);transition:.4s var(--ease)}.gt-pts i.is-on{width:20px;background:var(--ind2)}
.gt-x{position:absolute;right:12px;top:12px;width:40px;height:40px;padding:0;border:0;border-radius:50%;display:grid;place-items:center;background:none;color:var(--dim);cursor:pointer}.gt-x:hover{background:rgba(255,255,255,.1);color:#fff}
.gt button:focus-visible{outline:2px solid var(--ind2);outline-offset:3px}
@media(max-width:760px){.gt-tip{left:12px!important;right:12px;width:auto;padding:22px 20px 18px}}
@media(prefers-reduced-motion:reduce){.gt *{animation:none!important;transition:none!important}}
`;
