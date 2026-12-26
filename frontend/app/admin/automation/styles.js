// The Automation page's look (phase 184), from the drawing the user approved. Sizes come from the root's class:
// is-ph (a phone), is-slim (Sidekick open beside it, a tablet), no class (a laptop), is-big (a big desktop).
const CHEVRON = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9.500l6 6 6-6'/%3E%3C/svg%3E\")";

// The phone and what stands on it. Other pages draw it too (look/): it needs an .lo or .au page around it.
export const PHONE_CSS = `/* a phone, drawn */
.fo{position:absolute;right:18px;top:34px;width:292px;height:660px;padding:8px;border-radius:48px;background:linear-gradient(155deg,#5B5B68,#1D1D24 22%,#0E0E13 70%,#3C3C47);box-shadow:0 0 0 1px rgba(255,255,255,.16),0 40px 80px -20px rgba(0,0,0,.75);transform:scale(.94);transform-origin:100% 0;transition:opacity .25s}
.fo.is-no{opacity:.66}
.sc{position:relative;height:100%;border-radius:41px;overflow:hidden;background:#fff;color:#111;font-family:Roboto,system-ui,sans-serif;font-size:13.5px;line-height:19px}
.sc::after{content:"";position:absolute;left:50%;top:11px;width:11px;height:11px;margin-left:-5.5px;border-radius:50%;background:#050507;box-shadow:0 0 0 1px rgba(255,255,255,.08);z-index:4}
.sb{position:absolute;z-index:3;left:0;right:0;top:0;display:flex;justify-content:space-between;align-items:center;height:32px;padding:3px 24px 0 26px;font-weight:500;font-size:12.5px}.sb.is-l{color:#fff}.sb svg{height:10px;fill:currentColor}
.av{display:grid;place-items:center;flex:none;border-radius:50%;background:#0B0B12;color:#fff;font-family:var(--disp);font-weight:600;font-style:normal;font-size:11px;line-height:1}
.lk{height:100%;padding:62px 11px 0;color:#fff;background:radial-gradient(120% 60% at 88% 12%,#F6C79B 0,transparent 62%),radial-gradient(90% 50% at 0 46%,#2F6F78,transparent 70%),linear-gradient(178deg,#D98E73,#4E6A78 46%,#12222E)}
.lk .ck{text-align:center;font-family:var(--disp);font-weight:500;font-size:62px;line-height:62px;letter-spacing:-.03em}.lk .da{margin:4px 0 22px;text-align:center;font-size:14px}
.nt{padding:12px 13px 13px;border-radius:22px;background:rgba(255,255,255,.95);color:#1B1B1F;box-shadow:0 14px 30px -14px rgba(0,0,0,.5)}
.nt header{display:flex;align-items:center;gap:7px;font-size:12px;line-height:18px;color:#5B5B64}.nt .av{width:18px;height:18px}
.nt b{display:block;margin-top:6px;font-weight:600;font-size:14.5px;line-height:19px;overflow-wrap:anywhere}.nt p{font-size:13.5px;line-height:18px;color:#43434B;overflow-wrap:anywhere}
.sc img{display:block;object-fit:cover}.nt img{width:100%;height:138px;margin-top:10px;border-radius:14px;object-position:50% 40%}
.wa{height:100%;display:flex;flex-direction:column;background:#EFE8DF}
.wa header{display:flex;align-items:center;gap:9px;flex:none;height:78px;padding:32px 14px 0;background:#0B5E51;color:#fff;font-weight:500;font-size:15px}.wa header .au-i{width:17px;height:17px}.wa header .au-i:last-child{margin-left:auto}.wa header span:nth-child(3){min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wa .av{width:30px;height:30px;font-size:14px;background:#fff;color:#0B0B12}
.wa .bo{flex:1;min-height:0;overflow-y:auto;scrollbar-width:none;padding:12px 26px 84px 10px}.wa .bo::-webkit-scrollbar{display:none}
.bu{border-radius:3px 13px 13px 13px;background:#fff;color:#111B21;font-size:13.5px;line-height:18.5px;box-shadow:0 1px 1px rgba(11,20,26,.13)}
.bu img{width:calc(100% - 8px);height:122px;margin:0 4px;border-top:4px solid #fff;border-radius:2px 10px 5px 5px;object-position:50% 35%}.bu p{min-height:8px;padding:0 10px;overflow-wrap:anywhere}.bu p:first-of-type{padding-top:7px}.bu p b{font-weight:600}
.bu small{display:block;padding:6px 10px 9px;font-size:12px;line-height:16px;color:#667781}
.bu .li{display:flex;align-items:center;justify-content:center;gap:7px;height:37px;border-top:1px solid #E9EDEF;color:#0A7C57;font-weight:500}.bu .li .au-i{width:14px;height:14px}
.em{height:100%;padding:44px 0 0;background:#fff;overflow-y:auto;scrollbar-width:none}.em::-webkit-scrollbar{display:none}
.em .tl{display:flex;gap:18px;padding:0 17px;color:#5B5B64}.em .tl .au-i:first-child{margin-right:auto}.em h3{margin:14px 17px 13px;font-weight:500;font-size:19px;line-height:24px;color:#1B1B1F;overflow-wrap:anywhere}
.em .fr{display:flex;align-items:center;gap:10px;margin:0 17px 14px}.em .av{width:34px;height:34px;font-size:15px}.em .fr b{display:block;font-weight:500;line-height:18px}.em .fr small{display:block;font-size:12px;line-height:16px;color:#5B5B64}
.em .ml{min-height:100%;padding:16px 10px 90px;background:#F4F4F2}.em .ml>b{display:block;padding:0 4px 10px;font-weight:700;font-size:15px;line-height:20px}.em .ml>img{height:26px;max-width:150px;margin:0 4px 10px;object-fit:contain}
.em .cd{padding:16px 14px;border-radius:14px;background:#fff}.em .cd p{white-space:pre-line;color:#1B1B1F;overflow-wrap:anywhere}.em .cd>img{width:84px;height:84px;margin-bottom:12px;border-radius:9px}
.em .it{display:flex;align-items:center;gap:10px;margin-top:14px;padding:10px 0;border:solid #ECECEF;border-width:1px 0}.em .it img{width:42px;height:42px;flex:none;border-radius:9px}.em .it span{min-width:0}.em .it span:last-child{margin-left:auto;flex:none;font-weight:600}
.em .go{display:block;margin-top:14px;border-radius:10px;background:#4F46E5;color:#fff;font-weight:600;line-height:40px;text-align:center}.em .go.is-s{display:inline-block;margin-top:16px;padding:0 18px;border-radius:8px}.em .ln{display:block;margin-top:14px;color:#1D4ED8;text-decoration:underline}
.em .ml>small{display:block;padding:12px 4px 0;font-size:10.5px;line-height:15px;color:#6B6560}
.wr{height:14px;border-radius:7px;background:linear-gradient(90deg,#E7E5E1 30%,#F5F4F1 50%,#E7E5E1 70%) 0/300% 100%;animation:au-w 1.3s linear infinite}.wr+.wr{width:62%;margin-top:8px}@keyframes au-w{from{background-position:100% 0}to{background-position:0 0}}`;

export const AUTO_CSS = `
body{background:#F4F4F2}
.au{--disp:var(--font-display),"Inter Tight Fallback",sans-serif;--ease:cubic-bezier(.2,.8,.2,1);--dn:${CHEVRON};min-height:100vh;background:#F4F4F2;color:#1C1917;font-size:14px;line-height:20px;-webkit-font-smoothing:antialiased}
.au,.au *,.au *::before,.au *::after{box-sizing:border-box}
.au h1,.au h2,.au h3,.au p,.au ul,.au ol,.au dl,.au dd{margin:0;padding:0}.au ul,.au ol{list-style:none}
.au button,.au input,.au textarea,.au select{font-family:inherit;font-size:inherit;line-height:inherit;font-weight:inherit;letter-spacing:inherit;color:inherit}
.au button{padding:0;border:0;background:none;text-align:left;cursor:pointer}
.au button:focus-visible,.au select:focus-visible,.au textarea:focus-visible,.au input:focus-visible{outline:2px solid #4F46E5;outline-offset:2px}
.au-in{max-width:1300px;margin:0 auto;padding:22px 20px 96px 12px}
.au-i{display:block;flex:none;width:18px;height:18px}
.c-look{--c:#4F46E5}.c-cart{--c:#E8590C}.c-done{--c:#16A34A}.c-back{--c:#0284C7}.c-offer{--c:#DB2777}

/* the line on top */
.au-top{display:flex;align-items:center;gap:18px;margin-bottom:14px}
.au h1{font-family:var(--disp);font-weight:600;font-size:22px;line-height:30px;letter-spacing:-.025em;color:#0B0B12}
.au-by{display:inline-flex;padding:3px;border-radius:99px;background:#E6E4E0}
.au .au-by button{height:28px;padding:0 13px;border-radius:99px;font-size:13.5px;font-weight:550;color:#57534E;white-space:nowrap}.au .au-by button.on{background:#fff;color:#0B0B12;box-shadow:0 1px 3px rgba(28,25,23,.14)}
.au select{appearance:none;-webkit-appearance:none;border:0;background:var(--dn) right 0 center/13px no-repeat;padding:0 20px 0 0;font-weight:500;cursor:pointer}
.au-all{display:flex;align-items:center;gap:12px;font-weight:500;white-space:nowrap}
.au .au-sw{position:relative;z-index:1;flex:none;width:36px;height:22px;border-radius:99px;background:#C9C6C1;transition:background .16s}.au-sw::after{content:"";position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .16s}.au .au-sw.on{background:#29845A}.au-sw.on::after{transform:translateX(14px)}
.lm{position:relative;margin-left:auto}
.au .lm-b{display:flex;align-items:center;gap:8px;height:32px;padding-right:20px;white-space:nowrap;background:var(--dn) right 0 center/13px no-repeat}.lm-b b{font-weight:500}
.lm-x{position:fixed;inset:0;z-index:5}
.lm-p{position:absolute;z-index:6;right:0;top:38px;width:330px;padding:8px 20px;border-radius:18px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.08),0 24px 50px -18px rgba(28,25,23,.34);animation:au-in .2s var(--ease)}
.lm-p label{display:flex;align-items:center;justify-content:space-between;height:46px;color:#57534E}.lm-p label+label{border-top:1px solid #EFEDE9}.au .lm-p select{color:#0B0B12;text-align:right}

/* one line that says what to do next, or what went wrong */
.nx{display:flex;align-items:center;gap:12px;min-height:50px;margin-bottom:14px;padding:8px 8px 8px 16px;border-radius:16px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.08)}.nx>.au-i{width:20px;height:20px;color:#16A34A}.nx.is-bad>.au-i{color:#C2410C}
.nx.is-in{margin:0 0 6px;border-radius:14px;background:#F7F6F3;box-shadow:none}.nx p{flex:1;min-width:0;color:#57534E}.nx b{font-weight:600;color:#0B0B12}.au .nx .bt{flex:none;height:34px;padding:0 18px}
.au .nx .xx{display:grid;place-items:center;flex:none;width:34px;height:34px;border-radius:50%;color:#57534E}

/* tabs that grow out of the white sheet */
.wk{position:relative;--h:42px;transition:opacity .2s}.is-stop .wk{opacity:.5}
.wk-bg{position:absolute;inset:0;filter:drop-shadow(0 0 .7px rgba(28,25,23,.34)) drop-shadow(0 26px 30px rgba(28,25,23,.07))}.wk-bg b{position:absolute;inset:var(--h) 0 0;border-radius:22px;background:#fff}.is-first .wk-bg b{border-top-left-radius:0}
.wk-t{position:relative;display:flex;gap:2px;height:var(--h)}
.au .tb{position:relative;display:flex;align-items:center;gap:8px;padding:0 18px 0 16px;border-radius:13px 13px 0 0;white-space:nowrap;font-weight:550;color:#57534E}
.tb .au-i{color:#6B6560}.au .tb.on,.au .tb:hover{color:#0B0B12}.tb.on .au-i,.tb:hover .au-i{color:var(--c)}
.au .tb.on{z-index:1;height:calc(var(--h) + 1px);padding-bottom:1px;background:#fff;filter:drop-shadow(0 0 .7px rgba(28,25,23,.34));clip-path:inset(-3px -14px 0 -14px)}
.tb.on::before,.tb.on::after{content:"";position:absolute;bottom:0;width:12px;height:12px;pointer-events:none}.tb.on::before{right:100%;margin-right:-.5px;background:radial-gradient(circle at 0 0,transparent 11.5px,#fff 12px)}.tb.on::after{left:100%;margin-left:-.5px;background:radial-gradient(circle at 100% 0,transparent 11.5px,#fff 12px)}.is-first .tb.on::before{display:none}
.wk-b{position:relative;display:grid;grid-template-columns:minmax(0,1fr) 468px;gap:12px;padding:12px;min-height:616px}
.wk-l{display:flex;flex-direction:column;min-width:0}

/* one line per message */
.ro{border-radius:13px}.ro.is-now{box-shadow:inset 0 0 0 1px #4F46E5}
.rw{position:relative;display:flex;align-items:center;gap:12px;height:50px;padding:0 16px 0 12px}
.rw .ic{display:grid;place-items:center;width:32px;height:32px;flex:none;border-radius:10px;background:color-mix(in srgb,var(--c) 9%,#fff);color:var(--c)}.rw .ic .au-i{width:17px;height:17px}
.au .rw .nm{flex:1;min-width:0;font-weight:550;color:#0B0B12;white-space:nowrap}.rw .nm::before{content:"";position:absolute;inset:0;border-radius:13px;transition:background .2s}.ro:not(.is-now) .rw:hover .nm::before{background:rgba(28,25,23,.035)}
.au .rw .nm:focus-visible{outline:0}.rw .nm:focus-visible::before{outline:2px solid #4F46E5;outline-offset:-2px}
.rw .vl{margin-right:6px;font-weight:550;color:#0B0B12;font-variant-numeric:tabular-nums;white-space:nowrap}.rw .vl.is-q{font-weight:400;color:#6B6560}
.is-off .nm,.is-off .vl{opacity:.5}
.co,.hd,.sy{display:none}
.is-many .rw{height:38px}.is-many .rw .ic{width:26px;height:26px;border-radius:8px}.is-many .rw .ic .au-i{width:15px;height:15px}.is-many .ro,.is-many .nm::before{border-radius:11px}
.wt-w{flex:none;font-size:13.5px;color:#6B6560;white-space:nowrap}
.au .cn{position:relative;z-index:1;display:inline-flex;align-items:center;flex:none;height:32px;padding:0 15px;border-radius:99px;box-shadow:inset 0 0 0 1px #D6D3CE;font-size:13.5px;font-weight:600;color:#0B0B12;white-space:nowrap;text-decoration:none;transition:background .2s}.au .cn:hover{background:#F1F0ED}
.sx{padding:0 16px 6px 56px!important;animation:au-in .26s var(--ease)}.is-many .sx{padding-left:50px!important}
@keyframes au-in{from{opacity:0;transform:translateY(-5px)}}
.sx li{display:flex;align-items:center;gap:10px;height:38px;border-top:1px solid #EFEDE9}
.sx .op{display:flex;align-items:center;gap:10px;flex:1;min-width:0;font-weight:500;color:#0B0B12;white-space:nowrap}.sx .op .au-i{width:17px;height:17px;color:#57534E}
.sx .op small{font-size:13.5px;font-weight:400;color:#6B6560}
.sx li.wh{height:auto;min-height:38px;justify-content:space-between;font-size:13.5px;color:#57534E}.sx .wh>span{padding:4px 0}.au .sx .wh select{flex:none;field-sizing:content;color:#0B0B12}
.sx li.as{height:auto;padding:10px 0;color:#57534E}

/* what they earned, day by day */
.ch{position:relative;display:flex;flex-direction:column;flex:1;min-height:150px;max-height:296px;margin-top:auto;padding:18px 12px 8px}
.au .ch h2{font-size:14px;line-height:20px;font-weight:500;color:#57534E}
.ch ol{position:relative;flex:1;display:flex;align-items:flex-end;gap:5px;min-height:0;margin:14px 0 0!important;border-bottom:1px solid #E1DFDB}
.ch li{position:relative;flex:1;max-width:44px;height:100%;display:flex;align-items:flex-end}
.ch li i{display:block;width:100%;min-height:2px;border-radius:4px 4px 0 0;background:linear-gradient(#4F46E5,#8B85F5);transition:height .45s var(--ease)}.ch li:hover i{background:#3730A3}.ch li.z i{background:#E1DFDB;border-radius:0}
.ch li span{position:absolute;left:50%;bottom:calc(100% - 14px);transform:translateX(-50%);padding:5px 10px;border-radius:9px;background:#0B0B12;color:#fff;font-size:13px;line-height:18px;font-weight:500;white-space:nowrap;opacity:0;pointer-events:none;z-index:3}.ch li:hover span{opacity:1}.ch li:nth-child(-n+4) span{left:0;transform:none}.ch li:nth-child(n+20) span{left:auto;right:0;transform:none}
.ch p{display:flex;justify-content:space-between;margin-top:6px!important;font-size:12.5px;line-height:18px;color:#6B6560}
.ch.is-gh ol{border-bottom-color:#ECEAE6}.ch.is-gh li i,.ch.is-gh li:hover i{background:linear-gradient(#EDEBE7,#F6F5F3)}
.ch>b{position:absolute;left:50%;top:58%;transform:translateX(-50%);padding:9px 16px;border-radius:99px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.08),0 10px 24px -14px rgba(28,25,23,.4);font-weight:550;color:#0B0B12;white-space:nowrap}

/* the dark side: the same ground as the website */
.dk{position:sticky;top:12px;align-self:start;height:592px;border-radius:14px;overflow:hidden;background:radial-gradient(58% 60% at 74% 34%,rgba(79,70,229,.62),transparent 72%),radial-gradient(46% 52% at 4% 100%,rgba(37,211,102,.2),transparent 70%),#0B0B12;color:#fff}
.dk::before{content:"";position:absolute;inset:0;opacity:.07;background:linear-gradient(to right,#fff 1px,transparent 1px) -1px -1px/64px 64px,linear-gradient(to bottom,#fff 1px,transparent 1px) -1px -1px/64px 64px;-webkit-mask:radial-gradient(ellipse at 60% 40%,#000 20%,transparent 78%);mask:radial-gradient(ellipse at 60% 40%,#000 20%,transparent 78%)}
.dl{position:absolute;z-index:2;left:24px;top:26px;display:grid;gap:20px;max-width:146px}
.pc{display:grid;gap:4px}.au .pc button{display:flex;align-items:center;gap:10px;height:32px;white-space:nowrap;font-weight:500}.au .dk .pc button{color:rgba(255,255,255,.72)}.au .dk .pc button.on,.au .dk .pc button:hover{color:#fff}
.pc .rd{width:16px;height:16px;flex:none;border-radius:50%;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.5);transition:box-shadow .18s}.pc .on .rd{box-shadow:inset 0 0 0 4.5px #fff}
.nu{display:grid;gap:13px}.nu div{display:flex;flex-direction:column-reverse}.nu dt{font-size:13.5px;line-height:18px;color:rgba(255,255,255,.66)}
.nu dd{font-family:var(--disp);font-weight:600;font-size:25px;line-height:30px;letter-spacing:-.035em;font-variant-numeric:tabular-nums;color:#fff}.nu .gr dd{color:#4ADE80}
.go-w{text-wrap:balance;font-family:var(--disp);font-weight:600;font-size:18.5px;line-height:24px;letter-spacing:-.025em;color:#fff}.go-w small{display:block;margin-bottom:8px;font-size:14px;line-height:18px;font-weight:400;letter-spacing:0;color:rgba(255,255,255,.66)}
.au .bt{display:inline-flex;align-items:center;justify-content:center;height:38px;padding:0 20px;border-radius:99px;background:#0B0B12;color:#fff;font-weight:600;white-space:nowrap;text-decoration:none;transition:background .2s}.au .bt:hover{background:#2A2A33}.au .bt:disabled{background:#E7E5E4;color:#6B6560;cursor:default}
.au .bt.is-w{background:#fff;color:#0B0B12}.au .bt.is-w:hover{background:#E4E4F4}.au .bt.is-l{padding:0 17px;background:none;color:#0B0B12;box-shadow:inset 0 0 0 1px #D6D3CE}.au .bt.is-l:hover{background:#F4F3F0}
.dk>.bt{position:absolute;left:20px;bottom:26px;z-index:2}

${PHONE_CSS}
/* changing the words */
.fd{display:flex;flex-direction:column;flex:1;gap:16px;padding:14px 12px 4px;animation:au-in .26s var(--ease)}
.au .fd h2{display:flex;align-items:baseline;gap:9px;font-family:var(--disp);font-weight:600;font-size:18px;line-height:26px;letter-spacing:-.025em;color:#0B0B12}.au h2 small{font-family:var(--body);font-size:14px;line-height:20px;font-weight:500;letter-spacing:0;color:#6B6560}
.fd label{display:grid;gap:6px;font-weight:550}.au .fd input,.au .fd textarea{width:100%;border:1px solid #D6D3CE;border-radius:12px;background:#fff;font-weight:400;font-size:14px;line-height:22px;color:#0B0B12}.au .fd input{height:40px;padding:0 14px}.au .fd textarea{padding:11px 14px;resize:none;field-sizing:content;min-height:92px;max-height:276px}
.fd .tk{display:flex;flex-wrap:wrap;gap:8px;margin-top:-6px}.au .fd .tk button{height:30px;padding:0 12px;border-radius:99px;background:#F1F0ED;font-size:13px;font-weight:500;color:#3F3B38;white-space:nowrap}.au .fd .tk button:hover{background:#E6E4E0}
.au .er{color:#B42318}
.ft,.sh-f{display:flex;align-items:center;justify-content:space-between;gap:8px}.is-q p{margin-right:auto!important;font-weight:550;color:#0B0B12;white-space:nowrap}

/* offers: the running ones, then what the store's own orders suggest */
.rw .ic{position:relative;overflow:hidden}.rw .ic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 32%}
.au .rw .nm:not(:has(small)){overflow:hidden;text-overflow:ellipsis}.nm small{display:block;font-size:13px;line-height:18px;font-weight:400;color:#6B6560;overflow:hidden;text-overflow:ellipsis}
.au .of-t{padding:18px 12px 6px;font-size:14px;line-height:20px;font-weight:500;color:#57534E}.au .of-t:first-child{padding-top:10px}
.of-i .rw{height:46px}.of-i .rw>.au-i{width:15px;height:15px;margin-right:2px;color:#A8A29E}.wy{color:#57534E;white-space:nowrap}

/* one offer, from the order to its last day */
.of{display:flex;flex-direction:column;flex:1;padding:8px 0 4px;animation:au-in .26s var(--ease)}
.au .of-s{padding:0 12px 12px;font:600 17.6px/31px var(--disp);letter-spacing:-.025em;color:#0B0B12;text-wrap:pretty}
.au .of-s select{max-width:100%;height:25px;padding:0 17px 0 0;font:inherit;line-height:24px;letter-spacing:inherit;color:#4F46E5;field-sizing:content;background-size:14px;box-shadow:inset 0 -1.5px #D5D3FA;vertical-align:baseline;text-overflow:ellipsis}.au .of-s select:hover{box-shadow:inset 0 -1.5px #4F46E5}.au .of-s option{font:400 14px/20px var(--body);letter-spacing:0;color:#0B0B12}
.of-s span{white-space:nowrap}.au .of-s span select{max-width:calc(100% - 9px)}
.of-h,.of-l .gl,.of-l .rd-t{display:none}
.of-l li{position:relative;display:flex;align-items:center;gap:12px;height:44px;padding:0 16px 0 12px;border-radius:14px}.of-l li.is-now{box-shadow:inset 0 0 0 1px #4F46E5}
.of-l .ic{position:relative;display:grid;place-items:center;flex:none;width:30px;height:30px;border-radius:50%;background:color-mix(in srgb,var(--c) 11%,#fff);color:var(--c)}.of-l .ic .au-i{width:16px;height:16px}
.of-l li+li .ic::before{content:"";position:absolute;left:14px;bottom:100%;width:2px;height:14px;background:color-mix(in srgb,var(--c) 26%,#fff)}
.au .of-l .nm{font-weight:550;color:#0B0B12;white-space:nowrap}.of-l .nm::before{content:"";position:absolute;inset:0;border-radius:14px}.of-l li:not(.is-now):hover .nm::before{background:rgba(28,25,23,.035)}
.au .of-l .nm:focus-visible{outline:0}.of-l .nm:focus-visible::before{outline:2px solid #4F46E5;outline-offset:-2px}
.of-l em{padding:0 9px;border-radius:99px;background:#FCE7F1;color:#BE185D;font-style:normal;font-size:12.5px;line-height:22px;font-weight:600;white-space:nowrap}
.of-l .sr{margin-left:auto;color:#6B6560;white-space:nowrap}.of-l .ct{width:26px;text-align:right;font-weight:550;font-variant-numeric:tabular-nums}
.au .of-n{display:grid;grid-template-columns:repeat(3,auto);justify-content:space-between;gap:10px;margin:auto 12px 0;padding:14px 0 12px}
.of-n dt{font:600 15px/20px var(--disp);letter-spacing:-.02em;color:#0B0B12;white-space:nowrap}.of-n dd{font-size:13px;line-height:18px;color:#6B6560;white-space:nowrap}
.of .ft{padding:0 12px}.of .er{padding:0 12px 10px}
.au .bt.is-g{background:rgba(11,11,18,.4);color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.34)}.au .bt.is-g:hover{background:#25252E}.au .bt.is-g:disabled{color:rgba(255,255,255,.6)}.au .dk>.bt.is-g:not(:last-child){bottom:72px}.is-lap .is-mk>.bt{padding:0 16px}

/* the tracking page, where the offer waits */
.tr{height:100%;padding:44px 16px 0;background:#FAFAF8;overflow:hidden}.tr header{margin:0 -16px;padding:0 16px 12px;border-bottom:1px solid #ECEAE6;text-align:center;font:600 16px/24px var(--disp);letter-spacing:-.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.au .tr h3{margin:18px 0 2px;font:600 25px/30px var(--disp);letter-spacing:-.03em;color:#0B0B12}.tr p{color:#6B6560}
.au .tr ol{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin:16px 0}.tr ol li{height:5px;border-radius:9px;background:#E3E1DC}.tr .p0 li:nth-child(-n+1),.tr .p1 li:nth-child(-n+2),.tr .p2 li:nth-child(-n+3),.tr .p3 li{background:#16A34A}
.tr .it{display:flex;align-items:center;gap:11px;color:#57534E}.tr .it img{width:48px;height:48px;flex:none;border-radius:10px;object-position:50% 35%}.tr .it span{min-width:0}.tr .it b{display:block;font-weight:500;color:#111;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tk-o{position:relative;display:flex;flex-direction:column;align-items:center;margin-top:18px;padding:18px 14px 0;border-radius:20px;text-align:center;color:#fff;background:radial-gradient(90% 80% at 80% 0,#6D63F5,transparent 70%),#1B1740}.tk-o.is-open{background:radial-gradient(90% 80% at 80% 0,#F472B6,transparent 70%),#9D174D}
.tk-o .gi{display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,.14)}.tk-o .gi .au-i{width:19px;height:19px}
.tk-o>b{margin-top:9px;font:600 29px/33px var(--disp);letter-spacing:-.035em}.tk-o>span:not(.gi){color:rgba(255,255,255,.8);text-wrap:balance}
.cu{position:relative;align-self:stretch;display:grid;justify-items:center;gap:6px;margin:15px -14px 0;padding:13px 14px 15px;border-top:1.5px dashed rgba(255,255,255,.3)}.cu::before,.cu::after{content:"";position:absolute;top:-9px;width:17px;height:17px;border-radius:50%;background:#FAFAF8}.cu::before{left:-9px}.cu::after{right:-9px}
.cu small{font-size:13.5px;line-height:19px;font-weight:500}.cu em{padding:0 16px;border-radius:10px;background:#fff;color:#0B0B12;font:600 17px/36px var(--disp);letter-spacing:.03em;white-space:nowrap}

/* the first time a seller opens it: when each message goes out, instead of zeros */
.is-new .vl,.is-new .co{display:none!important}
.is-lap.is-new .wk-b{min-height:554px}.is-lap.is-new .dk{height:auto;min-height:530px}

/* Sidekick open beside the page, or a tablet: the phone gets the narrow side */
.is-slim .au-in{padding-left:20px}.is-slim .au-top{flex-wrap:wrap;gap:10px 16px}
.is-slim .wk-b{grid-template-columns:minmax(0,1fr) 304px}
.is-slim .dl{left:0;right:0;top:14px;max-width:none;display:block}.is-slim .dl .nu,.is-slim .dl .go-w{display:none}.is-slim .dk .pc{display:flex;flex-wrap:wrap;justify-content:center;gap:0 11px;padding:0 6px}.is-slim .pc button{gap:6px;font-size:13.5px}
.is-slim .fo{right:50%;top:62px;margin-right:-146px;transform-origin:50% 0}.is-slim .dk>.bt{left:50%;transform:translateX(-50%)}
.is-slim .is-mk .fo{top:92px}.is-slim .is-mk>.bt{padding:0 13px;font-size:13.5px}.is-slim .is-mk>.bt.is-g:not(:last-child){left:auto;right:calc(50% + 4px);bottom:26px;transform:none}.is-slim .is-mk>.bt.is-w{left:calc(50% + 4px);transform:none}
.is-slim .of-n dd{white-space:normal}.is-slim .of-l li{gap:9px;padding:0 10px 0 8px}.is-slim .of-l em{padding:0 7px;font-size:12px}.is-slim .of-l .sr,.is-ph .of-l .sr{min-width:0;font-size:13px;line-height:17px;white-space:normal;text-align:right;text-wrap:balance}
.is-slim .dk::after,.is-big .dk::after{content:"";position:absolute;inset:auto 0 0;height:150px;pointer-events:none;background:linear-gradient(transparent,rgba(11,11,18,.9))}

/* a big desktop: every number in the list, a bigger phone */
.is-big .au-in{max-width:1448px;padding:30px 24px 96px}.is-big .au-top{margin-bottom:18px}.is-big h1{font-size:26px;line-height:34px}.is-big .au-top,.is-big .lm-p{font-size:14.5px}
.is-big .wk{--h:46px}.au.is-big .tb{gap:9px;padding:0 22px 0 20px;font-size:15px}
.is-big .wk-b{grid-template-columns:minmax(0,1fr) 560px;min-height:824px}.is-big .dk{height:800px}
.is-big .nx{min-height:52px;margin-bottom:18px;padding:9px 9px 9px 18px;font-size:15px}
.is-big .co{display:block;width:74px;text-align:right;color:#57534E;font-variant-numeric:tabular-nums;white-space:nowrap}.is-big .co.is-e{width:96px;margin-right:6px}.is-big .rw .vl{width:96px;text-align:right}.is-big .rw .vl.is-q{color:transparent}
.is-big .hd{display:flex;align-items:center;gap:12px;height:38px;padding:0 64px 4px 12px;font-size:13.5px;color:#6B6560}.hd span{width:74px;text-align:right}.hd span:first-child{flex:1;width:auto;text-align:left}.hd span:last-child{width:96px;margin-right:6px}
.is-big .rw{height:54px}.au.is-big .rw .nm{font-size:15px}.is-big .is-many .rw{height:44px}.is-big .is-many .rw .ic{width:30px;height:30px}.is-big .sx li{gap:12px;height:42px}
.is-big .ch{max-height:380px;padding-top:26px}.is-big .ch ol{gap:8px}.is-big .ch li i{border-radius:6px 6px 0 0}
.is-big .dl{left:0;right:0;top:22px;max-width:none;display:block}.is-big .dl .nu,.is-big .dl .go-w{display:none}.is-big .dk .pc{display:flex;justify-content:center;gap:24px}
.is-big .fo{right:50%;top:74px;margin-right:-146px;transform:scale(1.225);transform-origin:50% 0}.is-big .dk::after{height:190px}
.is-big .dk>.bt{left:50%;bottom:28px;height:42px;padding:0 24px;font-size:14.5px;transform:translateX(-50%)}
.is-big .of-i .rw{height:50px}.is-big .of-t{padding-top:26px}.is-big .wy{flex:1}.au.is-big .of-i .nm{flex:none;width:248px}
.is-big .of{padding:18px 0 14px}.au.is-big .of-s{font-size:22px;line-height:37px;padding-bottom:14px}.au.is-big .of-s select{height:30px;line-height:29px;padding-right:19px;background-size:15px}
.is-big .of-h{display:flex;gap:12px;align-items:center;height:36px;padding:0 64px 0 12px;font-size:13.5px;color:#6B6560}.of-h span:nth-child(1){width:226px}.of-h span:nth-child(2){width:196px}.of-h span:nth-child(3){flex:1}.of-h span:nth-child(4){width:34px;text-align:right}
.is-big .of-l li{height:54px}.is-big .of-l .ic{width:32px;height:32px}.is-big .of-l .ic .au-i{width:17px;height:17px}.is-big .of-l li+li .ic::before{left:15px;height:22px}.au.is-big .of-l .nm{font-size:15px}
.is-big .of-l .sr{display:none}.is-big .of-l .gl{display:block;position:absolute;left:250px;width:196px;line-height:19px;color:#57534E}.is-big .of-l .rd-t{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;position:absolute;left:458px;right:66px;line-height:19px;color:#0B0B12}.is-big .has-q .rd-t{right:112px}.is-big .of-l .ct{width:34px;margin-left:auto}.is-big .of-m:not(.has-q) .au-sw{margin-left:auto}
.au.is-big .of-n{justify-content:start;gap:64px;padding:20px 0 22px}.is-big .of-n dt{font-size:18px;line-height:24px}.is-big .of-n dd{font-size:14px}
.is-big .is-mk>.bt.is-g:not(:last-child){left:auto;right:calc(50% + 6px);bottom:28px;transform:none}.is-big .is-mk>.bt.is-w{left:calc(50% + 6px);transform:none}
.is-big.is-new .wk-b{min-height:772px}.is-big.is-new .dk{height:748px}
.is-big.is-new .hd{padding-right:16px}.is-big.is-new .hd span:first-child{flex:none;width:248px}.is-big.is-new .hd span:last-child{flex:1;width:auto;text-align:left}.au.is-big.is-new .rw .nm{flex:none;width:200px}.is-big.is-new .sy{display:block;flex:1;min-width:0;color:#57534E;white-space:nowrap}.au.is-big.is-new .is-many .rw .nm{width:206px}
@media(max-height:960px){.is-big .wk-b,.is-big.is-new .wk-b{min-height:704px}.is-big .dk,.is-big.is-new .dk{height:680px}}

/* a phone: the list, then one message on top of it */
.is-ph .au-in{padding:14px 14px 30px}.is-ph .au-top{justify-content:space-between;margin:0 4px 10px}.is-ph h1{font-size:24px;line-height:30px}
.is-ph .au-by{display:flex;margin-bottom:10px}.au.is-ph .au-by button{flex:1;height:36px;font-size:14px;text-align:center}
.is-ph .nx{margin-bottom:12px;padding:12px 12px 12px 14px;border-radius:20px}.is-ph .nx p{font-size:14.5px}.is-ph .nx b,.is-ph .nx span{display:block}.is-ph .nx span{text-wrap:balance}.is-ph .nx>.au-i{display:none}.au.is-ph .nx .bt{height:40px;padding:0 18px}
.is-ph .wk-t{gap:8px;height:auto;margin:0 -14px;padding:1px 14px 10px;overflow-x:auto;scrollbar-width:none}.is-ph .wk-t::-webkit-scrollbar{display:none}
.au.is-ph .tb,.au.is-ph .tb.on{flex:none;height:40px;padding:0 13px;border-radius:99px;background:#fff;filter:none;clip-path:none;box-shadow:0 0 0 1px rgba(28,25,23,.09)}.au.is-ph .tb.on{box-shadow:0 0 0 1px #4F46E5}.is-ph .tb .au-i,.is-ph .tb.on::before,.is-ph .tb.on::after{display:none}
.is-ph .pl{margin-top:10px;padding:6px;border-radius:20px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.07)}.is-ph .rw{height:56px;padding:0 10px 0 8px}.is-ph .is-many .rw{height:48px}.au.is-ph .rw .nm{font-size:15px}.is-ph .ro.is-now{box-shadow:none}.au.is-ph .cn{height:36px}
.is-ph .lm{margin:12px 0 0;padding:0 14px;border-radius:20px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.07)}.au.is-ph .lm-b{width:100%;height:52px;justify-content:space-between}.is-ph .lm-b span{font-weight:550}.is-ph .lm-p{position:static;width:auto;padding:0;border-radius:0;box-shadow:none;border-top:1px solid #EFEDE9}
.au.is-ph .bt{height:44px;padding:0 26px;font-size:15px}
.sh-b{position:fixed;z-index:80;inset:0;background:rgba(11,11,18,.42);animation:au-fade .2s}.sh-s{position:fixed;z-index:81;left:0;right:0;bottom:0;top:24px;display:flex;flex-direction:column;border-radius:26px 26px 0 0;background:#fff;animation:au-up .34s var(--ease)}
@keyframes au-fade{from{opacity:0}}@keyframes au-up{from{transform:translateY(60px);opacity:0}}
.sh-h{display:flex;align-items:center;justify-content:space-between;flex:none;height:58px;padding:0 12px 0 20px}.au .sh-h h2{font-family:var(--disp);font-weight:600;font-size:19px;line-height:24px;letter-spacing:-.02em;color:#0B0B12}.sh-h h2 small{margin-left:9px}.au .sh-h button{display:grid;place-items:center;width:40px;height:40px;border-radius:50%;color:#57534E}.sh-h .au-i{width:20px;height:20px}
.sh-c{flex:1;min-height:0;overflow-y:auto;padding:0 14px 14px}
.sh-c .dk{position:relative;top:0;height:286px;border-radius:18px}.sh-c .fo{right:50%;margin-right:-146px;transform:none}.sh-c .is-push .fo{top:-150px}.sh-c .is-whatsapp .fo{top:-52px}.sh-c .is-email .fo{top:-20px}
.sh-c .pc{display:flex;gap:26px;padding:12px 6px 2px}.au .sh-c .pc button{height:36px;color:#57534E}.au .sh-c .pc button.on{color:#0B0B12}.sh-c .pc .rd{box-shadow:inset 0 0 0 1.5px #B9B5AF}.sh-c .pc .on .rd{box-shadow:inset 0 0 0 4.5px #4F46E5}
.sh-c .nu{grid-template-columns:repeat(4,auto);justify-content:space-between;gap:8px;padding:16px 6px 14px}.sh-c .nu.is-2{justify-content:start;gap:44px}.sh-c .nu dt{font-size:13px;color:#6B6560}.sh-c .nu dd{font-size:20px;line-height:26px;color:#0B0B12}.sh-c .nu .gr dd{color:#15803D}
.sh-c .go-w{padding:16px 6px!important;font-size:19px;line-height:25px;color:#0B0B12}.sh-c .go-w small{margin-bottom:4px;color:#6B6560}
.sh-c .sx{padding:0 6px!important}.sh-c .sx li{height:46px}
.sh-c .fd{flex:none;padding:16px 4px 0}.is-ph .fd h2{display:none}.au.is-ph .fd input,.au.is-ph .fd textarea{font-size:16px}
.is-ph .ofl .rw{height:60px}.is-ph .of-i .rw{height:58px}.is-ph .rw .nm{line-height:19px}.is-ph .of-t{padding-left:8px}.sh-h h2{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sh-c .dk.is-mk{position:sticky;top:0;z-index:3;height:312px;box-shadow:0 -20px 0 #fff,0 14px 14px -4px rgba(255,255,255,.96)}.sh-c .is-mk.is-track .fo{top:-154px}.sh-c .is-mk.is-track:has(.is-open) .fo{top:-172px}.sh-c .is-mk.is-whatsapp .fo{top:-66px}
.au .sh-c .of-s{padding:14px 6px 10px;font-size:21px;line-height:34px}.au .sh-c .of-s select{height:29px;line-height:28px;font-size:21px}
.sh-c .is-mk~.pc{display:grid;grid-template-columns:1fr 1fr;gap:0;padding:6px}
.of-b{display:flex;gap:8px;padding:8px 4px 12px}.au .of-b .cn{flex:1;justify-content:center;height:40px;font-size:14px}
.sh-c .of-l li{gap:9px;height:48px;padding:0 6px}.sh-c .of-l em{padding:0 8px}.au .sh-c .of-n{grid-template-columns:1fr;gap:8px;margin:0 6px;padding:14px 0 4px}.sh-c .of-n div{display:flex;align-items:baseline;gap:8px}.sh-c .er{padding:10px 6px 0}
.sh-f{flex:none;padding:12px 18px calc(16px + env(safe-area-inset-bottom));border-top:1px solid #EFEDE9}.sh-f.is-r{justify-content:flex-end}.au.is-ph .sh-f .bt.is-l{padding:0 20px}

/* while it loads */
.wt{border-radius:22px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.06);height:616px;margin-top:42px;padding:26px 24px}.wt .wr{width:46%;margin:0 0 30px}
.of-w{padding:22px 14px}.of-w .wr{width:46%;margin:0 0 26px}
@media(prefers-reduced-motion:reduce){.au *,.au *::before,.au *::after{animation:none!important;transition:none!important}}
`;
