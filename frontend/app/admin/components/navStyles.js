// The open menu item's pages (phase 184): a slim list right beside Shopify's sidebar, where there is room for it.
// Below LIST px (a phone, a tablet, Sidekick open) the same pages open from a button at the top of the page.
export const LIST = 1100;
const mask = (d, w) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='${w}' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='${d}'/%3E%3C/svg%3E")`;
const DOWN = mask('m6 9.500 6 6 6-6', 2.4);
const TICK = mask('m5 12.500 4.500 4.500L19 7.500', 2.4);

export const NAV_CSS = `
.pg{display:none}
.pg a,.hb-p a{display:flex;align-items:center;white-space:nowrap;text-decoration:none;font-size:14px;line-height:20px;font-weight:500}
.pg a:focus-visible,.hb-p a:focus-visible,.hb-b:focus-visible{outline:2px solid #4F46E5;outline-offset:2px}
.pg-m{padding:14px 18px 0}
@media (min-width:${LIST}px){
.pg{position:fixed;z-index:3;left:12px;top:22px;width:144px;display:grid;gap:2px}.pg-m{display:none}
.pg a{height:34px;padding:0 12px;border-radius:10px;color:#57534E;transition:color .16s}.pg a:hover{color:#0B0B12}.pg a.is-on{background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.08),0 1px 2px rgba(28,25,23,.05);font-weight:600;color:#0B0B12}
.pg~.ad-b,.pg-n:has(+div .pg){padding-left:160px}
}
/* From here a centred page leaves room for the list by itself. */
@media (min-width:1800px){.pg{top:30px}.pg~.ad-b,.pg-n:has(+div .pg){padding-left:0}}
.hb{position:relative;width:fit-content}
.hb-b{display:flex;align-items:center;gap:7px;margin:0;padding:0;border:0;background:none;font:inherit;letter-spacing:inherit;color:#0B0B12;white-space:nowrap;cursor:pointer}
.pg-m .hb-b{height:34px;font-family:var(--font-display),"Inter Tight Fallback",sans-serif;font-size:22px;line-height:30px;font-weight:600;letter-spacing:-.025em}
.hb-b i{width:26px;height:26px;flex:none;border-radius:50%;background:#E3E1DD}.hb-b i::after{content:"";display:block;width:26px;height:26px;background:#292524;-webkit-mask:${DOWN} 50% 54%/14px no-repeat;mask:${DOWN} 50% 54%/14px no-repeat;transition:transform .2s}.hb-b[aria-expanded="true"] i::after{transform:rotate(180deg)}
.hb-x{position:fixed;inset:0;z-index:20}
.hb-p{position:absolute;z-index:21;left:-6px;top:38px;width:250px;padding:6px;border-radius:18px;background:#fff;box-shadow:0 0 0 1px rgba(28,25,23,.08),0 24px 50px -18px rgba(28,25,23,.34);letter-spacing:0}
.hb-p a{justify-content:space-between;height:46px;padding:0 12px;border-radius:12px;font-size:15.5px;color:#292524}.hb-p a:hover{background:#F4F4F2}.hb-p a.is-on{font-weight:600;color:#0B0B12}
.hb-p a.is-on::after{content:"";width:16px;height:16px;background:#4F46E5;-webkit-mask:${TICK} 50%/contain no-repeat;mask:${TICK} 50%/contain no-repeat}
@media (min-width:760px){.hb-p{width:224px}.hb-p a{height:38px;font-size:14px}}
`;
