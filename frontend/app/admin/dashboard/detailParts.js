// More details (phase 191): what its tabs and the window with one channel's people add to the shared look.
export const CHANNEL_LOOK = { push: ['push', 't-look'], email: ['mail', 't-cart'], whatsapp: ['wa', 't-done'] };

export const DETAIL_CSS = `
.dd-k{display:flex;flex-wrap:wrap;gap:12px;padding-bottom:22px}
.dd-k>button{flex:1 1 200px;display:grid;gap:4px;padding:15px 16px 14px;border-radius:16px;box-shadow:inset 0 0 0 1px #E6E4E0;color:#6B6560;transition:box-shadow .16s}
.dd-k>button:hover{box-shadow:inset 0 0 0 1px #B9B5AF}
.dd-k em{display:flex;align-items:center;gap:10px;font-style:normal}.dd-k em>:last-child{width:15px;height:15px;margin-left:auto;color:#A8A29E}.dd-k .lo-ic{color:var(--c)}.dd-k b{font-family:var(--disp);font-weight:600;font-size:30px;line-height:38px;letter-spacing:-.035em;color:#0B0B12}
.dd-k i{font-style:normal;font-size:13.5px}.dd-k span{font-weight:550;color:#0B0B12;white-space:nowrap}
.dd-2{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:0 28px}
.dd-2 .lo-t{table-layout:fixed}.dd-2 .lo-t th:first-child{width:46%}.dd-2 .lo-t td{height:46px;padding:4px 12px;font-variant-numeric:tabular-nums}
.dd-2 .lo-t .lo-ic{display:none}
.dd-d{display:flex;gap:8px}.dd-d .lo-i{width:150px;height:34px;padding:0 10px}
.dd-b{flex:1.6;height:8px;border-radius:99px;overflow:hidden;background:#F1F0ED}.dd-b i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,color-mix(in srgb,var(--ac) 55%,#fff),var(--ac))}
.dd-m{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 14px;padding:0 0 12px;color:#57534E}.dd-m>b{font-family:var(--disp);font-weight:600;font-size:38px;line-height:46px;letter-spacing:-.04em;color:#0B0B12}
.dd-m b{font-weight:600}

/* one channel: who got what */
.ud{min-height:min(600px,calc(100vh - 170px))}
.ud .lo-nu{padding:2px 0 16px}
.ud-r{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding-bottom:12px}.ud-r>.is-e{margin-left:auto}
.ud-q{position:relative;display:flex;align-items:center;flex:1 1 220px;min-width:0}.ud-q .lo-ic{position:absolute;left:13px;width:16px;height:16px;color:#6B6560;pointer-events:none}.ud-q .lo-i{padding-left:38px;border-radius:99px;height:38px}
.ud-n{padding:2px 0 8px;font-size:13.5px;color:#6B6560}
.ud-w{margin:0 -12px}
.ud .lo-rw{min-height:56px}.ud .lo-nm small{line-height:18px}.ud .lo-sq{border-radius:50%;font-size:12px;font-weight:600;color:#57534E}
.ud .lo-rw>.lo-ic{width:15px;height:15px;color:#A8A29E;transition:transform .2s}.ud .lo-ro.is-open .lo-rw>.lo-ic{transform:rotate(90deg)}
.ud-v{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px}
.ud-j{align-items:flex-start!important;padding:10px 0}.ud-j p{min-width:0}.ud-j b{display:block;font-weight:550;color:#0B0B12;overflow-wrap:anywhere}.ud-j small{display:block;font-size:13px;line-height:18px}
.ud-p{display:flex;align-items:center;justify-content:flex-end;gap:10px;padding:12px 0 2px;color:#6B6560}
.ud-i{padding:14px 0;border-top:1px solid #EFEDE9;display:grid;gap:9px}.ud-i:first-child{border-top:0}
.ud-i>div:first-child{display:flex;align-items:center;gap:12px}.ud-i>div:first-child .lo-nm small{font-size:13px}
.ud-i>p{padding:10px 14px;border-radius:14px;background:#F6F5F2;color:#292524;white-space:pre-wrap;overflow-wrap:anywhere}.ud-i>p b{display:block;font-weight:600;color:#0B0B12}
.ud-i img{display:block;width:180px;max-height:110px;object-fit:cover;border-radius:12px}
.ud-i>footer{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:32px}.ud-i>footer>:only-child{margin-left:auto}

@media (min-width:1620px){.dd-2 .lo-t td{height:50px}.dd-2{gap:0 40px}}
@media (max-width:1099px){.dd-2{grid-template-columns:minmax(0,1fr);gap:18px}}
@media (max-width:759px){
.dd-k{gap:8px;padding-bottom:12px}.dd-k>button{flex:1 1 100%;display:flex;align-items:baseline;gap:8px;padding:11px 14px}.dd-k em{flex:1;align-self:center}.dd-k em>:last-child{display:none}.dd-k b{font-size:22px;line-height:28px}
.dd-2 .lo-t th,.dd-2 .lo-t td{padding:4px 6px}.dd-2 .lo-t th:first-child{width:43%}.dd-2 .lo-t th span{display:none}.dd-2 .lo-t .lo-ic{display:block;margin-left:auto;color:var(--c)}
.dd-d{flex:1 1 100%}.dd-d .lo-i{flex:1;width:auto}.dd-b{display:none}
.ud-r>.is-e,.ud-r>.ud-q~.lo-sel~.lo-sel{display:none}.ud-v .is-x{display:none}.ud .lo-sub{padding-left:12px}
}`;
