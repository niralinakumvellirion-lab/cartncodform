'use client';

import InlineStyle from '../../components/InlineStyle';
import { useEffect, useState } from 'react';
import { apiSend } from '../../../lib/api';
import { useStoreProduct, formatMoney } from '../../../lib/storeProduct';
import { Places } from '../look';

const CM_PER_IN = 2.54;
const KG_PER_LB = 0.45359237;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

/** Size advisor words the store can change — same defaults and limits as backend utils/sizeFinder.js. */
export const ADVISOR_TEXT_DEFAULTS = {
  womenLabel: 'Woman',
  menLabel: 'Man',
  advisorTitle: 'Find my size',
  step1Title: 'Choose your avatar base',
  step1Text: 'Pick the one closest to you.',
  step2Title: 'Enter your height and weight',
  step2Text: 'Used only to work out your size.',
  step3Title: 'Choose your build',
  step3Text: 'Pick the one that looks most like you.',
  creatingTitle: 'Creating your avatar',
  resultTitle: 'Recommended size',
  addToBagText: 'Add to cart',
  privacyText: 'Your data stays private and secure',
};
export const ADVISOR_TEXT_MAX = {
  womenLabel: 24, menLabel: 24, advisorTitle: 30, step1Title: 50, step1Text: 90,
  step2Title: 50, step2Text: 90, step3Title: 50, step3Text: 90, creatingTitle: 40,
  resultTitle: 40, addToBagText: 40, privacyText: 80,
};
export const ADVISOR_OPTION_DEFAULTS = { liveEstimate: true, rememberSize: true, addToBag: true, sizeChart: true };
/** Text with an empty value falling back to the default; {size} filled in. */
export function advisorText(texts, key, size) {
  const v = texts && typeof texts[key] === 'string' && texts[key].trim() ? texts[key].trim() : ADVISOR_TEXT_DEFAULTS[key];
  return size == null ? v : v.replace(/\{size\}/g, size);
}
// Same builds as ccf-size.js; "average" is shown as Balanced.
export const BUILDS = [
  ['slim', 'Slim', 'Lean, narrow frame', 0.86],
  ['athletic', 'Athletic', 'Broad chest, fit waist', 1.02],
  ['average', 'Balanced', 'Average proportions', 1],
  ['broad', 'Broad', 'Wider, fuller frame', 1.18],
];

export function heightLabel(cm, unit) {
  if (unit !== 'ft') return `${Math.round(cm)} cm`;
  const totalIn = Math.round(cm / CM_PER_IN);
  return `${Math.floor(totalIn / 12)}′ ${totalIn % 12}″`;
}
export function weightLabel(kg, unit) {
  return unit === 'lb' ? `${Math.round(kg / KG_PER_LB)} lb` : `${Math.round(kg)} kg`;
}
/** Corner radius of the product-page button: 24 or more = fully round. Same rule as ccf-size.js. */
export function ctaRadius(v) {
  const n = Number(v);
  if (v === undefined || v === null || v === '' || !Number.isFinite(n) || n >= 24) return '999px';
  return `${Math.max(0, Math.round(n))}px`;
}
/** Mannequin scale from height/weight and build — same rule as ccf-size.js figureSvg. */
export function figureScale(heightCm, weightKg, build = 'average') {
  const bmi = weightKg / ((heightCm / 100) ** 2);
  const b = BUILDS.find((x) => x[0] === build);
  return {
    x: Math.max(0.8, Math.min(1.4, (bmi / 22) * (b ? b[3] : 1))),
    y: Math.max(0.88, Math.min(1.08, heightCm / 172)),
  };
}
/** The recommended size with its neighbours and their notes (same as the storefront result). */
export function sizeRows(chartSizes, rec) {
  const at = chartSizes.indexOf(String(rec));
  if (at === -1) return [{ size: String(rec), note: 'Recommended', rec: true }];
  return chartSizes.slice(Math.max(0, at - 1), at + 2).map((s) => {
    const i = chartSizes.indexOf(s);
    return { size: s, note: i === at ? 'Recommended' : i < at ? 'Fits close' : 'Roomy fit', rec: i === at };
  });
}

const I = (props) => (
  <svg width={props.s || 14} height={props.s || 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={props.w || 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{props.children}</svg>
);
const TYPE_ICON = {
  baby: <><path d="M9 3h6l1 3 4 2-2 4-2-1v9H8v-9l-2 1-2-4 4-2z" /><path d="M10 6c.6.7 1.2 1 2 1s1.4-.3 2-1" /></>,
  shoes: <><path d="M3 16.5V8.5c0-.8.7-1.5 1.5-1.5H7l2 3.5c.9 1.6 2.6 2.5 4.4 2.5H15l4 1.2c1.2.4 2 1.4 2 2.6v.7H3z" /><path d="M3 19h18" /></>,
  rings: <><circle cx="12" cy="14.5" r="6" /><path d="M9.5 8.8 8 5.5h8l-1.5 3.3" /><path d="M10 5.5 12 3l2 2.5" /></>,
  bangles: <><ellipse cx="12" cy="12" rx="8.5" ry="4.5" /><ellipse cx="12" cy="12" rx="5.5" ry="2.6" /></>,
};
const SAMPLE_PRODUCT = { baby: 'Cotton Baby Romper', shoes: 'Canvas Sneakers', rings: 'Diamond Solitaire Ring', bangles: 'Glass Bangle Set' };
const HANGER = <><path d="M12 6a2 2 0 1 1 2 2c-1 .4-2 1-2 2.2V11" /><path d="M12 11 3.5 17a1.5 1.5 0 0 0 .9 2.7h15.2a1.5 1.5 0 0 0 .9-2.7L12 11z" /></>;
const CHECK = <path d="M5 12l5 5L20 7" />;

// The sample worn on the result avatar — the same cuts as ccf-size.js, with a sample fabric (on the store
// the fabric is the product's own photo). Woman: a flared kurti in a rose block print; Man: a straight kurta
// with a mandarin collar in indigo.
export const SAMPLE_OUTFIT = {
  women: { name: 'Floral Cotton Kurti', price: '₹1,299', path: 'products/floral-cotton-kurti', thumb: 'linear-gradient(135deg,#F2C9D3,#E0A2B2)' },
  men: { name: 'Cotton Kurta', price: '₹1,499', path: 'products/cotton-kurta', thumb: 'linear-gradient(135deg,#4A6A92,#2E4A6E)' },
};
const KURTA = {
  men: {
    body: 'M25 27.5Q32 32.5 39 27.5L46.5 29.5Q50.6 31 51.7 39L52.9 62L48.3 62.6L46.3 47L45.4 74L47.3 100L49.2 121Q32 123.2 14.8 121L16.7 100L18.6 74L17.7 47L15.7 62.6L11.1 62L12.3 39Q13.4 31 17.5 29.5Z',
    detail: 'M26.6 25.6Q32 28 37.4 25.6L37 28Q32 30.4 27 28ZM32 30V50M48.3 62.6L52.9 62M15.7 62.6L11.1 62M15.2 117.8Q32 120 48.8 117.8M47.4 104.5L48.5 121M16.6 104.5L15.5 121M26 76L24 118M38 76L40 118',
    dots: [[32, 35], [32, 40], [32, 45]],
  },
  women: {
    body: 'M25.5 28.5Q32 35 38.5 28.5L43.5 30.5Q46.8 32.5 47.6 39L48.9 60L45 60.8L43.2 48Q41.5 56 41.6 63Q44.5 76 47.5 90L50 118Q32 121.5 14 118L16.5 90Q19.5 76 22.4 63Q22.5 56 20.8 48L19 60.8L15.1 60L16.4 39Q17.2 32.5 20.5 30.5Z',
    detail: 'M24.6 30.4Q32 37.4 39.4 30.4M32 33V41M45 58.6L48.8 57.9M19 58.6L15.2 57.9M14.5 114.6Q32 118.2 49.5 114.6M47.9 97L49.6 118M16.1 97L14.4 118M27.5 66Q26 90 23 114M36.5 66Q38 90 41 114M23 63.5Q32 66 41 63.5',
    dots: [],
  },
};
function Garment({ id, gender = 'men' }) {
  const woman = gender === 'women';
  const k = woman ? KURTA.women : KURTA.men;
  return (
    <>
      <defs>
        {woman ? (
          <pattern id={`${id}f`} width="6" height="6" patternUnits="userSpaceOnUse">
            <rect width="6" height="6" fill="#E9B9C5" />
            <circle cx="3" cy="3" r="1.25" fill="#fff" fillOpacity=".85" />
            <circle cx="3" cy="3" r=".45" fill="#C2185B" fillOpacity=".7" />
            <circle cx="0" cy="0" r=".55" fill="#8E244D" fillOpacity=".5" /><circle cx="6" cy="6" r=".55" fill="#8E244D" fillOpacity=".5" />
          </pattern>
        ) : (
          <pattern id={`${id}f`} width="3" height="3" patternUnits="userSpaceOnUse">
            <rect width="3" height="3" fill="#3D5A80" />
            <path d="M0 3L3 0" stroke="#fff" strokeOpacity=".08" strokeWidth=".6" />
          </pattern>
        )}
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity=".26" /><stop offset=".22" stopColor="#fff" stopOpacity=".1" />
          <stop offset=".5" stopColor="#000" stopOpacity="0" /><stop offset=".78" stopColor="#000" stopOpacity=".06" />
          <stop offset="1" stopColor="#000" stopOpacity=".28" />
        </linearGradient>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".16" /><stop offset=".35" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".12" />
        </linearGradient>
      </defs>
      <g className="sfp-garment" data-kind="kurta" data-cut={woman ? 'women' : 'men'}>
        <path d={k.body} fill={`url(#${id}f)`} />
        <path d={k.body} fill={`url(#${id}s)`} />
        <path d={k.body} fill={`url(#${id}l)`} />
        <path d={k.body} fill="none" stroke="#000" strokeOpacity=".28" strokeWidth=".45" strokeLinejoin="round" />
        <path d={k.detail} fill="none" stroke={woman ? '#7A1F42' : '#000'} strokeOpacity={woman ? '.45' : '.22'} strokeWidth=".5" strokeLinecap="round" />
        {k.dots.map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r=".75" fill="#F4E9D8" stroke="#000" strokeOpacity=".3" strokeWidth=".25" />)}
      </g>
    </>
  );
}


// Sample baby in a romper in the baby preview (on the store the outfit is the product photo) — same figure as ccf-size.js.
function SampleBaby() {
  const romper = 'M30 44Q45 49 60 44L66 50L64 60L60 58L61 78Q60 90 52 92L47 86H43L38 92Q30 90 29 78L30 58L26 60L24 50Z';
  const skin = 'url(#sfpbabyskin)';
  return (
    <svg className="sfp-baby" data-outfit="romper" viewBox="0 0 90 140" aria-hidden="true">
      <defs>
        <pattern id="sfpbabyf" width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill="#BFD6EE" /><circle cx="3" cy="3" r="1" fill="#fff" fillOpacity=".8" />
        </pattern>
        <radialGradient id="sfpbabyskin" cx=".45" cy=".35" r=".75"><stop offset="0" stopColor="#FBE9DA" /><stop offset="1" stopColor="#EBC9AC" /></radialGradient>
      </defs>
      <ellipse cx="45" cy="131" rx="26" ry="4" fill="#000" fillOpacity=".1" />
      <path d="M30 46Q22 50 20 62Q19 70 23 72Q27 72 28 66L31 54Z M60 46Q68 50 70 62Q71 70 67 72Q63 72 62 66L59 54ZM31 78Q30 98 32 112Q32 120 38 120Q43 119 43 112L44 82Z M59 78Q60 98 58 112Q58 120 52 120Q47 119 47 112L46 82Z" fill={skin} stroke="#D9B89A" strokeWidth=".7" />
      <ellipse cx="37" cy="121" rx="7" ry="4" fill={skin} stroke="#D9B89A" strokeWidth=".7" />
      <ellipse cx="53" cy="121" rx="7" ry="4" fill={skin} stroke="#D9B89A" strokeWidth=".7" />
      <path d={romper} fill="url(#sfpbabyf)" stroke="#000" strokeOpacity=".25" strokeWidth=".6" />
      <path d="M32 47Q45 52 58 47M38 92Q45 88 52 92" fill="none" stroke="#000" strokeOpacity=".2" strokeWidth=".6" />
      {[[45, 80], [42, 85], [48, 85]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1" fill="#fff" stroke="#000" strokeOpacity=".25" strokeWidth=".3" />)}
      <circle cx="27" cy="27" r="4" fill={skin} stroke="#D9B89A" strokeWidth=".7" />
      <circle cx="63" cy="27" r="4" fill={skin} stroke="#D9B89A" strokeWidth=".7" />
      <circle cx="45" cy="26" r="18" fill={skin} stroke="#D9B89A" strokeWidth=".7" />
      <path d="M40 9Q45 4 49 9Q46 7 44 10" fill="none" stroke="#8B6B52" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M36 27Q39 29.5 42 27M48 27Q51 29.5 54 27" fill="none" stroke="#6B4F3A" strokeWidth="1.1" strokeLinecap="round" />
      <path d="M41 34Q45 37 49 34" fill="none" stroke="#C0705E" strokeWidth="1.1" strokeLinecap="round" />
      <circle cx="34" cy="32" r="2.6" fill="#F4A6A0" fillOpacity=".45" /><circle cx="56" cy="32" r="2.6" fill="#F4A6A0" fillOpacity=".45" />
    </svg>
  );
}

// The address shown in the preview's browser bar.
const PRODUCT_PATH = {
  clothing: 'products/cotton-kurta', baby: 'products/cotton-baby-romper', shoes: 'products/canvas-sneakers',
  rings: 'products/diamond-solitaire-ring', bangles: 'products/glass-bangle-set',
};
// Browser bar (desktop) or phone status bar (mobile) on top of a preview.
function DeviceBar({ device, path }) {
  if (device === 'mobile') {
    return (
      <div className="sfp-phonebar" aria-hidden="true">
        <span>9:41</span><i className="sfp-notch" /><span className="sfp-phoneicons"><b /><b /><b /></span>
      </div>
    );
  }
  return (
    <div className="sfp-browserbar" aria-hidden="true">
      <span className="sfp-dots"><i /><i /><i /></span>
      <span className="sfp-url">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
        yourstore.com/{path}
      </span>
    </div>
  );
}

// Sample glass bangle set for the bangles preview — the same fanned set as ccf-size.js bangleSvg (on the store
// the bangles show the product's own photo). The dashed circle is the shopper's hand at an exact fit.
function SampleBangles() {
  const ring = (x) => `M${x - 50} 86a50 50 0 1 0 100 0a50 50 0 1 0 -100 0ZM${x - 45} 86a45 45 0 1 0 90 0a45 45 0 1 0 -90 0Z`;
  const set = [[-12, '#C2185B'], [-4, '#D4AF6A'], [4, '#C2185B'], [12, '#D4AF6A']];
  return (
    <svg className="sfp-bangle" data-kind="set" viewBox="0 0 160 170" aria-hidden="true">
      <defs>
        <linearGradient id="sfpbsh" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset=".35" stopColor="#fff" stopOpacity=".06" /><stop offset=".7" stopColor="#000" stopOpacity=".05" /><stop offset="1" stopColor="#000" stopOpacity=".32" />
        </linearGradient>
      </defs>
      <ellipse cx="80" cy="161" rx="50" ry="4.5" fill="#000" fillOpacity=".08" />
      <circle cx="80" cy="86" r="43" fill="#F1E6DA" fillOpacity=".7" />
      {set.map(([dx, color]) => (
        <g key={dx}>
          <path d={ring(80 + dx)} fillRule="evenodd" fill={color} />
          <path d={ring(80 + dx)} fillRule="evenodd" fill="url(#sfpbsh)" />
          <path d={ring(80 + dx)} fillRule="evenodd" fill="none" stroke="#000" strokeOpacity=".3" strokeWidth=".8" />
          <path d={`M${80 + dx - 45} 74A47 47 0 0 1 ${80 + dx - 14} 42`} fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.1" strokeLinecap="round" />
        </g>
      ))}
      <path d="M40 34l1.8 3.6 3.6 1.8-3.6 1.8-1.8 3.6-1.8-3.6-3.6-1.8 3.6-1.8z" fill="#fff" />
      <circle cx="80" cy="86" r="43" fill="none" stroke="#5E544B" strokeWidth="1.1" strokeDasharray="3 2.4" />
      <text x="80" y="88.8" textAnchor="middle" fontSize="8" fontWeight="600" fill="#7A6F64">Your hand</text>
    </svg>
  );
}

// Sample diamond solitaire in gold for the rings preview — the same ring shape as ccf-size.js ringSvg (on the
// store the stone shows the product's own photo). The dashed circle is the shopper's finger at an exact fit.
function SampleRing() {
  const band = 'M40 108a40 40 0 1 0 80 0a40 40 0 1 0 -80 0ZM47 108a33 33 0 1 0 66 0a33 33 0 1 0 -66 0Z';
  const prongs = [[94.9, 30.2], [94.9, 59.8], [65.1, 30.2], [65.1, 59.8]];
  const claws = [[93.9, 31.3], [93.9, 58.7], [66.1, 31.3], [66.1, 58.7]];
  return (
    <svg className="sfp-ring" data-kind="solitaire" data-metal="gold" viewBox="0 0 160 170" aria-hidden="true">
      <defs>
        <linearGradient id="sfpringm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9C6F1C" /><stop offset=".28" stopColor="#F6DC8E" /><stop offset=".5" stopColor="#D4AF6A" /><stop offset=".72" stopColor="#F2D27A" /><stop offset="1" stopColor="#A87A22" />
        </linearGradient>
        <linearGradient id="sfprings" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".5" /><stop offset=".35" stopColor="#fff" stopOpacity=".05" /><stop offset=".7" stopColor="#000" stopOpacity=".05" /><stop offset="1" stopColor="#000" stopOpacity=".3" />
        </linearGradient>
        <radialGradient id="sfpringg" cx=".38" cy=".32" r=".75"><stop offset="0" stopColor="#fff" /><stop offset=".4" stopColor="#DDEBFA" /><stop offset="1" stopColor="#8FAED2" /></radialGradient>
      </defs>
      <ellipse cx="80" cy="160" rx="40" ry="4.5" fill="#000" fillOpacity=".08" />
      <circle cx="80" cy="108" r="31.4" fill="#F1E6DA" fillOpacity=".7" />
      <path d={band} fillRule="evenodd" fill="url(#sfpringm)" />
      <path d={band} fillRule="evenodd" fill="url(#sfprings)" />
      <path d={band} fillRule="evenodd" fill="none" stroke="#000" strokeOpacity=".28" strokeWidth=".8" />
      <circle cx="80" cy="108" r="34.4" fill="none" stroke="#000" strokeOpacity=".16" strokeWidth="1.6" />
      <path d="M46 94A36 36 0 0 1 68 73" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M68 71L73 59H87L92 71Z" fill="url(#sfpringm)" stroke="#000" strokeOpacity=".25" strokeWidth=".7" />
      {prongs.map(([x, y]) => <path key={`p${x}${y}`} d={`M80 51L${x} ${y}`} stroke="url(#sfpringm)" strokeWidth="3.2" strokeLinecap="round" />)}
      <circle cx="80" cy="45" r="19" fill="url(#sfpringg)" stroke="#000" strokeOpacity=".3" strokeWidth=".8" />
      <path d="M80 26L80 64M61 45H99M66.6 31.6L93.4 58.4M93.4 31.6L66.6 58.4" stroke="#fff" strokeOpacity=".4" strokeWidth=".6" />
      <circle cx="80" cy="45" r="9" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth=".6" />
      {claws.map(([x, y]) => <circle key={`c${x}${y}`} cx={x} cy={y} r="2.6" fill="url(#sfpringm)" stroke="#000" strokeOpacity=".3" strokeWidth=".5" />)}
      <path d="M72 33l1.8 3.6 3.6 1.8-3.6 1.8-1.8 3.6-1.8-3.6-3.6-1.8 3.6-1.8z" fill="#fff" />
      <path d="M104 31l1.2 2.4 2.4 1.2-2.4 1.2-1.2 2.4-1.2-2.4-2.4-1.2 2.4-1.2z" fill="#D4AF6A" />
      <circle cx="80" cy="108" r="31.4" fill="none" stroke="#8A7F74" strokeWidth=".9" strokeDasharray="3 2.4" />
      <text x="80" y="110.6" textAnchor="middle" fontSize="7.6" fontWeight="600" fill="#7A6F64">Your finger</text>
    </svg>
  );
}

// Sample sneaker in the shoes preview (on the store the upper is the product's own photo) — same shape as ccf-size.js.
function SampleShoe() {
  const upper = 'M30 92C28 72 33 56 50 49L70 45C79 35 92 31 104 34L113 40C127 52 150 60 176 66C194 70 205 79 205 90L205 92Z';
  return (
    <svg className="sfp-shoe" data-kind="sneaker" viewBox="0 0 230 124" aria-hidden="true">
      <defs>
        <pattern id="sfpshoef" width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill="#3E6E8E" /><path d="M0 3H6M3 0V6" stroke="#fff" strokeOpacity=".08" strokeWidth="1" />
        </pattern>
        <linearGradient id="sfpshoes" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".22" /><stop offset=".45" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".26" />
        </linearGradient>
        <radialGradient id="sfpshoeg" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#000" stopOpacity=".22" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="117" cy="110" rx="96" ry="7" fill="url(#sfpshoeg)" />
      <path d="M24 91H207C212 91 213 97 211 101C209 105 204 107 198 107H34C28 107 23 103 23 98C23 94 22 91 24 91Z" fill="#F6F5F2" stroke="#000" strokeOpacity=".22" strokeWidth=".8" />
      <path d={upper} fill="url(#sfpshoef)" /><path d={upper} fill="url(#sfpshoes)" />
      <path d={upper} fill="none" stroke="#000" strokeOpacity=".3" strokeWidth=".9" strokeLinejoin="round" />
      <path d="M50 49C59 56 73 58 87 52M108 41L114 50M117 45L122 55M126 50L131 59M135 54L139 63M144 58L147 66M168 67C185 71 197 79 203 89M33 72C33 61 37 54 44 50M62 80C96 86 140 86 182 78M30 97H205" fill="none" stroke="#000" strokeOpacity=".24" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

// Same figures as ccf-size.js figureSvg: women narrower shoulders, a waist, fuller hips and a hair bun.
const WOMAN_BODY = 'M21 31c3-2.6 7-3.5 11-3.5s8 .9 11 3.5c2.6 2 3.6 4.8 4 8.2l2.3 33c.2 3-1.4 5-3.3 5s-3.1-1.6-3.4-4L43 47c-.4 5-2 10-2 15 0 6 4.5 13 4.5 22l-2.2 69c-.1 3-2 4.5-4.2 4.5s-4-1.6-4-4.4L33.5 96h-3L29 153.1c0 2.8-1.8 4.4-4 4.4s-4.1-1.5-4.2-4.5l-2.2-69c0-9 4.5-16 4.5-22 0-5-1.6-10-2-15l-1.6 26c-.3 2.4-1.6 4-3.4 4s-3.5-2-3.3-5l2.3-33c.4-3.4 1.4-6.2 4-8.2z';
function Mannequin({ heightCm, weightKg, build = 'average', h = 120, dressed = false, gender = 'men' }) {
  const woman = gender === 'women';
  const s = figureScale(heightCm, weightKg, build);
  return (
    <svg width={Math.round(h * 0.42)} height={h} viewBox="0 0 64 160" aria-hidden="true" data-gender={woman ? 'women' : 'men'}
      style={{ transform: `scale(${s.x.toFixed(3)},${s.y.toFixed(3)})`, transformOrigin: '50% 100%' }}>
      <defs>
        <linearGradient id={`sfpg${h}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#B8B8B6" /><stop offset=".5" stopColor="#D9D9D7" /><stop offset="1" stopColor="#A8A8A6" />
        </linearGradient>
      </defs>
      <g fill={`url(#sfpg${h})`}>
        {woman ? (
          <>
            <circle cx="32" cy="2.8" r="4.3" /><ellipse cx="32" cy="13.4" rx="8.4" ry="10" />
            <path d="M29 23h6v5h-6z" /><path d={WOMAN_BODY} />
          </>
        ) : (
        <>
        <ellipse cx="32" cy="13" rx="9" ry="10.5" />
        <path d="M28 23h8v5h-8z" />
        <path d="M18 30c4-3 9-3.5 14-3.5s10 .5 14 3.5c3 2 4 5 4.5 9l2.5 34c.2 3-1.5 5-3.5 5s-3.3-1.6-3.6-4L46 46l-1 30c0 6 .5 10 .5 14l-2 63c-.1 3-2 4.5-4.3 4.5s-4-1.6-4-4.4L33.5 94h-3L29 153c0 2.8-1.8 4.4-4 4.4s-4.2-1.5-4.3-4.5l-2-63c0-4 .5-8 .5-14l-1-30-2.4 28c-.3 2.4-1.6 4-3.6 4s-3.7-2-3.5-5l2.5-34c.5-4 1.5-7 4.5-9z" />
        </>
        )}
      </g>
      {dressed && <Garment id={`sfpw${h}${gender}`} gender={gender} />}
    </svg>
  );
}

/**
 * Live preview of the storefront "Find my size" — DISPLAY ONLY, the same design as ccf-size.js:
 * 1) the button shoppers see on the product page and 2) the "Try it on me"-style sheet with its screens
 * (avatar base, height & weight, build, creating, result). Re-draws from the unsaved settings: words,
 * button style/colour/corners, unit, options and the size chart for the Women/Men tab open in the editor.
 * The result uses a sample shopper and the backend maths (POST /api/size-finder/:shop/preview).
 */
export const SAMPLE_SHOPPER = {
  women: { heightCm: 162, weightKg: 60 },
  men: { heightCm: 175, weightKg: 72 },
};
export const VIEWS = [[1, 'Base'], [2, 'Height & weight'], [3, 'Build'], [4, 'Creating'], [5, 'Result']];
export const MEASURE_VIEWS = [[1, 'Measure'], [2, 'Result']];
const CLOTHING_CAPTION = '3 quick questions · takes 20 seconds';
/** Value with its unit, without trailing .0 ("25.4 cm", "52 mm"). */
export function measureLabel(v, unit) {
  const n = Math.round(Number(v) * 10) / 10;
  return `${Number.isInteger(n) ? n : n.toFixed(1)} ${unit}`;
}

/** The little drawing on the measure screen — same drawings as ccf-size.js. */
export function MeasureArt({ type, h = 78 }) {
  const a = 'var(--sfp-accent)';
  return (
    <svg width={Math.round(h * 160 / 90)} height={h} viewBox="0 0 160 90" aria-hidden="true">
      {type === 'shoes' && (
        <>
          <rect x="8" y="64" width="144" height="16" rx="4" fill="#F3F4F6" stroke="#D1D5DB" />
          {Array.from({ length: 14 }, (_, i) => <path key={i} d={`M${16 + i * 10} 64v${i % 2 ? 4 : 7}`} stroke="#9CA3AF" />)}
          <path d="M22 40c0-10 9-17 24-17h52c14 0 26 5 30 13 3 7-2 14-12 15l-18 2H44c-14 0-22-5-22-13z" fill="#EADFD3" stroke="#C8B6A3" />
          {[[128, 30, 5], [136, 36, 3.6], [139, 42, 3.2], [139, 48, 2.8], [135, 53, 2.5]].map(([cx, cy, rr]) => <circle key={cx + cy} cx={cx} cy={cy} r={rr} fill="#EADFD3" stroke="#C8B6A3" />)}
          <path d="M22 58h122" stroke={a} strokeWidth="2" /><path d="M22 54v8M144 54v8" stroke={a} strokeWidth="2" />
        </>
      )}
      {type === 'rings' && (
        <>
          <rect x="62" y="4" width="34" height="86" rx="17" fill="#F1E4D6" stroke="#D9C2AA" />
          <path d="M70 18c3 2 15 2 18 0" stroke="#D9C2AA" fill="none" />
          <ellipse cx="79" cy="58" rx="20" ry="6" fill="none" stroke="#D4A24C" strokeWidth="4" />
          <ellipse cx="79" cy="36" rx="20" ry="5.5" fill="none" stroke={a} strokeWidth="2" strokeDasharray="4 3" />
          <path d="M99 36h48" stroke={a} strokeWidth="2" strokeDasharray="4 3" />
          {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M${107 + i * 9} 40v6`} stroke="#9CA3AF" />)}
        </>
      )}
      {type === 'baby' && (
        <>
          <rect x="8" y="70" width="144" height="12" rx="4" fill="#F3F4F6" stroke="#D1D5DB" />
          {Array.from({ length: 14 }, (_, i) => <path key={i} d={`M${16 + i * 10} 70v${i % 2 ? 3 : 6}`} stroke="#9CA3AF" />)}
          <circle cx="34" cy="42" r="11" fill="#F1E4D6" stroke="#D9C2AA" />
          <path d="M45 34h52c8 0 14 4 18 8l14 2c5 1 5 9 0 10l-14 2c-4 4-10 8-18 8H45c-6 0-9-5-9-15s3-15 9-15z" fill="#DCEBFB" stroke="#A9C7EA" />
          <path d="M24 62h110" stroke={a} strokeWidth="2" /><path d="M24 58v8M134 58v8" stroke={a} strokeWidth="2" />
        </>
      )}
      {type === 'bangles' && (
        <>
          <path d="M52 86V50c0-8 2-14 6-18l4-18c1-5 8-5 9 0l1 12 2-16c1-5 8-5 9 0l1 16 2-14c1-5 8-5 9 0l1 16 2-10c1-5 8-4 8 1l-2 26c0 8-2 14-6 18v23z" fill="#F1E4D6" stroke="#D9C2AA" strokeLinejoin="round" />
          <path d="M44 48h72" stroke={a} strokeWidth="2" /><path d="M44 44v8M116 44v8" stroke={a} strokeWidth="2" />
          <ellipse cx="80" cy="80" rx="30" ry="7" fill="none" stroke="#D4A24C" strokeWidth="4" />
        </>
      )}
    </svg>
  );
}

export default function SizeFinderPreview({ shop, settings, gender: editorGender, view: viewProp, onViewChange, show = 'both', onShowBoth, highlight = null, storeType = 'clothing', measure: measureProp = null, measureChart = [], baby = null, babyChart = [], subject = '', simple = false, toolbar = null }) {
  // Phase 139: the store's own product (photo, name, price) in the small product row.
  const real = useStoreProduct(shop);
  const realPrice = real && real.price != null ? formatMoney(real.price, real.currency) : '';
  const realThumb = real ? <img className="sfp-thumb" src={`${real.image}${real.image.indexOf('?') === -1 ? '?' : '&'}width=96`} alt="" /> : null;
  // Baby & kids clothes use the same 2-screen layout as shoes / rings / bangles, with two sliders (or age).
  const measure = measureProp || (baby ? { ...baby, value: 'Length', unit: 'cm', start: baby.length.start, min: baby.length.min, max: baby.length.max } : null);
  const isMeasure = !!measure;
  const accent = HEX_RE.test(settings.accentColor || '') ? settings.accentColor : '#111827';
  const genders = ['women', 'men'].filter((g) => (settings.charts[g] || []).length > 0);
  const [pickGender, setPickGender] = useState(null);
  useEffect(() => { setPickGender(null); }, [editorGender]);
  const gender = genders.includes(pickGender) ? pickGender
    : genders.includes(editorGender) ? editorGender : (genders[0] || 'women');
  const [device, setDevice] = useState('desktop');
  const [ownView, setOwnView] = useState(5);
  const rawView = viewProp || ownView;
  const view = isMeasure ? Math.min(Math.max(rawView, 1), 2) : rawView;
  const setView = onViewChange || setOwnView;
  const t = (k, size) => advisorText(settings.texts, k, size);
  // ' is-hl' on the part of the preview that the field being edited changes.
  const hl = (...keys) => (highlight && keys.includes(highlight.key) ? ' is-hl' : '');
  const opt = { ...ADVISOR_OPTION_DEFAULTS, ...(settings.options || {}) };
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const chart = baby ? babyChart : isMeasure ? measureChart : (settings.charts[gender] || []);
  const chartKey = JSON.stringify(chart);
  const sample = SAMPLE_SHOPPER[gender];
  const hUnit = settings.unit === 'in' ? 'ft' : 'cm';
  const wUnit = settings.unit === 'in' ? 'lb' : 'kg';

  // Re-work the sample shopper's size whenever the chart (or Women/Men) changes.
  useEffect(() => {
    if (!chart.length) {
      setResult(null);
      setError('');
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const d = await apiSend(`/api/size-finder/${shop}/preview`, 'POST', isMeasure
          ? (baby
            ? { storeType: 'baby', chart, answers: { mode: 'measure', lengthCm: baby.length.start, weightKg: baby.weight.start } }
            : { storeType, chart, value: measure.start })
          : { chart, answers: { gender, heightCm: sample.heightCm, weightKg: sample.weightKg, shape: 'average', fit: 'regular' } });
        if (!cancelled) { setResult(d); setError(''); }
      } catch (e) {
        if (!cancelled) { setResult(null); setError(e.message || 'Could not work out a size'); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop, gender, chartKey, storeType]);

  const chartSizes = chart.map((r) => String(r.size));
  const heightPct = ((sample.heightCm - 140) / (210 - 140)) * 100;
  const weightPct = ((sample.weightKg - 40) / (140 - 40)) * 100;
  const style = settings.buttonStyle || 'outline';
  const label = (g) => (g === 'men' ? t('menLabel') : t('womenLabel'));

  const hasChart = isMeasure ? chart.length > 0 : genders.length > 0;
  const caption = isMeasure && (!settings.cardText || settings.cardText === CLOTHING_CAPTION) ? measure.caption : (settings.cardText || CLOTHING_CAPTION);
  const card = !hasChart ? (
    <p className="sfp-warn">{isMeasure ? 'The size chart is empty' : 'Both size charts are empty'}, so shoppers won&apos;t see the button.</p>
  ) : (
    <div className={`sfp-page${hl('productTag')}`}>
      <p className="sfp-pagelabel">Size</p>
      <div className="sfp-pills" aria-hidden="true">{(isMeasure ? chart.slice(0, 4).map((r) => String(r.size)) : ['S', 'M', 'L']).map((s, i) => <span key={s} className={i === 1 ? 'on' : ''}>{s}</span>)}</div>
      <span
        className={`sfp-trigger is-${style}${hl('buttonText', 'accentColor', 'buttonStyle', 'buttonRadius')}`}
        style={{ borderRadius: ctaRadius(settings.buttonRadius) }}
      >
        <I s={18}>{TYPE_ICON[storeType] || HANGER}</I>{settings.buttonText || 'Find my ideal size'}
      </span>
      <p className={`sfp-caption${hl('cardText')}`}>{caption}</p>
      <span className="sfp-addcart">Add to cart</span>
    </div>
  );

  const stepper = (n) => (
    <div className="sfp-stepper" aria-hidden="true">
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className="sfp-stepwrap">
          <span className={`sfp-dot${i < n ? ' is-done' : i === n ? ' is-on' : ''}`}>{i < n ? <I s={10} w={2.6}>{CHECK}</I> : i}</span>
          {i < 4 && <span className={`sfp-line${i < n ? ' is-done' : ''}`} />}
        </span>
      ))}
    </div>
  );
  const privacy = (
    <p className={`sfp-privacy${hl('privacyText')}`}>
      <I s={11} w={2}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></I>{t('privacyText')}
    </p>
  );
  const rows = result ? sizeRows(chartSizes, result.size) : [];

  const sheet = isMeasure ? (chart.length > 0 && (
    <div className="sfp-sheet">
      <div className="sfp-grab" />
      <div className="sfp-head">
        <span className="sfp-hicon" />
        <span className={`sfp-htitle${hl('advisorTitle')}`}>{t('advisorTitle')}</span>
        <span className="sfp-hicon">×</span>
      </div>
      <div className="sfp-body">
        {view === 1 && (
          <>
            <div className="sfp-stepper is-two" aria-hidden="true">
              <span className="sfp-stepwrap"><span className="sfp-dot is-on">1</span><span className="sfp-line" /></span>
              <span className="sfp-stepwrap"><span className="sfp-dot">2</span></span>
            </div>
            <p className="sfp-title">{measure.title}</p>
            <p className="sfp-lede">{measure.text}</p>
            <div className="sfp-art"><MeasureArt type={storeType} h={70} /></div>
            {measure.alt && (
              <div className="sfp-modes"><span className="on">Measure yourself</span><span>{measure.alt.label}</span></div>
            )}
            {baby && <div className="sfp-modes"><span className="on">Length &amp; weight</span><span>Age only</span></div>}
            {baby ? [['length', 'cm'], ['weight', 'kg']].map(([k, unit]) => {
              const f = baby[k];
              const pct = ((f.start - f.min) / (f.max - f.min)) * 100;
              return (
                <div key={k} className="sfp-field">
                  <div className="sfp-frow"><span className="sfp-flabel">{f.label}</span><span className="sfp-fval">{measureLabel(f.start, unit)}</span></div>
                  <div className="sfp-track"><span style={{ width: `${pct}%` }} /><b style={{ left: `${pct}%` }} /></div>
                </div>
              );
            }) : (
            <div className="sfp-field">
              <div className="sfp-frow">
                <span className="sfp-flabel">{measure.value}</span>
                <span className="sfp-fval">{measureLabel(measure.start, measure.unit)}</span>
              </div>
              <div className="sfp-track"><span style={{ width: `${((measure.start - measure.min) / (measure.max - measure.min)) * 100}%` }} /><b style={{ left: `${((measure.start - measure.min) / (measure.max - measure.min)) * 100}%` }} /></div>
              <div className="sfp-minmax"><span>{measureLabel(measure.min, measure.unit)}</span><span>{measureLabel(measure.max, measure.unit)}</span></div>
            </div>
            )}
            {baby && (
              <div className="sfp-fitcards">
                <span className="on"><b>Fits now</b><small>The size for today</small></span>
                <span><b>Room to grow</b><small>One size up</small></span>
              </div>
            )}
            {opt.liveEstimate && (
              <div className={`sfp-live${hl('liveEstimate')}`}><span>Likely size <b>{result ? result.size : '—'}</b></span></div>
            )}
            <div className="sfp-howto">
              <b>How to measure</b>
              <ol>{measure.howTo.map((h) => <li key={h}>{h}</li>)}</ol>
            </div>
            {opt.rememberSize && (
              <div className={`sfp-check${hl('rememberSize')}`}>
                <span><b>Remember my size</b><small>We save only the size, never your measurement.</small></span>
                <i className="sfp-box" aria-hidden="true" />
              </div>
            )}
          </>
        )}
        {view === 2 && (
          <>
            <p className="sfp-change">‹ Measure again</p>
            {error && <p className="sfp-err" role="alert">{error}</p>}
            {!error && !result && <p className="sfp-muted sfp-loading">{loading ? 'Working out the size…' : 'Add sizes to the chart to see a result.'}</p>}
            {!error && result && (
              <>
                <div className="sfp-result">
                  <div className={`sfp-pvis${storeType === 'shoes' ? ' is-shoe' : storeType === 'rings' ? ' is-ring' : storeType === 'bangles' ? ' is-bangle' : baby ? ' is-baby' : ''}`}>
                    {baby ? (
                      <>
                        <span className="sfp-wearing"><i />Wearing {result.size}</span>
                        <SampleBaby />
                        {(() => {
                          const row = chart.find((c) => String(c.size) === String(result.size));
                          if (!row) return null;
                          const v = Math.round((row.maxLength - baby.length.start) * 10) / 10;
                          const zone = v < 0 ? 'tight' : v <= 4 ? 'right' : 'roomy';
                          const pos = Math.max(4, Math.min(96, ((v + 3) / 11) * 100));
                          const text = v < 0 ? `${Math.abs(v)} cm longer than this size — too small` : v <= 4 ? `${v} cm room — fits now` : `${v} cm room to grow`;
                          return (
                            <div className={`sfp-toe is-${zone}`}>
                              <div className="sfp-toebar"><span className="is-tight" /><span className="is-right" /><span className="is-roomy" /><i style={{ left: `${pos}%` }} /></div>
                              <p>{text}</p>
                            </div>
                          );
                        })()}
                      </>
                    ) : storeType === 'bangles' ? (
                      <>
                        <span className="sfp-wearing"><i />Wearing {result.size}</span>
                        <SampleBangles />
                        {(() => {
                          const row = chart.find((c) => String(c.size) === String(result.size));
                          if (!row) return null;
                          const v = Math.round((row.value - measure.start) * 10) / 10;
                          const zone = v < 0 ? 'tight' : v <= 2.5 ? 'right' : 'roomy';
                          const pos = Math.max(4, Math.min(96, ((v + 2) / 8) * 100));
                          const text = v < 0 ? `${Math.abs(v)} mm smaller than your hand — hard to slip on`
                            : v <= 2.5 ? `${v === 0 ? 'Exact fit' : `${v} mm room`} — slides on, sits well` : `${v} mm extra — loose on the wrist`;
                          return (
                            <div className={`sfp-toe is-${zone}`}>
                              <div className="sfp-toebar"><span className="is-tight" /><span className="is-right" /><span className="is-roomy" /><i style={{ left: `${pos}%` }} /></div>
                              <p>{text}</p>
                            </div>
                          );
                        })()}
                      </>
                    ) : storeType === 'rings' ? (
                      <>
                        <span className="sfp-wearing"><i />Wearing {result.size}</span>
                        <SampleRing />
                        {(() => {
                          const row = chart.find((c) => String(c.size) === String(result.size));
                          if (!row) return null;
                          const v = Math.round((row.value - measure.start) * 10) / 10;
                          const zone = v < 0 ? 'tight' : v <= 1.5 ? 'right' : 'roomy';
                          const pos = Math.max(4, Math.min(96, ((v + 1.5) / 4.5) * 100));
                          const text = v < 0 ? `${Math.abs(v)} mm smaller than your finger — tight`
                            : v === 0 ? 'Exact fit — comfortable' : v <= 1.5 ? `${v} mm room — comfortable` : `${v} mm extra — may slip`;
                          return (
                            <div className={`sfp-toe is-${zone}`}>
                              <div className="sfp-toebar"><span className="is-tight" /><span className="is-right" /><span className="is-roomy" /><i style={{ left: `${pos}%` }} /></div>
                              <p>{text}</p>
                            </div>
                          );
                        })()}
                      </>
                    ) : storeType === 'shoes' ? (
                      <>
                        <span className="sfp-wearing"><i />Wearing {result.size}</span>
                        <SampleShoe />
                        {(() => {
                          const row = chart.find((c) => String(c.size) === String(result.size));
                          if (!row) return null;
                          const v = Math.round((row.value - measure.start) * 10) / 10;
                          const zone = v < 0 ? 'tight' : v <= 1 ? 'right' : 'roomy';
                          const pos = Math.max(4, Math.min(96, ((v + 1) / 3) * 100));
                          return (
                            <div className={`sfp-toe is-${zone}`}>
                              <div className="sfp-toebar"><span className="is-tight" /><span className="is-right" /><span className="is-roomy" /><i style={{ left: `${pos}%` }} /></div>
                              <p>{v < 0 ? `${Math.abs(v)} cm shorter than your foot — tight` : `${v} cm toe room — ${zone === 'right' ? 'just right' : 'roomy'}`}</p>
                            </div>
                          );
                        })()}
                      </>
                    ) : (
                    <span className="sfp-pimg"><I s={30} w={1.4}>{TYPE_ICON[storeType]}</I></span>
                    )}
                    <span className="sfp-me">{baby ? `${measureLabel(baby.length.start, 'cm')} · ${measureLabel(baby.weight.start, 'kg')}` : `${measure.value.split(' ')[0]} ${measureLabel(measure.start, measure.unit)}`}</span>
                  </div>
                  <div>
                    <div className="sfp-prod">{realThumb || <span className="sfp-thumb" />}<span><b>{real ? real.title : SAMPLE_PRODUCT[storeType]}</b><small>{realPrice || '₹1,499'}</small></span></div>
                    <div className="sfp-hero">
                      <p className={`sfp-rtitle${hl('resultTitle')}`}>{t('resultTitle')}</p>
                      <div className="sfp-big"><b>{result.size}</b><span className="sfp-pill">✓ Best match</span></div>
                      <p className="sfp-fit">{(() => {
                        const st = result.reasons && result.reasons[0] && result.reasons[0].status;
                        return baby ? (baby.fit[st] || baby.fit.right) : measure.fit[st === 'roomy' ? 'roomy' : 'right'];
                      })()}</p>
                    </div>
                    <p className="sfp-other">Compare sizes</p>
                    <div className={`sfp-sizes${hl('chart')}`}>
                      {rows.map((r) => (
                        <div key={r.size} className={`sfp-size${r.rec ? ' is-rec' : ''}`}>
                          <b aria-label={r.rec ? 'Recommended size' : undefined}>{r.size}</b><small>{r.rec ? 'Recommended' : r.note === 'Fits close' ? 'Snugger' : 'Looser'}</small>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                {result.outOfRange && <p className="sfp-note is-warn">{result.size} is the largest size in the chart — it may feel tight.</p>}
                <div className="sfp-links">{opt.sizeChart && <span className={hl('sizeChart').trim()}>View size chart</span>}<span>Edit measurement</span></div>
                <p className="sfp-fine">A guide based on your measurement and this product’s size chart.</p>
              </>
            )}
          </>
        )}
      </div>
      <div className="sfp-foot">
        {view === 1 && <span className="sfp-main">Find my size</span>}
        {view === 2 && result && (opt.addToBag
          ? <><span className={`sfp-main${hl('addToBag', 'addToBagText')}`}>{t('addToBagText', result.size)}</span><span className="sfp-ghost">Just select size {result.size}</span></>
          : <span className={`sfp-main${hl('addToBag')}`}>Select size {result.size}</span>)}
        {view === 1 && privacy}
      </div>
    </div>
  )) : genders.length > 0 && (
    <div className="sfp-sheet">
      <div className="sfp-grab" />
      <div className="sfp-head">
        <span className="sfp-hicon">{(view === 2 || view === 3) && <I s={14} w={2}><path d="M15 6l-6 6 6 6" /></I>}</span>
        <span className={`sfp-htitle${hl('advisorTitle')}`}>{t('advisorTitle')}</span>
        <span className="sfp-hicon">×</span>
      </div>
      <div className="sfp-body">
        {view === 1 && (
          <>
            {stepper(1)}
            <p className={`sfp-title${hl('step1Title')}`}>{t('step1Title')}</p>
            <p className={`sfp-lede${hl('step1Text')}`}>{t('step1Text')}</p>
            <div className="sfp-figure"><Mannequin gender={gender} heightCm={170} weightKg={64} h={110} /></div>
            <div className="sfp-rows">
              {['men', 'women'].filter((g) => genders.includes(g)).map((g) => (
                <div key={g} className={`sfp-row${g === gender ? ' is-on' : ''}${hl(g === 'men' ? 'menLabel' : 'womenLabel', 'chart')}`}>
                  <span className="sfp-ricon"><I s={13}>{g === 'men' ? <><circle cx="10" cy="14" r="5" /><path d="M14 10l6-6M15 4h5v5" /></> : <><circle cx="12" cy="9" r="5" /><path d="M12 14v7M9 18h6" /></>}</I></span>
                  <span className="sfp-rlabel">{label(g)}</span>
                  <span className="sfp-rchev">›</span>
                </div>
              ))}
            </div>
          </>
        )}

        {view === 2 && (
          <>
            {stepper(2)}
            <p className={`sfp-title${hl('step2Title')}`}>{t('step2Title')}</p>
            <p className={`sfp-lede${hl('step2Text')}`}>{t('step2Text')}</p>
            <div className="sfp-figure is-small"><Mannequin gender={gender} heightCm={sample.heightCm} weightKg={sample.weightKg} h={70} /></div>
            {[['Height', heightLabel(sample.heightCm, hUnit), heightPct, hUnit === 'ft' ? ['4′ 7″', '6′ 11″'] : ['140 cm', '210 cm'], [['cm', 'cm'], ['ft', 'ft']], hUnit],
              ['Weight', weightLabel(sample.weightKg, wUnit), weightPct, wUnit === 'lb' ? ['88 lb', '309 lb'] : ['40 kg', '140 kg'], [['kg', 'kg'], ['lb', 'lb']], wUnit]].map(([name, val, pct, mm, units, cur]) => (
              <div key={name} className="sfp-field">
                <div className="sfp-frow">
                  <span className="sfp-flabel">{name}<span className={`sfp-units${hl('unit')}`}>{units.map(([u, l]) => <span key={u} className={u === cur ? 'on' : ''}>{l}</span>)}</span></span>
                  <span className="sfp-fval">{val}</span>
                </div>
                <div className="sfp-track"><span style={{ width: `${pct}%` }} /><b style={{ left: `${pct}%` }} /></div>
                <div className="sfp-minmax"><span>{mm[0]}</span><span>{mm[1]}</span></div>
              </div>
            ))}
            {opt.liveEstimate && (
              <div className={`sfp-live${hl('liveEstimate')}`}><span>Likely size <b>{result ? result.size : '—'}</b></span></div>
            )}
          </>
        )}

        {view === 3 && (
          <>
            {stepper(3)}
            <p className={`sfp-title${hl('step3Title')}`}>{t('step3Title')}</p>
            <p className={`sfp-lede${hl('step3Text')}`}>{t('step3Text')}</p>
            <div className="sfp-builds">
              {BUILDS.map(([v, l, hint, sx]) => (
                <div key={v} className={`sfp-build${v === 'average' ? ' on' : ''}`}>
                  <span className="sfp-bfig"><Mannequin gender={gender} heightCm={170} weightKg={22 * 2.89 * sx} h={34} /></span>
                  <span className="sfp-bcopy"><b>{l}</b><small>{hint}</small></span>
                  {v === 'average' && <span className="sfp-bcheck"><I s={9} w={2.6}>{CHECK}</I></span>}
                </div>
              ))}
            </div>
            {opt.rememberSize && (
              <div className={`sfp-check${hl('rememberSize')}`}>
                <span><b>Remember my size</b><small>We save only the size, never your height or weight.</small></span>
                <i className="sfp-box" aria-hidden="true" />
              </div>
            )}
          </>
        )}

        {view === 4 && (
          <div className="sfp-creating">
            <div className="sfp-shirt"><I s={22} w={1.6}><path d="M8 3 3 6l2 4 2-1v12h10V9l2 1 2-4-5-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3z" /></I></div>
            <p className={`sfp-title${hl('creatingTitle')}`}>{t('creatingTitle')}</p>
            <div className="sfp-stage2"><span className="sfp-pedestal" /><Mannequin gender={gender} heightCm={sample.heightCm} weightKg={sample.weightKg} h={140} /></div>
            <div className="sfp-bar"><span /></div>
            <p className="sfp-status">Generating…</p>
          </div>
        )}

        {view === 5 && (
          <>
            <p className="sfp-change">‹ Change my avatar</p>
            {error && <p className="sfp-err" role="alert">{error}</p>}
            {!error && !result && <p className="sfp-muted sfp-loading">{loading ? 'Working out the size…' : 'Add sizes to this chart to see a result.'}</p>}
            {!error && result && (
              <>
                <div className="sfp-result">
                  <div className="sfp-avatar"><span className="sfp-floor" /><Mannequin gender={gender} heightCm={sample.heightCm} weightKg={sample.weightKg} h={150} dressed /><span className="sfp-wearing"><i />Wearing {result.size}</span><span className="sfp-me">{heightLabel(sample.heightCm, 'cm')} · {weightLabel(sample.weightKg, 'kg')}</span></div>
                  <div>
                    <div className="sfp-prod">{realThumb || <span className="sfp-thumb" style={{ background: SAMPLE_OUTFIT[gender === 'men' ? 'men' : 'women'].thumb }} />}<span><b>{real ? real.title : SAMPLE_OUTFIT[gender === 'men' ? 'men' : 'women'].name}</b><small>{realPrice || SAMPLE_OUTFIT[gender === 'men' ? 'men' : 'women'].price}</small></span></div>
                    <div className="sfp-hero">
                      <p className={`sfp-rtitle${hl('resultTitle')}`}>{t('resultTitle')}</p>
                      <div className="sfp-big"><b>{result.size}</b><span className="sfp-pill">✓ Best match</span></div>
                    </div>
                    <p className="sfp-other">Compare sizes</p>
                    <div className={`sfp-sizes${hl('chart')}`}>
                      {rows.map((r) => (
                        <div key={r.size} className={`sfp-size${r.rec ? ' is-rec' : ''}`}>
                          <b aria-label={r.rec ? 'Recommended size' : undefined}>{r.size}</b><small>{r.note}</small>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                {result.outOfRange && <p className="sfp-note is-warn">{result.size} is the largest size in the chart — it may feel tight.</p>}
                <div className="sfp-links">{opt.sizeChart && <span className={hl('sizeChart').trim()}>View size chart</span>}<span>Edit details</span></div>
                <p className="sfp-fine">A guide based on your details and this product’s size chart.</p>
              </>
            )}
          </>
        )}
      </div>
      <div className="sfp-foot">
        {(view === 2 || view === 3) && <span className="sfp-main">Continue</span>}
        {view === 5 && result && (opt.addToBag
          ? <><span className={`sfp-main${hl('addToBag', 'addToBagText')}`}>{t('addToBagText', result.size)}</span><span className="sfp-ghost">Just select size {result.size}</span></>
          : <span className={`sfp-main${hl('addToBag')}`}>Select size {result.size}</span>)}
        {view <= 3 && privacy}
      </div>
    </div>
  );

  return (
    <section className={`sfp${simple ? ' is-side' : ''}`} style={{ '--sfp-accent': accent, '--sfp-tint': `${accent}14` }} aria-label="Live preview">
      <InlineStyle css={CSS} />
      {/* On the page's dark side: only the switches, then the drawing. */}
      {simple ? (
        <div className="sfp-ctl"><Places label="Preview size" value={device} list={[['desktop', 'Desktop'], ['mobile', 'Phone']]} onChange={setDevice} /></div>
      ) : (
      <div className="sfp-top">
        <div>
          <p className="sfp-label">Live preview</p>
          <p className="sfp-muted">
            {highlight && highlight.label ? <span className="sfp-editing" data-testid="preview-editing"><i aria-hidden="true" />Editing: {highlight.label}</span> : null}
            {highlight && highlight.label ? ' · ' : null}
            {subject ? <span data-testid="preview-subject">Showing the size preview for {subject}</span>
              : show === 'card' ? 'Showing the button you are editing' : show === 'advisor' ? 'Showing the size preview you are editing' : 'View only · updates as you edit, before you save'}
            {show !== 'both' && onShowBoth && (
              <> · <button type="button" className="sfp-both" onClick={onShowBoth}>Show both</button></>
            )}
          </p>
        </div>
        <div className="sfp-dev" role="group" aria-label="Preview size">
          {[['desktop', 'Desktop'], ['mobile', 'Mobile']].map(([v, l]) => (
            <button key={v} type="button" aria-pressed={device === v} onClick={() => setDevice(v)}>{l}</button>
          ))}
        </div>
      </div>
      )}
      <div className={`sfp-stage${device === 'mobile' ? ' is-mobile' : ''}`}>
        {show !== 'advisor' && (
        <div className="sfp-block">
          {!simple && <p className="sfp-blocktitle"><span>1</span>Button on the product page</p>}
          {/* Display only: inert = no clicks, no keyboard focus inside the previews. */}
          <div className={`sfp-device is-${device}`} aria-hidden="true">
            <DeviceBar device={device} path={storeType === 'clothing' || !PRODUCT_PATH[storeType] ? SAMPLE_OUTFIT[gender === 'men' ? 'men' : 'women'].path : PRODUCT_PATH[storeType]} />
            <div className="sfp-devbody is-page">
              <div className="sfp-cardbox sfp-static" data-testid="preview-card" {...{ inert: '' }}>{card}</div>
            </div>
          </div>
        </div>
        )}

        {show !== 'card' && (
        <div className="sfp-block">
          {!simple && (
          <div className="sfp-blockhead">
            <p className="sfp-blocktitle"><span>2</span>Size preview</p>
            <div className="sfp-views" role="group" aria-label="Preview screen">
              {(isMeasure ? MEASURE_VIEWS : VIEWS).map(([v, l]) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{l}</button>
              ))}
            </div>
          </div>
          )}
          {/* The row keeps its space on every screen (hidden on the result) so the preview never jumps. */}
          {simple && !isMeasure && (view >= 1 && view <= 3 ? (
            <div className="sfp-views sfp-qsteps" role="group" aria-label="Question">
              {VIEWS.slice(0, 3).map(([v], i) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>Question {i + 1}</button>
              ))}
            </div>
          ) : (
            <div className="sfp-views sfp-qsteps" aria-hidden="true" style={{ visibility: 'hidden' }}>
              <button type="button" tabIndex={-1}>Question 1</button>
            </div>
          ))}
          <div className={`sfp-device is-${device}`}>
            <DeviceBar device={device} path={storeType === 'clothing' || !PRODUCT_PATH[storeType] ? SAMPLE_OUTFIT[gender === 'men' ? 'men' : 'women'].path : PRODUCT_PATH[storeType]} />
            <div className="sfp-devbody is-dim">
              <div className="sfp-ghostpage" aria-hidden="true"><i /><span><b /><b /><b /><em /></span></div>
              <div className="sfp-frame sfp-static" data-testid="preview-frame" {...{ inert: '' }}>
                {sheet || <p className="sfp-warn">Add a size chart to see the size preview.</p>}
              </div>
            </div>
          </div>
        </div>
        )}
      </div>
      {simple && toolbar ? <div className="sfp-ctl is-end">{toolbar}</div> : toolbar}
      {!simple && !isMeasure && genders.length > 0 && (
        <div className="sfp-shopper">
          <span className="sfp-shopperlabel">Sample shopper</span>
          {genders.length > 1 ? (
            <span className="sfp-seg" role="group" aria-label="Sample shopper">
              {['women', 'men'].filter((g) => genders.includes(g)).map((g) => (
                <button key={g} type="button" aria-pressed={gender === g} onClick={() => setPickGender(g)}>
                  {g === 'men' ? t('menLabel') : t('womenLabel')}
                </button>
              ))}
            </span>
          ) : <span className="sfp-chip">{gender === 'men' ? t('menLabel') : t('womenLabel')}</span>}
          <span className="sfp-shopperstats">
            <span>{heightLabel(sample.heightCm, hUnit)}</span><span>{weightLabel(sample.weightKg, wUnit)}</span><span>Balanced</span>
          </span>
        </div>
      )}
      {!simple && isMeasure && (
        <p className="sfp-sample">
          {baby
            ? <>Sample baby: {measureLabel(baby.length.start, 'cm')} long, {measureLabel(baby.weight.start, 'kg')}.</>
            : <>Sample shopper: {measure.value.toLowerCase()} {measureLabel(measure.start, measure.unit)}.</>}
        </p>
      )}
    </section>
  );
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400..700&display=swap');
.sfp{font-family:Inter,-apple-system,BlinkMacSystemFont,'San Francisco','Segoe UI',Roboto,'Helvetica Neue',sans-serif;-webkit-font-smoothing:antialiased;background:#fff;border-radius:12px;padding:16px;color:#111;box-shadow:0 1px 0 0 rgba(26,26,26,.07),inset 0 -1px 0 0 rgba(0,0,0,.08),inset 1px 0 0 0 rgba(0,0,0,.04),inset -1px 0 0 0 rgba(0,0,0,.04)}
.sfp *{box-sizing:border-box}
.sfp.is-side{padding:0;background:none;box-shadow:none;border-radius:0}.sfp.is-side .sfp-block{padding:0;background:none;border-radius:0}.sfp.is-side .sfp-device{box-shadow:0 24px 60px rgba(0,0,0,.4)}
.sfp-ctl{display:flex;justify-content:center;margin:0 0 16px}.sfp-ctl.is-end{margin:18px 0 0}
.sfp.is-side .sfp-qsteps{background:rgba(255,255,255,.12);border-radius:99px}.sfp.is-side .sfp-qsteps button{border-radius:99px;color:#fff}.sfp.is-side .sfp-qsteps button[aria-pressed="true"]{background:#fff;color:#0B0B12;box-shadow:none}
.sfp p{margin:0}
.sfp button{font-family:inherit}
.sfp-top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px}
.sfp-label{font-weight:650;font-size:14px;line-height:20px;color:#303030}
.sfp-muted{font-size:13px;line-height:20px;color:#616161;font-weight:450}
.sfp-dev,.sfp-views{display:inline-flex;background:#F1F1F1;border-radius:8px;padding:3px;flex-shrink:0}
.sfp-views{flex-wrap:wrap}
.sfp-modes{display:flex;background:#F1F1F1;border-radius:10px;padding:3px;margin:0 0 12px}
.sfp-modes button{flex:1;border:0;background:transparent;border-radius:8px;height:32px;font-size:13px;font-weight:600;color:#616161;cursor:pointer}
.sfp-modes button[aria-pressed="true"]{background:#fff;color:#303030;box-shadow:0 1px 0 rgba(26,26,26,.07),0 0 0 1px #E3E3E3}
.sfp-modes button:focus-visible,.sfp-views button:focus-visible,.sfp-dev button:focus-visible{outline:2px solid #005BD3;outline-offset:1px}
.sfp-qsteps{display:flex;width:max-content;margin:0 auto 10px}
.sfp-dev button,.sfp-views button{border:0;background:transparent;border-radius:6px;height:26px;padding:0 10px;font-size:12px;font-weight:550;color:#616161;cursor:pointer}
.sfp-dev button[aria-pressed="true"],.sfp-views button[aria-pressed="true"]{background:#fff;color:#303030;box-shadow:0 1px 0 rgba(26,26,26,.07),0 0 0 1px #E3E3E3}
.sfp-both{background:none;border:0;padding:0;font-size:12px;font-weight:600;color:#303030;text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.sfp-sample{font-size:12px;color:#616161;margin:8px 2px 0;font-weight:450}
.sfp-device{border-radius:12px;overflow:hidden;background:#fff;box-shadow:0 0 0 1px #E3E3E3,0 12px 28px rgba(0,0,0,.08);margin:0 auto}
.sfp-device.is-mobile{max-width:300px;border-radius:30px;padding:8px;background:#1F1F1F;box-shadow:0 18px 40px rgba(0,0,0,.22)}
.sfp-device.is-mobile .sfp-devbody{border-radius:0 0 22px 22px}
.sfp-device.is-mobile .sfp-frame{max-width:none;width:100%;margin:0;border-radius:18px 18px 0 0}
.sfp-device.is-mobile .sfp-devbody{overflow:hidden}
.sfp-result>*{min-width:0}
.sfp-sizes,.sfp-hero,.sfp-prod{min-width:0}
.sfp-size{min-width:0;overflow:hidden}
.sfp-size small{overflow:hidden;text-overflow:ellipsis;max-width:100%}
.sfp-device.is-mobile .sfp-result{grid-template-columns:38% minmax(0,1fr)}
.sfp-browserbar{display:flex;align-items:center;gap:10px;padding:8px 10px;background:#F3F3F2;border-bottom:1px solid #E6E6E4}
.sfp-dots{display:inline-flex;gap:5px}
.sfp-dots i{width:8px;height:8px;border-radius:50%;background:#FF5F57}
.sfp-dots i:nth-child(2){background:#FEBC2E}.sfp-dots i:nth-child(3){background:#28C840}
.sfp-url{flex:1;display:flex;align-items:center;justify-content:center;gap:5px;height:22px;border-radius:6px;background:#fff;box-shadow:0 0 0 1px #E3E3E3;font-size:10.5px;color:#616161;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sfp-phonebar{position:relative;display:flex;justify-content:space-between;align-items:center;padding:6px 18px 4px;background:#fff;border-radius:22px 22px 0 0;font-size:10px;font-weight:650;color:#111}
.sfp-notch{position:absolute;left:50%;top:5px;width:70px;height:16px;margin-left:-35px;border-radius:10px;background:#1F1F1F}
.sfp-phoneicons{display:inline-flex;gap:2px;align-items:flex-end}
.sfp-phoneicons b{width:3px;background:#111;border-radius:1px}.sfp-phoneicons b:nth-child(1){height:4px}.sfp-phoneicons b:nth-child(2){height:6px}.sfp-phoneicons b:nth-child(3){height:8px}
.sfp-devbody{position:relative;background:#fff}
.sfp-devbody.is-page{padding:12px;background:linear-gradient(180deg,#FAFAF9,#fff)}
.sfp-devbody.is-dim{padding:18px 14px;background:#F2F1EF;min-height:500px;display:flex;flex-direction:column;justify-content:center}
.sfp-device.is-mobile .sfp-devbody.is-dim{padding:60px 0 0;min-height:540px;justify-content:flex-end}
.sfp-ghostpage{position:absolute;inset:0;display:flex;gap:12px;padding:16px;opacity:.55;filter:blur(1.5px)}
.sfp-ghostpage i{flex:1;border-radius:10px;background:#E4E2DE}
.sfp-ghostpage span{flex:1;display:flex;flex-direction:column;gap:8px}
.sfp-ghostpage b{height:10px;border-radius:5px;background:#E4E2DE}.sfp-ghostpage b:nth-child(2){width:60%}.sfp-ghostpage b:nth-child(3){width:40%}
.sfp-ghostpage em{margin-top:auto;height:26px;border-radius:8px;background:#DAD8D3}
.sfp-devbody.is-dim:after{content:"";position:absolute;inset:0;background:rgba(17,17,17,.28)}
.sfp-devbody.is-dim .sfp-frame{position:relative;z-index:1}
.sfp-device.is-mobile .sfp-ghostpage{flex-direction:column}
.sfp-shopper{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:12px 2px 0;padding:10px 12px;border-radius:10px;background:#F7F7F7}
.sfp-shopperlabel{font-size:12px;font-weight:650;color:#303030}
.sfp-seg{display:inline-flex;background:#E9E9E9;border-radius:8px;padding:2px}
.sfp-seg button{border:0;background:transparent;border-radius:6px;height:24px;padding:0 10px;font-size:12px;font-weight:550;color:#616161;cursor:pointer;font-family:inherit}
.sfp-seg button[aria-pressed="true"]{background:#fff;color:#303030;box-shadow:0 1px 0 rgba(26,26,26,.07),0 0 0 1px #E3E3E3}
.sfp-chip{font-size:12px;font-weight:550;color:#303030;background:#fff;border-radius:6px;padding:3px 8px;box-shadow:0 0 0 1px #E3E3E3}
.sfp-shopperstats{display:inline-flex;gap:6px;margin-left:auto}
.sfp-shopperstats span{font-size:11.5px;color:#4A4A4A;background:#fff;border-radius:999px;padding:2px 8px;box-shadow:0 0 0 1px #E8E8E8}
.sfp-stage{display:flex;flex-direction:column;gap:14px}
.sfp-block{background:#F7F7F7;border-radius:10px;padding:14px}
.sfp-blockhead{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 10px}
.sfp-blocktitle{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:650;color:#303030;margin:0 0 10px}
.sfp-blockhead .sfp-blocktitle{margin:0}
.sfp-blocktitle span{display:none}
.sfp-cardbox{background:#fff;border-radius:10px;padding:14px;max-width:440px;margin:0 auto;box-shadow:0 0 0 1px #EFEFEF}
.sfp-frame{max-width:380px;margin:0 auto;border-radius:20px;overflow:hidden;box-shadow:0 18px 40px rgba(0,0,0,.14);border:1px solid #E7E7E5;background:#fff}
.sfp-stage.is-mobile .sfp-cardbox{max-width:340px}
.sfp-stage.is-mobile .sfp-frame{max-width:330px;border-radius:20px 20px 0 0}
.sfp-stage.is-mobile .sfp-grab{display:block;width:34px;height:4px;border-radius:4px;background:#D1D5DB;margin:7px auto 0}
.sfp-static{pointer-events:none;user-select:none}
.sfp .is-hl{outline:1px dashed #A5B4FC;outline-offset:2px;border-radius:6px;animation:sfp-hl 1.2s ease-in-out infinite}
@keyframes sfp-hl{0%,100%{outline-color:#4F46E5}50%{outline-color:#C7D2FE}}
@media (prefers-reduced-motion:reduce){.sfp .is-hl{animation:none}}
.sfp-editing{display:inline-flex;align-items:center;gap:5px;color:#4338CA;font-weight:600}
.sfp-editing i{width:7px;height:7px;border-radius:50%;background:#4F46E5;box-shadow:0 0 0 3px rgba(79,70,229,.2)}
.sfp-warn{font-size:12px;color:#B45309;background:#FFFBEB;border-radius:8px;padding:8px 10px}

/* product page */
.sfp-page{display:flex;flex-direction:column;gap:8px}
.sfp-pagelabel{font-size:12px;color:#4B5563}
.sfp-pills{display:flex;gap:6px}
.sfp-pills span{min-width:40px;text-align:center;padding:7px 10px;border:1px solid #D1D5DB;border-radius:6px;font-size:12px}
.sfp-pills span.on{border-color:#111;box-shadow:inset 0 0 0 1px #111}
.sfp-trigger{display:flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:10px 14px;border:1.5px solid var(--sfp-accent);background:#fff;color:var(--sfp-accent);font-size:13.5px;font-weight:600}
.sfp-trigger.is-filled{background:var(--sfp-accent);color:#fff}
.sfp-trigger.is-soft{background:var(--sfp-tint);border-color:transparent}
.sfp-caption{font-size:11.5px;color:#6B7280;text-align:center;margin:-2px 0 0 !important}
.sfp-addcart{display:block;text-align:center;padding:10px;border-radius:6px;background:#111;color:#fff;font-size:13px;font-weight:600;opacity:.85}

/* sheet */
.sfp-sheet{display:flex;flex-direction:column;background:#fff;font-size:12.5px}
.sfp-grab{display:none}
.sfp-head{display:grid;grid-template-columns:26px 1fr 26px;align-items:center;padding:11px 12px 4px}
.sfp-hicon{display:flex;align-items:center;justify-content:center;font-size:17px;line-height:1;color:#111}
.sfp-htitle{text-align:center;font-size:12.5px;font-weight:600}
.sfp-body{padding:2px 18px 6px}
.sfp-stepper{display:flex;justify-content:center;margin:2px 0 10px}
.sfp-stepwrap{display:inline-flex;align-items:center}
.sfp-dot{width:20px;height:20px;border-radius:50%;border:1.5px solid #D1D5DB;color:#9CA3AF;font-size:9.5px;font-weight:700;display:flex;align-items:center;justify-content:center;background:#fff}
.sfp-dot.is-on,.sfp-dot.is-done{border-color:#111;background:#111;color:#fff}
.sfp-line{width:26px;height:1.5px;background:#E5E7EB}
.sfp-line.is-done{background:#111}
.sfp-title{text-align:center;font-size:16px;font-weight:650;letter-spacing:-.01em;line-height:1.25}
.sfp-lede{text-align:center;font-size:11.5px;color:#6B7280;margin:3px 0 0 !important}
.sfp-figure{display:flex;justify-content:center;align-items:flex-end;margin:10px auto 6px}
.sfp-figure.is-small{margin:6px auto 2px}
.sfp-rows{border-top:1px solid #F0F0F0;margin-top:6px}
.sfp-row{display:flex;align-items:center;gap:10px;padding:11px 2px;border-bottom:1px solid #F0F0F0;font-size:13px;font-weight:500}
.sfp-row.is-on{font-weight:650}
.sfp-ricon{width:28px;height:28px;border-radius:50%;background:#F3F4F6;display:flex;align-items:center;justify-content:center}
.sfp-rlabel{flex:1}
.sfp-rchev{color:#9CA3AF;font-size:16px}
.sfp-field{margin:10px 0 4px}
.sfp-frow{display:flex;justify-content:space-between;align-items:center}
.sfp-flabel{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600}
.sfp-units{display:inline-flex;gap:1px}
.sfp-units span{padding:1px 5px;border-radius:5px;font-size:10px;color:#9CA3AF}
.sfp-units span.on{background:#F3F4F6;color:#111;font-weight:600}
.sfp-fval{font-size:12.5px;font-weight:650;padding:3px 8px;border:1px solid #E5E7EB;border-radius:7px;min-width:62px;text-align:center}
.sfp-track{position:relative;height:3px;border-radius:3px;background:#E5E7EB;margin:12px 0 6px}
.sfp-track > span{position:absolute;left:0;top:0;bottom:0;border-radius:3px;background:#111}
.sfp-track > b{position:absolute;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#111;border:3px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.35)}
.sfp-minmax{display:flex;justify-content:space-between;font-size:9.5px;color:#9CA3AF}
.sfp-live{display:flex;justify-content:center;margin:8px 0 2px}
.sfp-live span{font-size:11px;color:#374151;background:#F3F4F6;border-radius:999px;padding:4px 10px}
.sfp-live b{font-size:12px;color:#111}
.sfp-builds{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:10px}
.sfp-build{position:relative;display:flex;align-items:center;gap:7px;padding:9px;border:1.5px solid #E5E7EB;border-radius:11px}
.sfp-build.on{border-color:#111;box-shadow:0 0 0 1px #111}
.sfp-bfig{width:18px;display:flex;justify-content:center}
.sfp-bcopy{display:flex;flex-direction:column;min-width:0}
.sfp-bcopy b{font-size:12px}
.sfp-bcopy small{font-size:9.5px;color:#6B7280;line-height:1.25}
.sfp-bcheck{position:absolute;top:6px;right:6px;width:15px;height:15px;border-radius:50%;background:#111;color:#fff;display:flex;align-items:center;justify-content:center}
.sfp-check{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#F9FAFB;border-radius:10px;padding:8px 10px;margin-top:10px}
.sfp-check b{display:block;font-size:11.5px}
.sfp-check small{font-size:9.5px;color:#6B7280}
.sfp-box{width:14px;height:14px;border:1.5px solid #9CA3AF;border-radius:4px;flex-shrink:0}
.sfp-creating{text-align:center;padding:6px 0 4px}
.sfp-shirt{display:flex;justify-content:center;margin-bottom:4px}
.sfp-stage2{position:relative;display:flex;justify-content:center;align-items:flex-end;height:150px;margin:8px 0 4px}
.sfp-stage2 svg{position:relative;z-index:1}
.sfp-pedestal{position:absolute;bottom:-4px;left:50%;width:130px;height:24px;margin-left:-65px;border-radius:50%;border:1.5px solid #D1D5DB;background:radial-gradient(ellipse at center,#F3F4F6 0,#fff 70%)}
.sfp-bar{height:3px;border-radius:3px;background:#E5E7EB;overflow:hidden;margin:12px 0 6px}
.sfp-bar span{display:block;height:100%;width:60%;background:#111}
.sfp-status{font-size:11px;color:#6B7280}
.sfp-change{font-size:11.5px;font-weight:600;margin:2px 0 6px !important}
.sfp-result{display:grid;grid-template-columns:40% 1fr;gap:10px}
.sfp-avatar{position:relative;border-radius:14px;background:radial-gradient(120% 70% at 50% 18%,#FFFFFF 0,#F4F3F0 55%,#E9E7E2 100%);display:flex;align-items:flex-end;justify-content:center;min-height:180px;padding:8px 0 20px;overflow:hidden;box-shadow:inset 0 0 0 1px rgba(0,0,0,.04)}
.sfp-floor{position:absolute;left:50%;bottom:15px;width:62%;height:10px;transform:translateX(-50%);border-radius:50%;background:radial-gradient(ellipse at center,rgba(0,0,0,.16) 0,rgba(0,0,0,0) 70%)}
.sfp-wearing{position:absolute;top:7px;left:7px;display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:999px;background:rgba(17,17,17,.86);color:#fff;font-size:8.5px;font-weight:650}
.sfp-wearing i{width:5px;height:5px;border-radius:50%;background:#4ADE80}
.sfp-avatar svg{filter:drop-shadow(0 4px 8px rgba(0,0,0,.08))}
.sfp-me{position:absolute;bottom:6px;left:50%;transform:translateX(-50%);padding:2px 7px;border-radius:999px;background:rgba(255,255,255,.92);box-shadow:0 1px 3px rgba(0,0,0,.08);font-size:9px;font-weight:600;color:#374151;white-space:nowrap}
.sfp-prod{display:flex;gap:7px;align-items:center;padding-bottom:8px;border-bottom:1px solid #F0F0F0}
.sfp-thumb{width:32px;height:32px;border-radius:7px;background:linear-gradient(135deg,#E9E4DA,#D8D0C2);flex-shrink:0;object-fit:cover;display:block}
.sfp-prod b{display:block;font-size:11.5px}
.sfp-prod small{font-size:10.5px;color:#6B7280}
.sfp-hero{margin-top:8px;padding:8px 10px;border-radius:11px;background:#FAFAF9;border:1px solid #EFEEEC}
.sfp-rtitle{font-size:9px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#6B7280;margin:0 !important}
.sfp-big{display:flex;align-items:center;gap:7px;margin-top:2px}
.sfp-big b{font-size:24px;line-height:1.1;font-weight:750}
.sfp-pill{padding:2px 6px;border-radius:999px;font-size:9px;font-weight:650;background:#DCFCE7;color:#166534}
.sfp-other{font-size:9.5px;font-weight:600;color:#6B7280;margin:8px 0 4px !important}
.sfp-sizes{display:flex;gap:4px}
.sfp-size{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:1px;padding:5px 2px;border:1.5px solid #E5E7EB;border-radius:9px}
.sfp-size b{font-size:12px}
.sfp-size small{font-size:8.5px;color:#6B7280;white-space:nowrap}
.sfp-size.is-rec{border-color:#111;background:#111;color:#fff}
.sfp-size.is-rec small{color:rgba(255,255,255,.8);font-weight:650}
.sfp-note{font-size:10.5px;color:#374151;margin:8px 0 0 !important;padding:7px 9px;border-radius:9px;background:#F3F4F6}
.sfp-note.is-warn{background:#FFFBEB;color:#78350F}
.sfp-links{display:flex;justify-content:center;gap:6px;margin:10px 0 2px}
.sfp-links span{font-size:10px;font-weight:600;padding:4px 9px;border:1px solid #E5E7EB;border-radius:999px}
.sfp-fine{text-align:center;font-size:9px;color:#9CA3AF;margin:6px 0 0 !important}
.sfp-stepper.is-two{max-width:120px;margin-left:auto;margin-right:auto}
.sfp-art{display:flex;justify-content:center;margin:6px 0 8px;padding:8px;border-radius:12px;background:linear-gradient(180deg,#FAFAF9,#F3F2EF)}
.sfp-modes{display:flex;background:#F1F1F1;border-radius:9px;padding:3px;margin:0 0 8px}
.sfp-modes span{flex:1;text-align:center;font-size:10px;font-weight:600;color:#6B7280;padding:5px 4px;border-radius:7px}
.sfp-modes span.on{background:#fff;color:#111;box-shadow:0 1px 2px rgba(0,0,0,.1)}
.sfp-fitcards{display:flex;gap:6px;margin:8px 0 0}
.sfp-fitcards span{flex:1;display:flex;flex-direction:column;gap:1px;padding:7px 8px;border:1.5px solid #E5E7EB;border-radius:9px;background:#fff}
.sfp-fitcards span.on{border-color:var(--sfp-accent);box-shadow:0 0 0 1px var(--sfp-accent)}
.sfp-fitcards b{font-size:10.5px}
.sfp-fitcards small{font-size:9px;color:#6B7280}
.sfp-howto{margin-top:8px;padding:8px 10px;border-radius:10px;background:#F7F7F5;font-size:10px;color:#374151}
.sfp-howto b{font-size:10.5px}
.sfp-howto ol{margin:4px 0 0;padding-left:15px;display:flex;flex-direction:column;gap:2px;line-height:1.35}
.sfp-pvis{position:relative;border-radius:14px;background:radial-gradient(120% 70% at 50% 18%,#FFFFFF 0,#F4F3F0 55%,#E9E7E2 100%);min-height:170px;display:flex;align-items:center;justify-content:center;box-shadow:inset 0 0 0 1px rgba(0,0,0,.04)}
.sfp-pvis.is-shoe{flex-direction:column;gap:6px;padding:28px 8px 30px}
.sfp-pvis.is-baby{flex-direction:column;gap:6px;padding:26px 8px 30px;justify-content:flex-end}
.sfp-baby{width:100%;max-width:80px;height:auto}
.sfp-pvis.is-bangle{flex-direction:column;gap:6px;padding:26px 8px 30px}
.sfp-bangle{width:100%;max-width:124px;height:auto;filter:drop-shadow(0 3px 6px rgba(0,0,0,.08))}
.sfp-pvis.is-ring{flex-direction:column;gap:6px;padding:26px 8px 30px}
.sfp-ring{width:100%;max-width:124px;height:auto;filter:drop-shadow(0 3px 6px rgba(0,0,0,.08))}
.sfp-shoe{width:100%;max-width:170px;height:auto;filter:drop-shadow(0 3px 6px rgba(0,0,0,.08))}
.sfp-toe{width:100%;max-width:150px}
.sfp-toebar{position:relative;display:flex;gap:2px;height:4px}
.sfp-toebar span{flex:1;border-radius:3px;opacity:.35}
.sfp-toebar .is-tight{background:#F87171}.sfp-toebar .is-right{background:#22C55E}.sfp-toebar .is-roomy{background:#F59E0B}
.sfp-toe.is-tight .is-tight,.sfp-toe.is-right .is-right,.sfp-toe.is-roomy .is-roomy{opacity:1}
.sfp-toebar i{position:absolute;top:50%;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;border-radius:50%;background:#fff;border:2px solid #111}
.sfp-toe p{margin:5px 0 0 !important;text-align:center;font-size:8.5px;font-weight:600;color:#374151}
.sfp-pimg{width:76px;height:76px;border-radius:18px;background:linear-gradient(135deg,#E9E4DA,#D8D0C2);display:flex;align-items:center;justify-content:center;color:#6B5B45}
.sfp-fit{font-size:9.5px;color:#4B5563;margin:2px 0 0 !important}
.sfp-loading{padding:18px 0;text-align:center}
.sfp-err{font-size:12px;color:#B42318;font-weight:500;background:#FEF2F2;border-radius:6px;padding:8px 10px;text-align:left}
.sfp-foot{padding:8px 18px 12px}
.sfp-main{display:flex;align-items:center;justify-content:center;border-radius:11px;padding:11px 8px;font-size:12.5px;font-weight:650;background:#111;color:#fff}
.sfp-ghost{display:block;text-align:center;margin-top:7px;font-size:11px;font-weight:600;text-decoration:underline;text-underline-offset:3px;color:#374151}
.sfp-privacy{display:flex;align-items:center;justify-content:center;gap:5px;font-size:9.5px;color:#9CA3AF;margin:8px 0 0 !important}
`;
