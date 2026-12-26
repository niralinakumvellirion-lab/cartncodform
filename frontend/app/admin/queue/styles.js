// The Queue's own styles: the calendar, the picked day, the forms and the previews. The rest is in look/styles.js.
// A notification on a computer (DesktopNotification in parts.jsx): the festival window on the Dashboard shows it too.
export const COMPUTER_CSS = `.qu-dn{max-width:360px;margin:auto 0}.qu-dn>img{display:block;width:100%;aspect-ratio:2/1;object-fit:cover}.qu-dn>div{padding:14px 16px 16px}.qu-dn b{display:block;font-weight:600;color:#0B0B12;overflow-wrap:anywhere}.qu-dn p{margin-top:2px;color:#57534E;overflow-wrap:anywhere}.qu-dn small{display:block;margin-top:8px;font-size:12.5px;color:#6B6560}`;

export const QUEUE_CSS = `
.qu{display:flex;flex-direction:column;flex:1;min-width:0}

/* the month */
.qu-mo{display:flex;align-items:center;gap:4px;padding:6px 6px 8px 12px}.qu-mo h2{margin-right:auto;font-family:var(--disp);font-weight:600;font-size:19px;line-height:28px;letter-spacing:-.025em;color:#0B0B12}.qu-mo .lo-btn{margin-right:6px}
.qu-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));padding:0 4px}
.qu-wd{padding:4px 0 8px 9px;font-size:13px;line-height:18px;color:#6B6560}
.qu-c{position:relative;display:flex;flex-direction:column;gap:3px;min-width:0;min-height:68px;padding:5px 3px;border-top:1px solid #EFEDE9}
.qu-c>*{position:relative}.qu-c>b,.qu-f{pointer-events:none}
.qu-cb{position:absolute!important;inset:3px 1px;border-radius:11px;transition:background .16s}.qu-cb:hover{background:rgba(28,25,23,.035)}
.qu-c.is-now .qu-cb{box-shadow:inset 0 0 0 1px var(--c)}.qu-c.is-over .qu-cb{background:#F1F0ED;box-shadow:inset 0 0 0 1px #0B0B12}.is-drag .qu-c.is-past{opacity:.4}
.qu-c>b{display:grid;align-items:center;align-self:flex-start;height:22px;padding:0 6px;border-radius:99px;font-weight:550;font-size:13px;line-height:1;font-variant-numeric:tabular-nums;color:#0B0B12}
.qu-c.is-past>b,.qu-c.is-out>b{font-weight:400;color:#6B6560}.qu-c.is-today>b{justify-items:center;min-width:22px;padding:0 4px;background:#0B0B12;color:#fff;font-weight:600}
.qu-f{padding:0 4px 0 6px;margin-right:-2px;font-size:11.5px;line-height:13px;letter-spacing:-.01em;font-weight:550;color:color-mix(in srgb,var(--c) 82%,#000);overflow-wrap:break-word}.is-out .qu-f,.is-past .qu-f{color:#6B6560}
.qu-is{display:flex;flex-wrap:wrap;gap:3px;padding:0 5px}
.qu-i{display:flex;align-items:center;gap:5px;min-width:0;height:20px;padding:0 4px;border-radius:7px;background:color-mix(in srgb,var(--c) 11%,#fff);color:color-mix(in srgb,var(--c) 82%,#000);cursor:grab}.qu-i .lo-ic{width:12px;height:12px;stroke-width:2}.qu-i i{display:none;font-style:normal}
.qu-i.is-done{background:#F1F0ED;color:#6B6560}.qu-i.is-off,.qu-ro.is-off{opacity:.4}

/* the picked day */
.qu-day{padding:14px 0 6px;border-top:1px solid #EFEDE9}.qu-day .lo-h{margin:0;padding:0 12px 8px;word-spacing:.08em}
.qu-ro[draggable=true] .lo-nm{cursor:grab}.qu-w,.qu-t{display:none}.qu-en{display:flex;flex:none;align-items:center;justify-content:flex-end;gap:12px}.qu-ro .lo-nm small{text-overflow:ellipsis}
.qu-sh{display:flex;justify-content:flex-end;align-items:center;gap:18px;min-height:36px;padding:4px 14px 0 12px}
.qu-ac{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:2px 14px 12px 56px;animation:lo-in .26s var(--ease)}.qu-ac .is-bad{margin-left:auto}
.qu-add{display:flex;align-items:center;gap:8px;min-height:54px;padding:0 14px 0 12px}.qu-add>b{margin:0 auto 0 4px;font-weight:500;color:#57534E;white-space:nowrap}.qu-none{padding:10px 12px;color:#6B6560}

.qu-ag{display:none;margin-left:8px;font-style:normal;font-weight:400;color:#6B6560}

/* what the seller planned, day by day */
.qu-gr{padding-bottom:10px}.qu-gr h2{display:flex;align-items:baseline;gap:9px;padding:8px 12px 4px;font-weight:550;font-size:14px;line-height:20px;color:#0B0B12}.qu-gr h2 small{font-size:13.5px;font-weight:400;color:#6B6560}
.qu-ep{width:52px;height:52px;margin-bottom:8px;border-radius:16px}.qu-ep .lo-ic{width:26px;height:26px}

/* what the app sends */
.qu-jo small em{display:none}.qu-jo>.lo-co{width:122px}.qu-r{display:flex;flex:none;width:92px}.lo-hd.qu-jo>:nth-child(1){flex:1;padding-left:44px}.lo-hd.qu-jo>:nth-child(2){display:none}.lo-hd.qu-jo>:nth-child(3){width:122px}.lo-hd.qu-jo>:nth-child(4){width:92px}

/* writing */
.qu-fm{display:flex;flex-direction:column;flex:1;animation:lo-in .26s var(--ease)}.qu-fs{display:grid;gap:20px;max-width:680px}
.qu-fs .lo-f>span{display:flex;justify-content:space-between;gap:12px}.qu-n{font-weight:400;font-size:13px;color:#6B6560;font-variant-numeric:tabular-nums}
.qu-ti{width:150px}.qu-dt{width:240px}
.qu-tp,.qu-sg,.qu-sb{display:grid;gap:10px}.qu-tp>span,.qu-sg>span,.qu-sb>span{display:flex;justify-content:space-between;gap:12px;font-weight:550;color:#1C1917}
.qu-tl{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;max-height:308px;padding:1px;overflow-y:auto}.qu-tl span,.qu-tl small{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.qu-tl .lo-rd>span{flex:1}
.qu-tw{display:grid;gap:18px;padding:12px 0}.qu-tw .lo-wr{width:52%}
.qu-sg .lo-rd>span{flex:1;display:flex;justify-content:space-between;gap:12px}.qu-sg em{font-style:normal;font-weight:400;color:#6B6560;font-variant-numeric:tabular-nums}
.qu-qs{display:flex;flex-wrap:wrap;gap:8px;margin-top:-8px}
.qu-sb li{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:40px;border-top:1px solid #EFEDE9;color:#57534E}.qu-sb li:last-child{border-bottom:1px solid #EFEDE9}.qu-sb .lo-a:disabled{color:#A8A29E}

/* the dark side */
.qu-cap{font-weight:500;color:rgba(255,255,255,.86);text-align:center}
.qu-no{margin:auto;text-align:center}.qu-no b{font:600 19px/26px var(--disp);letter-spacing:-.025em}.qu-no p{margin-top:4px;color:rgba(255,255,255,.72)}
.qu-em{display:flex;flex-direction:column;flex:1;min-height:0}.qu-em.is-mobile{width:300px;max-width:100%}.qu-em>header{flex:none;padding:14px 16px;font-weight:600;color:#0B0B12;border-bottom:1px solid #EFEDE9;overflow-wrap:anywhere}.qu-em>div{flex:1!important;min-height:0}.qu-em.is-desktop{flex:none}.qu-em.is-desktop>div{padding:12px}
${COMPUTER_CSS}
.qu-se .lo-dk{margin:0;height:430px;min-height:0}.qu-b{font-weight:600;color:#0B0B12}

@media (min-width:1620px){
.qu-mo{padding:10px 10px 10px 14px}.qu-mo h2{font-size:21px}
.qu-c{min-height:92px;padding:7px 5px}.qu-c>b{height:24px;font-size:14px}.qu-c.is-today>b{min-width:24px}.qu-f{font-size:12.5px;line-height:15px}
.qu-is{gap:4px}.qu-i{width:100%;height:23px;padding:0 7px}.qu-i i{display:block;font-size:12.5px;line-height:23px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.qu-ro .lo-nm small,.qu-jo .lo-nm small{display:none}.qu-w{display:block;flex:none;width:236px;color:#57534E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.qu-ag{display:inline}.qu-t{display:block;width:76px}.qu-en{width:150px}
.lo-hd.qu-jo>:nth-child(2){display:block;width:236px}.qu-em.is-mobile{width:372px}
}
@media (max-width:1099px){.lo-hd.qu-jo{display:none}.qu-jo>.lo-co{width:auto;font-size:13px}.qu-r{width:auto}}
@media (max-width:759px){
.qu-mo{padding:6px 4px 4px 8px}.qu-cal{padding:0 2px}.qu-wd{padding:4px 0 6px;text-align:center}
.qu-c{flex-flow:row wrap;justify-content:center;align-content:flex-start;min-height:50px;padding:5px 2px}.qu-c>b,.qu-c.is-today>b{justify-items:center;width:24px;height:24px;margin:0 calc(50% - 12px);padding:0;font-size:14px}
.qu-f{width:5px;height:5px;margin:0;padding:0;border-radius:50%;background:var(--c);font-size:0;line-height:0}.qu-is{gap:3px;padding:0;pointer-events:none}.qu-i{width:5px;height:5px;padding:0;border-radius:50%;background:var(--c)}.qu-i.is-done{background:#A8A29E}.qu-i .lo-ic{display:none}.qu-i:nth-child(n+4){display:none}
.qu-day .lo-h{padding:0 8px 6px}.qu-x{display:none}.qu-ac{padding:4px 8px 12px}.qu-ac .lo-btn,.qu-qs .lo-btn{padding:0 11px}
.qu-add{flex-wrap:wrap;padding:8px 8px 6px}.qu-add .lo-sq{display:none}.qu-add>b{width:100%;margin:0}.qu-add .lo-btn{flex:1;padding:0 6px}
.qu-gr h2{padding:8px 8px 4px}.qu-fs{gap:18px}.qu-ti,.qu-dt{width:100%}
}
@media (max-width:480px){.qu-jo>.lo-co{display:none}.qu-jo small em{display:inline;font-style:normal}}
`;
