'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { showError } from '../../../lib/notify';
import { useRouter } from 'next/navigation';
import { apiGet, apiSend } from '../../../lib/api';
import QuietHoursWarning, { useQuietHoursSettings, formatLocalDateTimeInput } from '../components/QuietHoursWarning';
import { ShimmerRow, ShimmerCard } from '../components/Shimmer';
import { ImageUploadPair } from '../components/ImageUploadPair';
import { ProductPicker } from '../components/ProductPicker';
import LineIcon from '../components/LineIcon';
import FestivalEmailPicker from '../components/FestivalEmailPicker';
import FestivalMessagePicker, { textFor } from '../components/FestivalMessagePicker';
import MultiDateScheduler from '../components/MultiDateScheduler';
import DateRangeFilter, { DATE_FILTERS, getDateRange } from '../components/DateRangeFilter';
import { ChannelCard, ChannelDrawer } from './ChannelCards';
import { useWhatsAppAvailable } from '../components/AdminNav';
import MoneyCard from './MoneyCard';
import { getUpcomingFestivals } from './festivals';
import AdVisitorsCard from './AdVisitorsCard';

const DS = {
  page: {
    maxWidth: 1100,
    margin: '0 auto',
    padding: '24px 20px',
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  // Phase 61: the same card as the other simple pages (no grey border, Polaris shadow).
  card: {
    background: '#ffffff',
    borderRadius: 12,
    padding: 16,
    boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)',
    marginBottom: 16,
  },
  cardFlat: {
    background: '#ffffff',
    boxShadow: '0 1px 0 0 rgba(26,26,26,.07), inset 0 -1px 0 0 rgba(0,0,0,.08), inset 1px 0 0 0 rgba(0,0,0,.04), inset -1px 0 0 0 rgba(0,0,0,.04), inset 0 1px 0 0 rgba(255,255,255,.9)',
    borderRadius: 12,
    padding: '20px 24px',
    marginBottom: 16,
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: 650,
    color: '#303030',
    margin: 0,
    letterSpacing: '-0.3px',
  },
  pageSubtitle: {
    fontSize: 13,
    color: '#616161',
    margin: '4px 0 0',
    fontWeight: 400,
  },
  sectionLabel: {
    fontSize: 14,
    lineHeight: '20px',
    fontWeight: 650,
    color: '#303030',
    marginBottom: 10,
  },
  primary: '#303030',
  primaryLight: '#F1F1F1',
  success: '#16a34a',
  successLight: '#dcfce7',
  warning: '#d97706',
  warningLight: '#fef3c7',
  danger: '#dc2626',
  dangerLight: '#fee2e2',
  gray50: '#f9fafb',
  gray100: '#f3f4f6',
  gray200: '#e5e7eb',
  gray400: '#8A8A8A',
  gray600: '#616161',
  gray900: '#303030',
  btnPrimary: {
    background: '#303030',
    color: '#fff',
    border: 'none',
    borderRadius: 8,
    padding: '8px 16px',
    fontSize: 13,
    fontWeight: 550,
    cursor: 'pointer',
  },
  btnSecondary: {
    background: '#fff',
    color: '#303030',
    border: 'none',
    boxShadow: '0 1px 0 #E3E3E3, inset 0 -1px 0 #B5B5B5, 0 0 0 1px #E3E3E3',
    borderRadius: 8,
    padding: '7px 14px',
    fontSize: 13,
    fontWeight: 550,
    cursor: 'pointer',
  },
};

const CAL_MONTHS = ['January','February','March','April','May','June',
                    'July','August','September','October','November','December'];
const CAL_DAYS = ['SU','MO','TU','WE','TH','FR','SA'];

function getCustomRange(from, to) {
  if (!from || !to) return { from: null, to: null };
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return {
    from: new Date(fy, fm - 1, fd, 0, 0, 0, 0).toISOString(),
    to:   new Date(ty, tm - 1, td, 23, 59, 59, 999).toISOString(),
  };
}

function SidebarCalendar({ from, to, onRangeSelect, onClear }) {
  const [viewYear, setViewYear]   = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [pendingFrom, setPendingFrom] = useState(null);

  const todayISO = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  })();

  function prevMonth() {
    if (viewMonth === 0) { setViewYear(y => y - 1); setViewMonth(11); }
    else setViewMonth(m => m - 1);
  }
  function nextMonth() {
    if (viewMonth === 11) { setViewYear(y => y + 1); setViewMonth(0); }
    else setViewMonth(m => m + 1);
  }

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth    = new Date(viewYear, viewMonth + 1, 0).getDate();

  function dayISO(d) {
    return `${viewYear}-${String(viewMonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  }

  function handleDayClick(iso) {
    if (pendingFrom === null) {
      setPendingFrom(iso);
    } else {
      const f = iso < pendingFrom ? iso : pendingFrom;
      const t = iso < pendingFrom ? pendingFrom : iso;
      setPendingFrom(null);
      onRangeSelect(f, t);
    }
  }

  const displayFrom = pendingFrom || from;
  const displayTo   = pendingFrom ? null : to;

  function formatField(iso) {
    if (!iso) return null;
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  const accent      = '#303030';
  const accentLight = '#F1F1F1';

  return (
    <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: '14px 16px' }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: '#303030', marginBottom: 10 }}>
        Custom Range
      </div>

      {/* From / To read-only fields */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {[{ label: 'From', val: formatField(displayFrom) },
          { label: 'To',   val: formatField(displayTo)   }].map(({ label, val }) => (
          <div key={label} style={{
            flex: 1, minWidth: 0,
            background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, padding: '6px 8px',
          }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: '#8A8A8A',
                          textTransform: 'uppercase', marginBottom: 2 }}>
              {label}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <span style={{ flex: 1, fontSize: 12, color: val ? '#303030' : '#d1d5db',
                             fontWeight: val ? 500 : 400, whiteSpace: 'nowrap',
                             overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {val || '—'}
              </span>
              {val && (
                <button
                  type="button"
                  aria-label={`Clear ${label}`}
                  onClick={(e) => { e.stopPropagation(); setPendingFrom(null); onClear(); }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer',
                           color: '#8A8A8A', fontSize: 14, lineHeight: 1,
                           padding: '0 2px', flexShrink: 0 }}
                >×</button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Month navigation */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <button type="button" onClick={prevMonth} aria-label="Previous month"
          style={{ background: 'none', border: 'none', cursor: 'pointer',
                   color: '#616161', fontSize: 18, lineHeight: 1, padding: '2px 6px' }}>
          ‹
        </button>
        <span style={{ fontSize: 13, fontWeight: 600, color: '#303030' }}>
          {CAL_MONTHS[viewMonth]} {viewYear}
        </span>
        <button type="button" onClick={nextMonth} aria-label="Next month"
          style={{ background: 'none', border: 'none', cursor: 'pointer',
                   color: '#616161', fontSize: 18, lineHeight: 1, padding: '2px 6px' }}>
          ›
        </button>
      </div>

      {/* Weekday headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', marginBottom: 2 }}>
        {CAL_DAYS.map(d => (
          <div key={d} style={{ textAlign: 'center', fontSize: 10, fontWeight: 600,
                                color: '#8A8A8A', padding: '3px 0' }}>
            {d}
          </div>
        ))}
      </div>

      {/* Day grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px' }}>
        {Array.from({ length: firstDayOfWeek }).map((_, i) => (
          <div key={`p${i}`} style={{ aspectRatio: '1' }} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(d => {
          const iso  = dayISO(d);
          const isF  = iso === displayFrom;
          const isT  = iso === displayTo;
          const inR  = !!displayFrom && !!displayTo && iso > displayFrom && iso < displayTo;
          const isTod = iso === todayISO;
          return (
            <button
              key={iso}
              type="button"
              aria-label={new Date(viewYear, viewMonth, d).toLocaleDateString('en-IN', {
                weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
              })}
              onClick={() => handleDayClick(iso)}
              style={{
                aspectRatio: '1', width: '100%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 11, fontWeight: (isF || isT || isTod) ? 700 : 400,
                border: (isTod && !isF && !isT) ? `1px solid ${accent}` : 'none',
                borderRadius: 6,
                background: (isF || isT) ? accent : inR ? accentLight : 'transparent',
                color: (isF || isT) ? '#fff' : isTod ? accent : '#4A4A4A',
                cursor: 'pointer', padding: 0, boxSizing: 'border-box',
              }}
            >
              {d}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PageHeader({ title, subtitle, action }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between',
                    alignItems: 'flex-start' }}>
        <div>
          <h1 style={DS.pageTitle}>{title}</h1>
          {subtitle && (
            <p style={DS.pageSubtitle}>{subtitle}</p>
          )}
        </div>
        {action && (
          <div style={{ flexShrink: 0, marginTop: 2 }}>{action}</div>
        )}
      </div>
    </div>
  );
}

// --- from Insights.jsx ---
const SORT_TABS = [
  { key: 'views', label: 'Views' },
  { key: 'avgDwell', label: 'Time on page' },
  { key: 'cartRate', label: 'Cart rate' },
];

// DATE_FILTERS and getDateRange are imported from ../components/DateRangeFilter

const SIGNAL_LABELS = {
  cart_abandon: 'Cart left behind',
  checkout_abandon: 'Reached checkout',
  browse_abandon: "Looked, didn't add",
  high_intent: 'Keeps coming back',
  price_hesitation: 'Stopped at the price',
  price_drop: 'Price dropped on a saved item',
  back_in_stock: 'Back in stock',
  post_purchase_d3: 'Three days after buying',
  lapsing: 'Going quiet',
  email_capture: 'Ask for an email',
  cod_to_prepaid: 'Offer prepaid on COD',
  winback: 'Win back',
};

// Used only if the /api/push/festivals fetch fails — see the
// festivalCalendar state + useEffect in DashboardScreen below. The
// canonical, image-enriched copy lives in backend/data/festivals.json.
const FESTIVAL_CALENDAR_FALLBACK = [
  { name: 'Navratri', date: '2026-10-11', emoji: '🪷',
    suggestion: 'Send festive Navratri offers to all subscribers',
    message: 'Celebrate Navratri with us! Get special festive discounts on your favorite products. 🪷',
    searchTerm: 'navratri garba dance',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796311/ausgezfhwyivcswmojmi.jpg' },
  { name: 'Dussehra', date: '2026-10-20', emoji: '🏹',
    suggestion: 'Send Dussehra sale notification',
    message: 'Happy Dussehra! Victory of good over evil — and great deals for you! Shop now. 🏹',
    searchTerm: 'dussehra festival celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796313/rmqgg4kqkz0yhuxy1c1k.jpg' },
  { name: 'Dhanteras', date: '2026-11-06', emoji: '🪙',
    suggestion: 'Promote Dhanteras shopping with special offer',
    message: 'Dhanteras is here! Bring prosperity home with our exclusive festive collection. 🪙',
    searchTerm: 'dhanteras gold diya',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796315/lt9va3uqcullbw3ils5g.jpg' },
  { name: 'Diwali', date: '2026-11-08', emoji: '🪔',
    suggestion: 'Send Diwali offer — biggest sale of the year',
    message: 'Happy Diwali! Light up your celebrations with our biggest sale of the year. 🪔✨',
    searchTerm: 'diwali diya lamps',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796317/ll2muraxgo6pmdf2bi5d.jpg' },
  { name: 'Bhai Dooj', date: '2026-11-11', emoji: '❤️',
    suggestion: 'Send Bhai Dooj gifting ideas notification',
    message: 'Bhai Dooj special! Find the perfect gift for your siblings. Shop now. ❤️',
    searchTerm: 'bhai dooj celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796320/p0urc4wemgbt3vgbwyyo.jpg' },
  { name: 'Christmas', date: '2026-12-25', emoji: '🎄',
    suggestion: 'Send Christmas sale notification',
    message: 'Merry Christmas! Spread joy with our festive deals. 🎄🎁',
    searchTerm: 'christmas decoration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796322/sgziyovm50lpwwdwquog.jpg' },
  { name: 'New Year', date: '2027-01-01', emoji: '🎆',
    suggestion: 'Send New Year offer to re-engage customers',
    message: 'Happy New Year! Start 2027 with amazing deals. 🎆',
    searchTerm: 'new year fireworks celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796324/yv2sxsk4cdbpvtfi1ntd.jpg' },
  { name: 'Makar Sankranti', date: '2027-01-14', emoji: '🪁',
    suggestion: 'Send Sankranti festive notification',
    message: 'Happy Makar Sankranti! Celebrate with our special festive offers. 🪁',
    searchTerm: 'makar sankranti kite flying',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796327/ryt1bfbk82dezeinpkxp.jpg' },
  { name: 'Republic Day', date: '2027-01-26', emoji: '🇮🇳',
    suggestion: 'Send Republic Day sale notification',
    message: 'Happy Republic Day! Celebrate with patriotic deals. 🇮🇳',
    searchTerm: 'indian republic day flag',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796330/xkdnhkhnsqwrbdvq8zpu.jpg' },
  { name: 'Holi', date: '2027-03-22', emoji: '🎨',
    suggestion: 'Send colorful Holi offers to all subscribers',
    message: 'Happy Holi! Color your celebrations with amazing festive deals. 🎨🌈',
    searchTerm: 'holi colors festival',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796332/iuwmfsgnkt9rxatg0x9f.jpg' },
  { name: 'Eid ul-Fitr', date: '2027-03-05', emoji: '🌙',
    suggestion: 'Send Eid special offers notification',
    message: 'Eid Mubarak! Celebrate with our special Eid collection and offers. 🌙✨',
    searchTerm: 'eid mubarak celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796334/jxghs20chs6r7jg0rqlk.jpg' },
  { name: 'Raksha Bandhan', date: '2027-08-17', emoji: '🧡',
    suggestion: 'Send Raksha Bandhan gifting notification',
    message: 'Raksha Bandhan special! Find the perfect gift for your siblings. 🧡',
    searchTerm: 'rakhi raksha bandhan',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796336/cayk6kbkvbzvu7bu7tsu.jpg' },
  { name: 'Independence Day', date: '2027-08-15', emoji: '🇮🇳',
    suggestion: 'Send Independence Day sale notification',
    message: 'Happy Independence Day! Celebrate freedom with amazing deals. 🇮🇳',
    searchTerm: 'indian independence day flag',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789796338/f4y1pt4wklyalvvlsiro.jpg' },
  { name: 'Ganesh Chaturthi', date: '2027-09-04', emoji: '🐘',
    suggestion: 'Ganesh Chaturthi sale — festive offers',
    message: 'Ganpati Bappa Morya! Celebrate Ganesh Chaturthi with special festive deals. 🐘',
    searchTerm: 'ganesh chaturthi idol festival',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797138/qbvdkmc2zzm6vcjraxyz.jpg' },
  { name: 'Janmashtami', date: '2027-09-04', emoji: '🦚',
    suggestion: 'Janmashtami offer — Krishna Janmashtami sale',
    message: 'Happy Janmashtami! Celebrate Lord Krishna\'s birth with festive discounts. 🦚',
    searchTerm: 'janmashtami krishna festival',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797140/ciggs111tdqkd1sb1dtn.jpg' },
  { name: 'Maha Shivratri', date: '2027-03-06', emoji: '🔱',
    suggestion: 'Maha Shivratri notification — festive offers',
    message: 'Har Har Mahadev! Celebrate Maha Shivratri with special festive deals. 🔱',
    searchTerm: 'maha shivratri shiva temple',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797143/etenxn6oneucxrgs1vfx.jpg' },
  { name: 'Karva Chauth', date: '2026-10-20', emoji: '🌕',
    suggestion: 'Karva Chauth gifting notification',
    message: 'Karva Chauth special! Find the perfect gift for your loved one. 🌕',
    searchTerm: 'karva chauth moon celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797145/yudwvhtztdqbfazfhzfp.jpg' },
  { name: 'Chhath Puja', date: '2026-11-04', emoji: '🌅',
    suggestion: 'Chhath Puja festive notification',
    message: 'Happy Chhath Puja! Celebrate with our special festive collection. 🌅',
    searchTerm: 'chhath puja sunset ritual',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797147/yaz52icxiueuplhdh0lx.jpg' },
  { name: 'Onam', date: '2027-09-15', emoji: '🌼',
    suggestion: 'Onam sale — festive offers for Kerala customers',
    message: 'Happy Onam! Celebrate with our special festive discounts. 🌼',
    searchTerm: 'onam pookalam flower rangoli',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797150/mzediieihrbuukczbywi.jpg' },
  { name: 'Pongal', date: '2027-01-14', emoji: '🌾',
    suggestion: 'Pongal harvest festival sale',
    message: 'Happy Pongal! Celebrate the harvest festival with festive deals. 🌾',
    searchTerm: 'pongal harvest festival',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797152/vulsjz2m8wrjd7vmcrcl.jpg' },
  { name: 'Baisakhi', date: '2027-04-13', emoji: '🪘',
    suggestion: 'Baisakhi sale notification',
    message: 'Happy Baisakhi! Celebrate the harvest festival with special offers. 🪘',
    searchTerm: 'baisakhi bhangra celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797154/gdokf4u4zrezgbqczowq.jpg' },
  { name: 'Gudi Padwa', date: '2027-03-28', emoji: '🚩',
    suggestion: 'Gudi Padwa new year sale',
    message: 'Happy Gudi Padwa! Celebrate the Maharashtrian New Year with deals. 🚩',
    searchTerm: 'gudi padwa flag celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797156/lbbna1lj54xjmxn6jefg.jpg' },
  { name: 'Ugadi', date: '2027-03-28', emoji: '🥭',
    suggestion: 'Ugadi new year offer',
    message: 'Happy Ugadi! Celebrate the Telugu New Year with festive discounts. 🥭',
    searchTerm: 'ugadi pachadi new year',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797159/tlqoerkq1be2tnkrnxcs.jpg' },
  { name: 'Durga Puja', date: '2026-10-10', emoji: '🎊',
    suggestion: 'Durga Puja festive sale',
    message: 'Happy Durga Puja! Celebrate with our special festive collection. 🎊',
    searchTerm: 'durga puja pandal festival',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797161/y4tn0pcsp9qhrfu8ukfv.jpg' },
  { name: 'Lohri', date: '2027-01-13', emoji: '🔥',
    suggestion: 'Lohri bonfire festival sale',
    message: 'Happy Lohri! Celebrate with warm festive deals. 🔥',
    searchTerm: 'lohri bonfire celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797163/xdmkbu4rqagarvyf01kd.jpg' },
  { name: 'Guru Nanak Jayanti', date: '2026-11-24', emoji: '🙏',
    suggestion: 'Guru Nanak Jayanti notification',
    message: 'Happy Guru Nanak Jayanti! Celebrate with our special festive offers. 🙏',
    searchTerm: 'guru nanak jayanti gurudwara',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797165/c97fdkeszhuh7431xp10.jpg' },
  { name: 'Eid ul-Adha (Bakrid)', date: '2027-05-28', emoji: '🐐',
    suggestion: 'Eid ul-Adha special offers',
    message: 'Eid Mubarak! Celebrate Bakrid with our special collection and offers. 🐐',
    searchTerm: 'eid al adha celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797167/fxevfpwgmp3ttnhfrjag.jpg' },
  { name: 'Muharram', date: '2027-07-17', emoji: '🕌',
    suggestion: 'Muharram notification',
    message: 'Muharram Mubarak. Explore our thoughtful collection this season. 🕌',
    searchTerm: 'muharram islamic new year',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797170/o40ouswvnmoqemdplvhs.jpg' },
  { name: 'Good Friday', date: '2027-03-26', emoji: '✝️',
    suggestion: 'Good Friday notification',
    message: 'Good Friday blessings. Explore our special seasonal collection. ✝️',
    searchTerm: 'good friday church cross',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797172/papwwzne8ljinzz6bsba.jpg' },
  { name: 'Easter', date: '2027-03-28', emoji: '🐣',
    suggestion: 'Easter sale — festive offers',
    message: 'Happy Easter! Celebrate with our special spring collection and deals. 🐣',
    searchTerm: 'easter eggs spring celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797174/yrgajnwskwxd3movwp5z.jpg' },
  { name: 'Valentine\'s Day', date: '2027-02-14', emoji: '💝',
    suggestion: 'Valentine\'s Day sale notification',
    message: 'Happy Valentine\'s Day! Find the perfect gift for your loved one. 💝',
    searchTerm: 'valentines day gift romance',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797176/k3feozivl8dl1t7ppthg.jpg' },
  { name: 'Mother\'s Day', date: '2027-05-09', emoji: '💐',
    suggestion: 'Mother\'s Day gifting notification',
    message: 'Happy Mother\'s Day! Find the perfect gift to celebrate Mom. 💐',
    searchTerm: 'mothers day flowers gift',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797178/xts7wthyutqopqaabxbd.jpg' },
  { name: 'Father\'s Day', date: '2027-06-20', emoji: '👔',
    suggestion: 'Father\'s Day gifting notification',
    message: 'Happy Father\'s Day! Find the perfect gift to celebrate Dad. 👔',
    searchTerm: 'fathers day gift celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797182/ma4qy7dbda8dvovufzwx.jpg' },
  { name: 'Friendship Day', date: '2027-08-01', emoji: '🤝',
    suggestion: 'Friendship Day gifting notification',
    message: 'Happy Friendship Day! Find the perfect gift for your best friend. 🤝',
    searchTerm: 'friendship day gift celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797184/f3sesbauw1yeb5ut798s.jpg' },
  { name: 'Children\'s Day', date: '2026-11-14', emoji: '🎈',
    suggestion: 'Children\'s Day sale notification',
    message: 'Happy Children\'s Day! Special deals on gifts for the little ones. 🎈',
    searchTerm: 'childrens day balloons celebration',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797186/luygup3vempztbmdpu5h.jpg' },
  { name: 'Gandhi Jayanti', date: '2026-10-02', emoji: '🕊️',
    suggestion: 'Gandhi Jayanti notification',
    message: 'Remembering Mahatma Gandhi. Explore our thoughtful collection today. 🕊️',
    searchTerm: 'gandhi jayanti peace',
    imageUrl: 'https://res.cloudinary.com/y0kktn9f/image/upload/v1789797188/ytmidkcp8tju6bzsohat.jpg' },
];

function formatRelativeDate(diffDays) {
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays <= 13) return `In ${diffDays} days`;
  const weeks = Math.round(diffDays / 7);
  return `In ${weeks} week${weeks === 1 ? '' : 's'}`;
}

// Parsed as LOCAL midnight (see getUpcomingFestivals) so the displayed
// date always matches the day the merchant picked, regardless of timezone.
function formatFestivalDate(dateStr) {
  const parts = dateStr.split('-');
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return d.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

// Popups Shown drill-down — a slide-out panel rather than a navigation,
// since there's no existing screen that lists raw StorefrontEvent rows
// (audits/dashboard-kpi-drilldown-audit.txt section 3). customerId is
// shown exactly as the backend returned it — only present on an event
// that already carried one; never resolved/joined to an email here.
function PopupsShownPanel({ shop, from, to, open, onClose }) {
  const [events, setEvents] = useState([]);
  const [total, setTotal] = useState(0);
  const [subscribedTotal, setSubscribedTotal] = useState(0);
  const [unknownTotal, setUnknownTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const limit = 20;

  useEffect(() => { if (open) { setPage(0); setSubscribedTotal(0); setUnknownTotal(0); } }, [open, from, to]);

  useEffect(() => {
    if (!open || !shop) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    apiGet(
      `/api/profiles/${encodeURIComponent(shop)}/popups-shown?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&page=${page}&limit=${limit}`
    )
      .then((data) => {
        if (cancelled) return;
        setEvents(Array.isArray(data.events) ? data.events : []);
        setTotal(Number.isFinite(data.total) ? data.total : 0);
        setSubscribedTotal(Number.isFinite(data.subscribedTotal) ? data.subscribedTotal : 0);
        setUnknownTotal(Number.isFinite(data.unknownTotal) ? data.unknownTotal : 0);
      })
      .catch((e) => { if (!cancelled) setError(e.message || 'Failed to load'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, shop, from, to, page]);

  // Esc closes — the only keyboard affordance a slide-out panel needs
  // beyond its own focusable Close button.
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden="true"
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)', zIndex: 50 }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Popups Shown"
        style={{
          position: 'fixed', top: 0, right: 0, bottom: 0, width: 420, maxWidth: '100vw',
          background: '#fff', boxShadow: '-4px 0 24px rgba(0,0,0,0.15)', zIndex: 51,
          display: 'flex', flexDirection: 'column', padding: 20, overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: '#303030', margin: 0 }}>Popups Shown</h2>
          <button
            type="button" onClick={onClose} aria-label="Close"
            style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#616161', lineHeight: 1 }}
          >×</button>
        </div>

        {loading ? (
          <div style={{ color: '#8A8A8A', fontSize: 13, textAlign: 'center', padding: 32 }}>Loading…</div>
        ) : error ? (
          <div style={{ color: '#b91c1c', fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{error}</span>
            <button type="button" onClick={() => setPage((p) => p)} style={{
              background: '#f3f4f6', border: 'none', borderRadius: 6, padding: '5px 12px',
              fontSize: 11, fontWeight: 600, cursor: 'pointer', color: '#4A4A4A',
            }}>Retry</button>
          </div>
        ) : events.length === 0 ? (
          <div style={{ color: '#8A8A8A', fontSize: 13, textAlign: 'center', padding: 32 }}>
            No popups shown in this range.
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 4 }}>
              <span style={{ color: '#059669', fontWeight: 600 }}>{subscribedTotal} subscribed</span>
              <span style={{ color: '#d1d5db' }}>·</span>
              <span style={{ color: '#8A8A8A' }}>{unknownTotal} unknown</span>
            </div>
            <div style={{ fontSize: 12, color: '#8A8A8A', marginBottom: 12 }}>{total} total</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {events.map((e, i) => (
                <div key={i} style={{ padding: '10px 12px', border: '1px solid #f3f4f6', borderRadius: 8, fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ color: '#303030', fontWeight: 500 }}>
                      {e.customerId ? `Customer #${e.customerId}` : 'Anonymous visitor'}
                    </div>
                    <div style={{ color: '#8A8A8A', fontSize: 11, marginTop: 2 }}>
                      {new Date(e.ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      {e.path ? ` · ${e.path}` : ''}
                    </div>
                  </div>
                  {e.subscribed
                    ? <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 600, color: '#059669', background: '#ecfdf5', borderRadius: 4, padding: '2px 7px', whiteSpace: 'nowrap' }}>✓ Subscribed</span>
                    : <span style={{ flexShrink: 0, fontSize: 11, color: '#8A8A8A', whiteSpace: 'nowrap' }}>Unknown</span>
                  }
                </div>
              ))}
            </div>
            {totalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 16 }}>
                <button
                  type="button" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}
                  style={{
                    padding: '5px 12px', fontSize: 12, borderRadius: 6, border: 'none',
                    background: '#f3f4f6', color: page === 0 ? '#d1d5db' : '#4A4A4A',
                    cursor: page === 0 ? 'not-allowed' : 'pointer',
                  }}
                >Prev</button>
                <span style={{ fontSize: 12, color: '#616161', alignSelf: 'center' }}>
                  Page {page + 1} of {totalPages}
                </span>
                <button
                  type="button" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)}
                  style={{
                    padding: '5px 12px', fontSize: 12, borderRadius: 6, border: 'none',
                    background: '#f3f4f6', color: page + 1 >= totalPages ? '#d1d5db' : '#4A4A4A',
                    cursor: page + 1 >= totalPages ? 'not-allowed' : 'pointer',
                  }}
                >Next</button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

export default function DashboardScreen({ shop }) {
  const router = useRouter();

  // Shared keyframes for the Send Now spinner + success toast, injected
  // once (same idempotent-injection pattern as components/Shimmer.jsx).
  // See audits/sendnow-fixes-audit.txt.
  if (typeof window !== 'undefined' &&
      !document.getElementById('dashboard-anim')) {
    const s = document.createElement('style');
    s.id = 'dashboard-anim';
    s.textContent = `
      @keyframes spin { to { transform: rotate(360deg); } }
      @keyframes fadeIn { from { opacity: 0; transform: translateY(-8px); }
                          to { opacity: 1; transform: translateY(0); } }
    `;
    document.head.appendChild(s);
  }

  // --- Today.jsx state (renamed stats/loading/error -> today* to avoid
  // colliding with Insights' own stats/loading/error below) ---
  const [todayStats, setTodayStats] = useState(null);
  const [pushStats, setPushStats] = useState(null);
  const [signals, setSignals] = useState([]);
  const [todayLoading, setTodayLoading] = useState(true);
  const [todayError, setTodayError] = useState('');

  const [dateFilter, setDateFilter] = useState('7d');
  const [customRange, setCustomRange] = useState({ from: null, to: null });

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const df = p.get('df');
    if (!df) return;
    setDateFilter(df);
    if (df === 'custom') {
      const from = p.get('from');
      const to = p.get('to');
      if (from && to) setCustomRange({ from, to });
    }
  }, []);
  const [channelStats, setChannelStats] = useState(null);
  // Phase 129: the WhatsApp card shows when the store can send, or already has WhatsApp numbers or messages.
  const whatsappAvailable = useWhatsAppAvailable(shop);
  const showWhatsApp = whatsappAvailable || !!(channelStats?.whatsapp?.sent || channelStats?.whatsapp?.pending);
  const [channelLoading, setChannelLoading] = useState(true);
  const [openChannel, setOpenChannel] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  // Phase: shimmer-on-refresh — distinguishes a manual Refresh click
  // (isRefreshing true -> shimmer overlay) from the page's first load
  // (isRefreshing stays false -> the existing '—' fallback still shows).
  // See audits/shimmer-audit.txt.
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [newSubscribers, setNewSubscribers] = useState([]);
  const [subsLoading, setSubsLoading] = useState(false);
  const [sendingTo, setSendingTo] = useState(null);
  const [sendResults, setSendResults] = useState({});

  const [popupsPanelOpen, setPopupsPanelOpen] = useState(false);
  const newSubsRef = useRef(null);
  const [highlightNewSubs, setHighlightNewSubs] = useState(false);

  function scrollToNewSubscribers() {
    if (!newSubscribers.length || !newSubsRef.current) return;
    newSubsRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightNewSubs(true);
    setTimeout(() => setHighlightNewSubs(false), 1600);
  }

  const [isMobileView, setIsMobileView] = useState(false);

  // --- Insights.jsx state (renamed stats/products/insights/loading/error
  // -> insights* to avoid the same collision) ---
  const [insightsStats, setInsightsStats] = useState(null);
  const [insightsProducts, setInsightsProducts] = useState([]);
  const [aiInsights, setAiInsights] = useState([]);
  const [insightsLoading, setInsightsLoading] = useState(true);
  const [insightsError, setInsightsError] = useState('');
  const [sortBy, setSortBy] = useState('views');

  // --- Phase 1: Notification Suggestions sidebar + editor modal state
  // (see audits/dashboard-phase1-audit.txt). Replaces the old
  // showSuggestModal/modalFestival/modalSending/modalSent compose-modal
  // state from the previous phase entirely. ---
  const [suggestionsOpen, setSuggestionsOpen] = useState(true);
  const [festivalCalendar, setFestivalCalendar] = useState([]);
  const [selectedFestival, setSelectedFestival] = useState(null);
  const [showEditor, setShowEditor] = useState(false);
  const [editorTitle, setEditorTitle] = useState('');
  const [editorBody, setEditorBody] = useState('');
  // Phase 161: which kind of message (wishes, offer, gifts...), the offer typed for it, and the text of the
  // kinds left behind, so looking at another kind never loses what the seller wrote.
  const [editorKind, setEditorKind] = useState('wishes');
  const [editorChannel, setEditorChannel] = useState('push'); // 'push' | 'email' (phase 163)
  const [editorOffer, setEditorOffer] = useState({ offer: '', code: '' });
  const editorDrafts = useRef({});
  const editorEmpty = !editorTitle.trim() || !editorBody.trim(); // the server needs both
  const [editorMobileImageUrl, setEditorMobileImageUrl] = useState('');
  const [editorDesktopImageUrl, setEditorDesktopImageUrl] = useState('');
  const [editorAction, setEditorAction] = useState(null);
  const [editorDate, setEditorDate] = useState('');
  const quietSettings = useQuietHoursSettings(shop);
  const [editorTargetType, setEditorTargetType] = useState('home');
  const [editorProductId, setEditorProductId] = useState('');
  const [editorProductHandle, setEditorProductHandle] = useState('');
  const [editorProductTitle, setEditorProductTitle] = useState('');
  const [sendingNow, setSendingNow] = useState(false);

  // Multi-date scheduling (audits/multi-date-festival-audit.txt design
  // (a) — one FestivalQueue document per date, linked server-side by a
  // shared groupId). The single editorDate input above stays the
  // untouched default; MultiDateScheduler (shared with QueueScreen.jsx's
  // edit modal — see frontend/app/admin/components/MultiDateScheduler.jsx)
  // is purely additive, off unless the merchant opts in. null = single-date
  // mode (use editorDate alone, exactly as before this feature existed);
  // an array (possibly empty) = multi-date mode.
  const [multiDates, setMultiDates] = useState(null);
  const multiDateMode = multiDates !== null;
  const multiDateEmpty = multiDateMode && multiDates.length === 0;
  const [successMsg, setSuccessMsg] = useState('');
  // FestivalQueue items already queued for this shop — used to hide
  // already-queued festivals from the Suggestions list. Holds raw items
  // (each needs at least .festival and .status); a Set of the relevant
  // names is derived from this below, near upcomingFestivals.
  const [queuedFestivals, setQueuedFestivals] = useState([]);

  // Fetch the shared, image-enriched festival calendar once on mount.
  // Falls back to the hardcoded (no-image) copy if the request fails, so
  // the sidebar still works if the backend or festivals.json is briefly
  // unavailable.
  useEffect(() => {
    let cancelled = false;
    apiGet('/api/push/festivals')
      .then((data) => {
        if (cancelled) return;
        setFestivalCalendar(Array.isArray(data) ? data : FESTIVAL_CALENDAR_FALLBACK);
      })
      .catch(() => {
        if (cancelled) return;
        setFestivalCalendar(FESTIVAL_CALENDAR_FALLBACK);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch this shop's existing FestivalQueue items once on mount, so the
  // Suggestions sidebar can exclude festivals that are already queued.
  useEffect(() => {
    if (!shop) return;
    let cancelled = false;
    apiGet(`/api/queue/${encodeURIComponent(shop)}/festival`)
      .then((data) => {
        if (cancelled) return;
        setQueuedFestivals(data.items || []);
      })
      .catch(() => {
        if (cancelled) return;
        setQueuedFestivals([]);
      });
    return () => {
      cancelled = true;
    };
  }, [shop]);

  // Festival email reminder — silent on failure
  const [festivalReminder, setFestivalReminder] = useState(null);
  const [reminderSnoozed, setReminderSnoozed] = useState(false);
  useEffect(() => {
    if (!shop) return;
    let cancelled = false;
    apiGet('/api/email-templates/festival-reminder')
      .then(data => {
        if (cancelled || !data.reminder) return;
        setFestivalReminder(data.reminder);
        // Check snooze: stored in localStorage under ccf:emailReminder:{shop}:{date}
        if (data.reminder.festival) {
          try {
            const key = `ccf:emailReminder:${shop}:${data.reminder.festival.date}`;
            const snoozedUntil = localStorage.getItem(key);
            if (snoozedUntil && Date.now() < Number(snoozedUntil)) {
              setReminderSnoozed(true);
            }
          } catch (_) {}
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [shop]);

  const [calPopoverOpen, setCalPopoverOpen] = useState(false);
  const calPopoverRef = useRef(null);
  const [recentSends, setRecentSends] = useState([]);
  const [recentSendsLoading, setRecentSendsLoading] = useState(false);
  const [isNarrow, setIsNarrow] = useState(false);
  const [isMedium, setIsMedium] = useState(false);

  // Channel cards — Push / Email / WhatsApp, keyed on date filter + refreshKey.
  useEffect(() => {
    if (!shop) return;
    if (dateFilter === 'custom' && (!customRange.from || !customRange.to)) return;
    let cancelled = false;
    const { from, to } = dateFilter === 'custom'
      ? getCustomRange(customRange.from, customRange.to)
      : getDateRange(dateFilter);
    setChannelLoading(true);
    apiGet(
      `/api/dashboard/${encodeURIComponent(shop)}/channels?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    )
      .then((data) => { if (!cancelled) setChannelStats(data); })
      .catch(() => { if (!cancelled) setChannelStats(null); })
      .finally(() => { if (!cancelled) setChannelLoading(false); });
    return () => { cancelled = true; };
  }, [shop, dateFilter, customRange, refreshKey]);

  // --- Today.jsx: poll for new subscribers every 30s ---
  useEffect(() => {
    if (!shop) return;
    let cancelled = false;

    function fetchNewSubs() {
      apiGet(`/api/profiles/${encodeURIComponent(shop)}/new-subscribers`)
        .then(data => {
          if (!cancelled) setNewSubscribers(data.subscribers || []);
        })
        .catch(() => {});
    }

    fetchNewSubs();
    const interval = setInterval(fetchNewSubs, 30000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [shop]);

  async function sendNow(profileId) {
    setSendingTo(profileId);
    try {
      await apiSend(
        `/api/push/send-now`, 'POST', { profileId }
      );
      setSendResults(prev => ({
        ...prev,
        [profileId]: { success: true, msg: 'Queued!' }
      }));
      setTimeout(() => {
        setNewSubscribers(prev =>
          prev.filter(s => s.profileId !== profileId)
        );
      }, 3000);
    } catch (e) {
      setSendResults(prev => ({
        ...prev,
        [profileId]: { success: false, msg: 'Failed' }
      }));
    } finally {
      setSendingTo(null);
    }
  }

  // Carries `shop` forward on client-side nav — see Today.jsx's own note:
  // every admin/*/page.js wrapper reads shop via searchParams.get('shop').
  const navigate = (path) => {
    const sep = path.includes('?') ? '&' : '?';
    router.push(`${path}${sep}shop=${encodeURIComponent(shop)}`);
  };

  function pushDateToUrl(df, from, to) {
    const p = new URLSearchParams(window.location.search);
    p.set('df', df);
    if (df === 'custom' && from && to) {
      p.set('from', from);
      p.set('to', to);
    } else {
      p.delete('from');
      p.delete('to');
    }
    router.replace(`?${p.toString()}`, { scroll: false });
  }

  useEffect(() => {
    const check = () => {
      const w = window.innerWidth;
      setIsMobileView(w <= 768);
      setIsNarrow(w < 900);
      setIsMedium(w < 1100);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // Clears isRefreshing once both effects a Refresh click kicks off
  // (channelLoading via refreshKey, insightsLoading via loadInsights())
  // have settled back to false.
  useEffect(() => {
    if (isRefreshing && !channelLoading && !insightsLoading) {
      setIsRefreshing(false);
    }
  }, [isRefreshing, channelLoading, insightsLoading]);

  // Fetch the last 6 distinct sends for the Recent Sends card.
  // Uses the dedicated endpoint so festival sends appear as one row
  // per broadcast (with recipientCount) rather than per recipient.
  useEffect(() => {
    if (!shop) return;
    let cancelled = false;
    setRecentSendsLoading(true);
    apiGet(`/api/queue/${encodeURIComponent(shop)}/recent-sends`)
      .then(data => {
        if (cancelled) return;
        setRecentSends(data.sends || []);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setRecentSendsLoading(false); });
    return () => { cancelled = true; };
  }, [shop]);

  // Close the calendar popover when the user clicks outside it.
  useEffect(() => {
    if (!calPopoverOpen) return;
    function handler(e) {
      if (calPopoverRef.current && !calPopoverRef.current.contains(e.target)) {
        setCalPopoverOpen(false);
      }
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [calPopoverOpen]);

  // Close the calendar popover on Escape.
  useEffect(() => {
    if (!calPopoverOpen) return;
    function handler(e) { if (e.key === 'Escape') setCalPopoverOpen(false); }
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [calPopoverOpen]);

  // --- Today.jsx: push-stats / signals / orders ---
  useEffect(() => {
    if (!shop) return;
    let cancelled = false;
    setTodayLoading(true);
    setTodayError('');

    Promise.allSettled([
      apiGet(`/api/profiles/${encodeURIComponent(shop)}/push-stats`),
      apiGet(`/api/profiles/${encodeURIComponent(shop)}/signals?limit=20`),
      apiGet(`/api/stores/${encodeURIComponent(shop)}/orders`),
    ]).then(([ps, sg]) => {
      if (cancelled) return;
      if (ps.status === 'fulfilled') setPushStats(ps.value || null);
      if (sg.status === 'fulfilled') {
        setSignals(Array.isArray(sg.value?.signals) ? sg.value.signals : []);
      }
      if (ps.status === 'rejected' && sg.status === 'rejected') {
        setTodayError(ps.reason?.message || 'Failed to load Today');
      }
      setTodayLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [shop]);

  const groupedSignals = signals
    ? Object.values(
        signals.reduce((acc, sig) => {
          if (!acc[sig.type]) {
            acc[sig.type] = { ...sig, count: 1 };
          } else {
            acc[sig.type].count += 1;
            if (sig.strength > acc[sig.type].strength) {
              acc[sig.type].strength = sig.strength;
            }
          }
          return acc;
        }, {})
      ).sort((a, b) => b.strength - a.strength)
    : [];

  const todaySubtitle = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  // --- Insights.jsx: product analytics + weekly narrative ---
  const loadInsights = useCallback(async () => {
    if (!shop) return;
    setInsightsLoading(true);
    setInsightsError('');
    try {
      const [pa, wn] = await Promise.allSettled([
        apiGet(`/api/events/${encodeURIComponent(shop)}/product-analytics`),
        apiGet(`/api/profiles/${encodeURIComponent(shop)}/weekly-narrative`),
      ]);
      if (pa.status === 'fulfilled') {
        setInsightsStats(pa.value?.stats || null);
        setInsightsProducts(Array.isArray(pa.value?.products) ? pa.value.products : []);
      } else {
        setInsightsError(pa.reason?.message || 'Failed to load analytics');
      }
      if (wn.status === 'fulfilled') {
        setAiInsights(Array.isArray(wn.value?.insights) ? wn.value.insights : []);
      }
    } finally {
      setInsightsLoading(false);
    }
  }, [shop]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  const sortedProducts = [...(insightsProducts || [])].sort((a, b) => {
    if (sortBy === 'avgDwell') return b.avgDwell - a.avgDwell;
    if (sortBy === 'cartRate') return b.cartRate - a.cartRate;
    return b.views - a.views;
  });

  // --- Redesign-only derived data (render-time groupings, no new
  // fetches/state — mirrors the existing TILES/groupedSignals pattern) ---
  // Every tile's drill-down carries the Dashboard's OWN current range —
  // computed fresh here (cheap, pure) rather than reading it back out of
  // whatever the notifStats fetch last used, so a tile always links to
  // exactly the range it's currently displaying.
  const { from: kpiFrom, to: kpiTo } = dateFilter === 'custom'
    ? getCustomRange(customRange.from, customRange.to)
    : getDateRange(dateFilter);

  const customLabel = (customRange.from && customRange.to)
    ? (() => {
        const fmt = (iso) => {
          const [y, m, d] = iso.split('-').map(Number);
          return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
        };
        return `${fmt(customRange.from)} – ${fmt(customRange.to)}`;
      })()
    : 'Custom range';
  const showingLabel = dateFilter === 'custom'
    ? (customRange.from && customRange.to ? customLabel : 'Custom range')
    : { '7d': 'Last 7 days', '30d': 'Last 30 days', '90d': 'Last 90 days' }[dateFilter] || dateFilter;

  // Festivals already queued (draft or approved — NOT sent/cancelled, so
  // a sent festival becomes suggestible again next year) should not be
  // re-suggested. Filter the source calendar before slicing to the top
  // 10, so already-queued festivals get backfilled by later ones rather
  // than just shrinking the list below 10.
  const queuedFestivalNames = new Set(
    queuedFestivals
      .filter((item) => item.status === 'draft' || item.status === 'approved')
      .map((item) => item.festival)
  );
  const availableFestivalCalendar = festivalCalendar.filter(
    (f) => !queuedFestivalNames.has(f.name)
  );

  // Phase 1 sidebar: all festivals in the next 60 days (getUpcomingFestivals
  // already filters to <=60 days internally — see its definition above).
  const upcomingFestivals = getUpcomingFestivals(availableFestivalCalendar, 10);

  // Shared by the suggestion row's click and its Create button — opens the
  // festival notification editor pre-filled for that festival.
  function openFestivalEditor(f) {
    setSelectedFestival(f);
    // Starts as a plain greeting: a seller who sends without changing anything promises no offer.
    const words = textFor(f, 'wishes');
    editorDrafts.current = {};
    setEditorKind('wishes');
    setEditorChannel('push');
    setEditorOffer({ offer: '', code: '' });
    setEditorTitle(words.title);
    setEditorBody(words.body);
    // Pre-fill both image slots with the festival's own photo (if we have
    // one) as a sensible default — the merchant can still replace either
    // one via the existing upload inputs.
    setEditorMobileImageUrl(f.imageUrl || '');
    setEditorDesktopImageUrl(f.imageUrl || '');
    setEditorDate(f.date);
    // MultiDateScheduler's own internal state resets itself — it's keyed
    // on selectedFestival.name, so changing it remounts a fresh instance.
    setMultiDates(null);
    setEditorAction(null);
    // Every suggestion starts targeting the storefront home page — the
    // merchant picks a specific product via ProductPicker if they want one.
    setEditorTargetType('home');
    setEditorProductId('');
    setEditorProductHandle('');
    setEditorProductTitle('');
    setShowEditor(true);
  }

  function pickEditorKind(kind) {
    editorDrafts.current[editorKind] = { title: editorTitle, body: editorBody };
    const words = editorDrafts.current[kind] || textFor(selectedFestival, kind, editorOffer);
    setEditorKind(kind);
    setEditorTitle(words.title);
    setEditorBody(words.body);
  }

  // Phase 163: the email is finished in Email templates, with the same choices there.
  function openFestivalEmail(templateId) {
    const p = new URLSearchParams({ template: templateId, festival: selectedFestival.name, kind: editorKind });
    if (editorKind === 'offer') { p.set('offer', editorOffer.offer); p.set('code', editorOffer.code); }
    navigate(`/admin/email-templates?${p.toString()}`);
  }

  function changeEditorOffer(next) {
    const words = textFor(selectedFestival, 'offer', next);
    setEditorOffer(next);
    setEditorTitle(words.title);
    setEditorBody(words.body);
  }

  // Phase 157: links from the Dashboard. ?festival=<name> opens that festival's message, ?open=whatsapp the
  // WhatsApp list. Each once: closing it must not open it again.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current) return;
    const p = new URLSearchParams(window.location.search);
    if (p.get('open') === 'whatsapp') {
      deepLinked.current = true;
      setOpenChannel({ channel: 'whatsapp', status: 'pending' });
      return;
    }
    const f = festivalCalendar.find((x) => x.name === p.get('festival'));
    if (!f) return;
    deepLinked.current = true;
    openFestivalEditor(f);
    if (p.get('channel') === 'email') setEditorChannel('email');
  }, [festivalCalendar]);

  // Header "Refresh" — re-runs Today's date-filtered effect (via
  // refreshKey) AND Insights' own load, so one button refreshes the
  // whole merged dashboard. Insights previously had no manual refresh
  // at all, so this adds capability rather than losing any.
  const refreshButton = (
    <button
      onClick={() => {
        setIsRefreshing(true);
        // existing refresh logic
        setRefreshKey(k => k + 1);
        loadInsights();
        // after data loads: setIsRefreshing(false) — handled by the
        // watcher effect above once notifLoading/insightsLoading settle
      }}
      disabled={channelLoading || insightsLoading}
      style={{
        display: 'flex', alignItems: 'center', gap: 6,
        ...DS.btnSecondary,
        cursor: (channelLoading || insightsLoading) ? 'not-allowed' : 'pointer',
        opacity: (channelLoading || insightsLoading) ? 0.6 : 1,
      }}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
        strokeLinejoin="round">
        <polyline points="23 4 23 10 17 10"/>
        <polyline points="1 20 1 14 7 14"/>
        <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36
          A9 9 0 0 0 20.49 15"/>
      </svg>
      {(channelLoading || insightsLoading) ? 'Refreshing...' : 'Refresh'}
    </button>
  );

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'San Francisco', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif",
      WebkitFontSmoothing: 'antialiased',
      color: '#303030',
      background: '#F1F1F1',
      minHeight: '100vh',
    }}>

      {/* HEADER */}
      <div style={{
        position: 'relative',
        padding: '20px 20px 4px',
        display: 'flex',
        flexDirection: isMobileView ? 'column' : 'row',
        justifyContent: 'space-between',
        alignItems: isMobileView ? 'flex-start' : 'center',
        // phase 76: the controls move below the title as one row instead of Refresh wrapping on its own
        flexWrap: 'wrap',
        gap: isMobileView ? 10 : '12px 16px',
      }}>
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          <button type="button" onClick={() => navigate('/admin/dashboard')} style={{ background: 'none', border: 0, padding: 0, minHeight: 28, fontSize: 13, fontWeight: 550, color: '#005BD3', cursor: 'pointer', fontFamily: 'inherit' }}>← Dashboard</button>
          <h1 style={{ ...DS.pageTitle, lineHeight: '28px', letterSpacing: '-0.01em' }}>More details</h1>
          <p style={{ ...DS.pageSubtitle, marginTop: 2 }}>What was sent on each channel, who needs a message, ads and festivals · {showingLabel}</p>
        </div>
        <div data-testid="dash-controls" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: isMobileView ? 'wrap' : 'nowrap', flexShrink: 0 }}>
          <DateRangeFilter
            value={dateFilter}
            onChange={(key) => {
              setCustomRange({ from: null, to: null });
              setDateFilter(key);
              pushDateToUrl(key, null, null);
              setCalPopoverOpen(false);
            }}
            customLabel={customLabel}
            showAllTime={false}
          />
          {/* Custom range popover */}
          <div ref={calPopoverRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setCalPopoverOpen(o => !o)}
              style={{
                padding: '5px 12px',
                fontSize: 12,
                fontWeight: dateFilter === 'custom' ? 700 : 500,
                color: dateFilter === 'custom' ? DS.primary : '#4A4A4A',
                background: dateFilter === 'custom' ? DS.primaryLight : '#f3f4f6',
                border: `1px solid ${dateFilter === 'custom' ? DS.primary : '#e5e7eb'}`,
                borderRadius: 20,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              {dateFilter === 'custom' && customRange.from ? customLabel : 'Custom range'}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
                strokeLinejoin="round"
                style={{ transform: calPopoverOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </button>
            {calPopoverOpen && (
              <div style={{
                position: 'absolute',
                top: 'calc(100% + 8px)',
                right: 0,
                zIndex: 100,
                background: '#fff',
                border: '1px solid #e5e7eb',
                borderRadius: 12,
                boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                padding: 12,
                width: 300,
              }}>
                <SidebarCalendar
                  from={customRange.from}
                  to={customRange.to}
                  onRangeSelect={(f, t) => {
                    setCustomRange({ from: f, to: t });
                    if (dateFilter !== 'custom') setDateFilter('custom');
                    else setRefreshKey(k => k + 1);
                    pushDateToUrl('custom', f, t);
                    setCalPopoverOpen(false);
                  }}
                  onClear={() => {
                    setCustomRange({ from: null, to: null });
                    setDateFilter('7d');
                    pushDateToUrl('7d', null, null);
                    setCalPopoverOpen(false);
                  }}
                />
              </div>
            )}
          </div>
          {refreshButton}
        </div>
      </div>

      {/* Success toast */}
      {successMsg && (
        <div style={{
          position: 'fixed', top: 20, right: 20, zIndex: 9999,
          background: '#16a34a', color: '#fff',
          padding: '12px 20px', borderRadius: 10,
          fontSize: 13, fontWeight: 600,
          boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
          animation: 'fadeIn 0.3s ease',
        }}>
          {successMsg}
        </div>
      )}

      {/* CONTENT */}
      <div style={{
        display: 'flex',
        flexDirection: isNarrow ? 'column' : 'row',
        alignItems: 'flex-start',
        gap: 16,
        padding: '16px 20px',
      }}>

        {/* LEFT — main content */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>

          {/* MONEY EARNED — orders our messages brought back */}
          <MoneyCard shop={shop} />

          {/* FROM ADS — Phase 100: ad visitors, reachable, unlocked */}
          <AdVisitorsCard shop={shop} />

          {/* CHANNEL CARDS — Push / Email / WhatsApp */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: isNarrow ? '1fr' : `repeat(${showWhatsApp ? 3 : 2}, 1fr)`,
            gap: 12,
          }}>
            <ChannelCard
              channel="push"
              label="Push"
              sent={channelStats?.push?.sent ?? 0}
              pending={channelStats?.push?.pending ?? 0}
              types={channelStats?.push?.types ?? []}
              sentByOrigin={channelStats?.push?.sentByOrigin}
              loading={channelLoading}
              onDetails={() => setOpenChannel({ channel: 'push', status: 'sent' })}
            />
            <ChannelCard
              channel="email"
              label="Email"
              sent={channelStats?.email?.sent ?? 0}
              pending={channelStats?.email?.pending ?? 0}
              types={channelStats?.email?.types ?? []}
              sentByOrigin={channelStats?.email?.sentByOrigin}
              loading={channelLoading}
              onDetails={() => setOpenChannel({ channel: 'email', status: 'sent' })}
            />
            {showWhatsApp && (
              <ChannelCard
                channel="whatsapp"
                label="WhatsApp · you send"
                sent={channelStats?.whatsapp?.sent ?? 0}
                pending={channelStats?.whatsapp?.pending ?? 0}
                types={[
                  ...(channelStats?.whatsapp?.sentFollowup ? [{ type: 'followup', label: 'Follow-up', sent: channelStats.whatsapp.sentFollowup, pending: 0 }] : []),
                  ...(channelStats?.whatsapp?.sentOrder ? [{ type: 'order', label: 'Order msg', sent: channelStats.whatsapp.sentOrder, pending: 0 }] : []),
                ]}
                sentByOrigin={channelStats?.whatsapp?.sentByOrigin}
                loading={channelLoading}
                onDetails={() => setOpenChannel({ channel: 'whatsapp', status: 'pending' })}
              />
            )}
          </div>

          {/* Two-col: Do This Next | Recent Sends */}
          <div style={{ display: 'grid', gridTemplateColumns: isNarrow ? '1fr' : '1fr 1fr', gap: 12 }}>

            {/* Do This Next */}
            <div style={{ ...DS.card, marginBottom: 0 }}>
              <div style={DS.sectionLabel}>Do This Next</div>
              {todayLoading ? (
                [1, 2, 3].map(i => (
                  <div key={i} style={{ height: 40, background: '#f3f4f6', borderRadius: 6, marginBottom: 8 }} />
                ))
              ) : (() => {
                // Build row list: reminder first (if visible), then signals; cap at 3.
                const showReminder = festivalReminder && !(festivalReminder.state === 'photo_missing' && reminderSnoozed);
                const reminderRows = showReminder ? [{ _type: 'festival_reminder', ...festivalReminder }] : [];
                const signalRows = groupedSignals.map(s => ({ _type: 'signal', ...s }));
                const allRows = [...reminderRows, ...signalRows].slice(0, 3);

                if (allRows.length === 0) {
                  return <p style={{ fontSize: 12, color: '#8A8A8A', margin: 0 }}>No signals right now — check back later.</p>;
                }

                return allRows.map((row, idx, arr) => {
                  const sep = { borderBottom: idx < arr.length - 1 ? '1px solid #f9fafb' : 'none' };
                  if (row._type === 'festival_reminder') {
                    const r = row;
                    const f = r.festival;
                    const daysAway = f.daysAway;
                    const pillText = daysAway === 0 ? 'Starts today' : daysAway === 1 ? 'Starts tomorrow' : `Starts in ${daysAway} days`;

                    if (r.state === 'photo_missing') {
                      return (
                        <div key="festival-reminder" style={{
                          ...sep,
                          position: 'relative',
                          background: '#fffbeb',
                          border: '1px solid #fde68a',
                          borderRadius: 10,
                          padding: '14px 14px 14px 18px',
                          marginBottom: 8,
                          boxShadow: '0 4px 14px rgba(245,158,11,.12)',
                        }}>
                          <div style={{ position: 'absolute', left: 0, top: 12, bottom: 12, width: 4, borderRadius: '0 3px 3px 0', background: '#f59e0b' }} />
                          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                            <div style={{ width: 36, height: 36, borderRadius: 9, background: '#fef3c7', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#92400e" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>
                                <line x1="17" y1="5" x2="17" y2="11"/><line x1="14" y1="8" x2="20" y2="8"/>
                              </svg>
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontWeight: 600, fontSize: 14, color: '#303030', marginBottom: 4 }}>
                                Add your {f.name} offer photo
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a', borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }}>
                                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                                    <circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>
                                  </svg>
                                  {pillText}
                                </span>
                              </div>
                              <div style={{ fontSize: 12.5, color: '#92400e', opacity: 0.92, marginBottom: 10 }}>
                                {f.name} is coming up and your festival email has no offer photo yet. A clear photo makes the email much easier to notice in the inbox.
                              </div>
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  onClick={() => r.template
                                    ? navigate(`/admin/email-templates?template=${r.template.id}&focus=photo`)
                                    : navigate('/admin/email-templates')
                                  }
                                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#303030', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                                >
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
                                  </svg>
                                  Upload offer photo
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    try {
                                      const key = `ccf:emailReminder:${shop}:${f.date}`;
                                      localStorage.setItem(key, String(Date.now() + 24 * 60 * 60 * 1000));
                                    } catch (_) {}
                                    setReminderSnoozed(true);
                                  }}
                                  style={{ background: 'transparent', border: '1px solid #d97706', color: '#92400e', borderRadius: 8, padding: '7px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                                >
                                  Remind me later
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    if (r.state === 'ready') {
                      return (
                        <div key="festival-reminder" style={{
                          ...sep,
                          background: '#f0fdf4',
                          border: '1px solid #bbf7d0',
                          borderRadius: 10,
                          padding: '14px',
                          marginBottom: 8,
                        }}>
                          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                            <div style={{ width: 36, height: 36, borderRadius: 9, background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="20 6 9 17 4 12"/>
                              </svg>
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontWeight: 600, fontSize: 14, color: '#303030', marginBottom: 4 }}>
                                Your {f.name} email is ready
                                <span style={{ fontSize: 11, fontWeight: 600, background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0', borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }}>
                                  In {daysAway === 0 ? 'today' : daysAway === 1 ? '1 day' : `${daysAway} days`}
                                </span>
                              </div>
                              <div style={{ fontSize: 12.5, color: '#166534', marginBottom: 10 }}>
                                The offer photo is added. Review it once, then send it to your customers.
                              </div>
                              <button
                                type="button"
                                onClick={() => r.template
                                  ? navigate(`/admin/email-templates?template=${r.template.id}`)
                                  : navigate('/admin/email-templates')
                                }
                                style={{ background: '#16a34a', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                              >
                                Review and send
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    // setup
                    return (
                      <div key="festival-reminder" style={{
                        ...sep,
                        background: '#fff',
                        border: '1px solid #e5e7eb',
                        borderRadius: 10,
                        padding: '14px',
                        marginBottom: 8,
                      }}>
                        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                          <div style={{ width: 36, height: 36, borderRadius: 9, background: '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6b7280" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
                            </svg>
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 14, color: '#303030', marginBottom: 4 }}>
                              Set up your {f.name} email
                            </div>
                            <div style={{ fontSize: 12.5, color: '#616161', marginBottom: 10 }}>
                              Create a ready-made festival email with your brand colours, then add an offer photo.
                            </div>
                            <button
                              type="button"
                              onClick={() => navigate('/admin/email-templates')}
                              style={{ background: '#f3f4f6', color: '#4A4A4A', border: '1px solid #e5e7eb', borderRadius: 8, padding: '7px 14px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                            >
                              Open email templates
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  }

                  // Signal row
                  const sig = row;
                  return (
                    <div key={sig.type} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', ...sep }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#303030' }}>
                          {SIGNAL_LABELS[sig.type] || sig.type.replace(/_/g, ' ')}
                        </div>
                        <div style={{ fontSize: 11, color: '#8A8A8A', marginTop: 2 }}>
                          {sig.count} customer{sig.count !== 1 ? 's' : ''} · {sig.channel || 'push'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/admin/customers?signal=${sig.type}&from=${encodeURIComponent(kpiFrom)}&to=${encodeURIComponent(kpiTo)}`)}
                        style={{ flexShrink: 0, padding: '5px 12px', fontSize: 11, fontWeight: 600, color: DS.primary, background: DS.primaryLight, border: 'none', borderRadius: 8, cursor: 'pointer' }}
                      >
                        Reach them
                      </button>
                    </div>
                  );
                });
              })()}
            </div>

            {/* Recent Sends */}
            <div style={{ ...DS.card, marginBottom: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ ...DS.sectionLabel, marginBottom: 0 }}>Recent Sends</div>
                <a href="/admin/messages" style={{ fontSize: 11, color: '#616161', textDecoration: 'none' }}>All →</a>
              </div>
              {recentSendsLoading ? (
                [1, 2, 3, 4].map(i => (
                  <div key={i} style={{ height: 36, background: '#f3f4f6', borderRadius: 6, marginBottom: 8 }} />
                ))
              ) : recentSends.length === 0 ? (
                <p style={{ fontSize: 12, color: '#8A8A8A', margin: 0 }}>No sends recorded yet.</p>
              ) : (
                recentSends.map((send, idx, arr) => {
                  const dateStr = send.sentAt
                    ? new Date(send.sentAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                    : '—';
                  const rowStyle = { padding: '7px 0', borderBottom: idx < arr.length - 1 ? '1px solid #f9fafb' : 'none', display: 'flex', gap: 10, alignItems: 'flex-start' };
                  const titleStyle = { fontSize: 12, fontWeight: 600, color: '#303030', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
                  const subStyle = { fontSize: 10, color: '#8A8A8A', marginTop: 2 };
                  const rightStyle = { textAlign: 'right', flexShrink: 0 };

                  if (send.kind === 'festival') {
                    return (
                      <div key={send._id} style={rowStyle}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={titleStyle}>{send.title}</div>
                          <div style={subStyle}>{send.recipientCount} customers · push</div>
                        </div>
                        <div style={rightStyle}>
                          <div style={{ fontSize: 10, fontWeight: 600, color: '#16a34a' }}>sent</div>
                          <div style={{ fontSize: 10, color: '#d1d5db', marginTop: 1 }}>{dateStr}</div>
                        </div>
                      </div>
                    );
                  }

                  const outColor = (send.outcome === 'delivered' || send.outcome === 'clicked' || send.outcome === 'converted')
                    ? '#16a34a' : send.outcome === 'failed' ? '#dc2626' : '#8A8A8A';
                  return (
                    <div key={send._id} style={rowStyle}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={titleStyle}>{SIGNAL_LABELS[send.signalType] || send.signalType}</div>
                        <div style={subStyle}>{send.channel || 'push'}</div>
                      </div>
                      <div style={rightStyle}>
                        <div style={{ fontSize: 10, fontWeight: 600, color: outColor }}>{send.outcome || 'sent'}</div>
                        <div style={{ fontSize: 10, color: '#d1d5db', marginTop: 1 }}>{dateStr}</div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

          </div>

          {insightsError && (
            <div style={{ background: DS.dangerLight, border: '1px solid #fecaca', borderRadius: 10, padding: '10px 14px', fontSize: 12, color: '#b91c1c' }}>
              {insightsError}
            </div>
          )}
          {todayError && (
            <div style={{ background: DS.dangerLight, border: '1px solid #fecaca', borderRadius: 10, padding: '10px 14px', fontSize: 12, color: '#b91c1c' }}>
              {todayError}
            </div>
          )}






        </div>

        {/* RIGHT sidebar — Coming up + New subscribers */}
        {!isNarrow && (
          <div style={{
            width: 280,
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}>

            {/* Coming up card */}
            <div style={{ ...DS.card, padding: 0, overflow: 'hidden' }}>
              <div style={{
                padding: '12px 16px',
                borderBottom: '1px solid #f3f4f6',
                fontSize: 12,
                fontWeight: 600,
                color: '#303030',
              }}>
                Coming up
              </div>
              {upcomingFestivals.slice(0, 5).length === 0 ? (
                <div style={{ padding: '24px 16px', textAlign: 'center', color: '#8A8A8A', fontSize: 12 }}>
                  No upcoming festivals.
                </div>
              ) : (
                upcomingFestivals.slice(0, 5).map((f, idx, arr) => {
                  const urgent = f.diffDays <= 7;
                  const isLast = idx === arr.length - 1;
                  return (
                    <div
                      key={f.name}
                      onClick={() => openFestivalEditor(f)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '10px 16px',
                        borderBottom: isLast ? 'none' : '1px solid #f9fafb',
                        cursor: 'pointer',
                        transition: 'background 0.15s',
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = '#f9fafb'}
                      onMouseLeave={e => e.currentTarget.style.background = '#fff'}
                    >
                      {/* 44px thumbnail — use template photo if ready, else festival image */}
                      {(() => {
                        const useTemplatePic = festivalReminder &&
                          festivalReminder.state === 'ready' &&
                          festivalReminder.festival && festivalReminder.festival.name === f.name &&
                          festivalReminder.template && festivalReminder.template.imageUrl;
                        const src = useTemplatePic ? festivalReminder.template.imageUrl : f.imageUrl;
                        return (
                          <div style={{
                            width: 44,
                            height: 44,
                            borderRadius: 8,
                            background: '#f3f4f6',
                            flexShrink: 0,
                            overflow: 'hidden',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 20,
                          }}>
                            {src ? (
                              <>
                                <img
                                  src={src}
                                  alt=""
                                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                                  onError={e => {
                                    e.target.style.display = 'none';
                                    if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
                                  }}
                                />
                                <span style={{ display: 'none', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}>
                                  {f.emoji}
                                </span>
                              </>
                            ) : f.emoji}
                          </div>
                        );
                      })()}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: '#303030',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}>
                          {f.name}
                        </div>
                        <div style={{
                          fontSize: 11,
                          marginTop: 2,
                          color: urgent ? DS.warning : '#8A8A8A',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          flexWrap: 'wrap',
                        }}>
                          {urgent && (
                            <span style={{ width: 5, height: 5, borderRadius: '50%', background: DS.warning, display: 'inline-block', flexShrink: 0 }} />
                          )}
                          {formatRelativeDate(f.diffDays)}
                          {festivalReminder && festivalReminder.festival && festivalReminder.festival.name === f.name && (() => {
                            if (festivalReminder.state === 'photo_missing') {
                              return (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 600, background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a', borderRadius: 999, padding: '1px 6px', whiteSpace: 'nowrap' }}>
                                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                                  Photo missing
                                </span>
                              );
                            }
                            if (festivalReminder.state === 'ready') {
                              return (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 600, background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0', borderRadius: 999, padding: '1px 6px', whiteSpace: 'nowrap' }}>
                                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                                  Photo ready
                                </span>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* New subscribers card */}
            {newSubscribers.length > 0 && (
              <div style={{ ...DS.card, padding: 0, overflow: 'hidden' }}>
                <div style={{
                  padding: '12px 16px',
                  borderBottom: '1px solid #f3f4f6',
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#303030',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}>
                  New subscribers
                  <span style={{
                    background: '#dcfce7',
                    color: '#16a34a',
                    borderRadius: 20,
                    padding: '2px 8px',
                    fontSize: 11,
                    fontWeight: 600,
                  }}>
                    {newSubscribers.length}
                  </span>
                </div>
                {newSubscribers.slice(0, 3).map((sub, idx, arr) => (
                  <div
                    key={sub.profileId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderBottom: idx < arr.length - 1 ? '1px solid #f9fafb' : 'none',
                      gap: 10,
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: '#303030',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}>
                        {sub.email || 'Anonymous'}
                      </div>
                      <div style={{ fontSize: 11, color: '#8A8A8A', marginTop: 1 }}>
                        {sub.subscribedAt
                          ? new Date(sub.subscribedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                          : 'recently'}
                      </div>
                    </div>
                    <div style={{ flexShrink: 0 }}>
                      {sendResults[sub.profileId] ? (
                        <span style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: sendResults[sub.profileId].success ? '#10b981' : '#ef4444',
                        }}>
                          {sendResults[sub.profileId].msg}
                        </span>
                      ) : (
                        <button
                          onClick={() => sendNow(sub.profileId)}
                          disabled={sendingTo === sub.profileId}
                          style={{
                            padding: '5px 12px',
                            borderRadius: 6,
                            border: 'none',
                            cursor: sendingTo === sub.profileId ? 'not-allowed' : 'pointer',
                            background: sendingTo === sub.profileId ? '#e5e7eb' : DS.primary,
                            color: sendingTo === sub.profileId ? '#8A8A8A' : '#fff',
                            fontSize: 11,
                            fontWeight: 600,
                            opacity: sendingTo === sub.profileId ? 0.7 : 1,
                          }}
                        >
                          {sendingTo === sub.profileId ? 'Sending…' : 'Send'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

          </div>
        )}

      </div>

      {/* Notification Editor modal (Part C) — replaces the old compose
          modal entirely. See audits/dashboard-phase1-audit.txt for the
          /api/queue/festival URL-shape fix (the given spec's `/festival`
          path, with no :shopDomain segment, would have made every
          Approve/Add-to-Queue request fail with 403 under this backend's
          requireStoreOwner middleware, which requires and compares
          req.params.shopDomain — matched to this file's own established
          route pattern instead) and for the known, undone gap where
          POST /api/push/send-store does not yet forward imageUrl (Send
          Now already sends it; the endpoint itself silently drops it —
          left as-is since fixing it would mean editing
          backend/routes/push.js, outside this task's stated file scope). */}
      {showEditor && selectedFestival && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
          zIndex: 1000, display: 'flex', alignItems: 'center',
          justifyContent: 'center', padding: 20,
        }}
          onClick={e => { if (e.target === e.currentTarget) {
            setShowEditor(false);
            setEditorMobileImageUrl('');
            setEditorDesktopImageUrl('');
            setSendingNow(false);
          } }}
        >
          <div style={{
            background: '#fff', borderRadius: 16,
            width: '100%', maxWidth: 760,
            boxShadow: '0 8px 40px rgba(0,0,0,0.15)',
            display: 'flex', flexDirection: 'column',
            maxHeight: '90vh', overflow: 'hidden',
          }}>
            {/* Modal header */}
            <div style={{
              padding: '16px 20px', borderBottom: '1px solid #f3f4f6',
              display: 'flex', justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600,
                              color: '#303030' }}>
                  {selectedFestival.name} {editorChannel === 'email' ? 'Email' : 'Notification'}
                </div>
                <div style={{ fontSize: 12, color: '#8A8A8A', marginTop: 2 }}>
                  {editorChannel === 'email' ? 'Pick a template, then finish it in the email editor' : 'Edit and preview before sending'}
                </div>
              </div>
              <button onClick={() => {
                  setShowEditor(false);
                  setEditorMobileImageUrl('');
                  setEditorDesktopImageUrl('');
                  setSendingNow(false);
                }}
                style={{ background: 'none', border: 'none',
                         fontSize: 20, cursor: 'pointer', color: '#8A8A8A' }}>
                ✕
              </button>
            </div>

            {/* Modal body — editor + preview side by side */}
            <div style={{
              display: 'flex', flex: 1, minHeight: 0,
              flexDirection: isMobileView ? 'column' : 'row',
              overflowX: 'hidden', overflowY: isMobileView ? 'auto' : 'hidden',
            }}>
              {/* Left: Editor (on a phone: above the preview, one scroll for both) */}
              <div style={{
                flex: isMobileView ? 'none' : 1, minWidth: 0, padding: 20,
                overflowY: isMobileView ? 'visible' : 'auto',
                borderRight: isMobileView ? 'none' : '1px solid #f3f4f6',
              }}>
                {/* Festival visual header — image (or emoji fallback),
                    name, and date, so the merchant can confirm which
                    festival they're editing before scrolling further. */}
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  marginBottom: 20, paddingBottom: 16,
                  borderBottom: '1px solid #f3f4f6',
                }}>
                  <div style={{
                    width: 48, height: 48, borderRadius: '50%',
                    background: '#f3f4f6', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    fontSize: 22, flexShrink: 0, overflow: 'hidden',
                  }}>
                    {selectedFestival.imageUrl ? (
                      <>
                        <img
                          src={selectedFestival.imageUrl}
                          alt=""
                          style={{
                            width: '100%', height: '100%',
                            borderRadius: '50%', objectFit: 'cover',
                          }}
                          onError={e => {
                            e.target.style.display = 'none';
                            if (e.target.nextSibling) {
                              e.target.nextSibling.style.display = 'flex';
                            }
                          }}
                        />
                        <span style={{
                          display: 'none', alignItems: 'center',
                          justifyContent: 'center', width: '100%', height: '100%',
                        }}>
                          <LineIcon name="gifts" size={22} />
                        </span>
                      </>
                    ) : (
                      <LineIcon name="gifts" size={22} />
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 600, color: '#303030' }}>
                      {selectedFestival.name}
                    </div>
                    <div style={{ fontSize: 12, color: '#8A8A8A', marginTop: 2 }}>
                      {formatFestivalDate(selectedFestival.date)}
                    </div>
                  </div>
                </div>

                <div style={{ marginBottom: 16 }}>
                  <div id="fest-channel" style={{ fontSize: 13, fontWeight: 650, color: '#303030', marginBottom: 8 }}>How do you want to send it?</div>
                  <div role="group" aria-labelledby="fest-channel" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 10, background: '#F1F1F1' }}>
                    {[['push', 'bell', 'Push notification'], ['email', 'mail', 'Email']].map(([key, icon, label]) => {
                      const on = editorChannel === key;
                      return (
                        <button key={key} type="button" aria-pressed={on} onClick={() => setEditorChannel(key)}
                          style={{
                            flex: 1, minHeight: 36, borderRadius: 8, border: 0, cursor: 'pointer', fontFamily: 'inherit',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 13, fontWeight: 600,
                            background: on ? '#303030' : 'transparent', color: on ? '#fff' : '#4A4A4A',
                          }}>
                          <LineIcon name={icon} size={16} /> {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <FestivalMessagePicker
                  festival={selectedFestival}
                  kind={editorKind}
                  onKind={pickEditorKind}
                  offer={editorOffer.offer}
                  code={editorOffer.code}
                  onOffer={changeEditorOffer}
                />

                {editorChannel === 'email' ? (
                  <FestivalEmailPicker
                    festival={selectedFestival}
                    kind={editorKind}
                    offer={editorOffer.offer}
                    code={editorOffer.code}
                    shop={shop}
                    onOpen={openFestivalEmail}
                  />
                ) : (<>
                {/* Title */}
                <div style={{ marginBottom: 16 }}>
                  <label htmlFor="fest-title" style={{ fontSize: 12, fontWeight: 600,
                                  color: '#4A4A4A', display: 'block',
                                  marginBottom: 6 }}>
                    Notification Title
                  </label>
                  <input
                    id="fest-title"
                    type="text"
                    placeholder="e.g. Best wishes from our store"
                    value={editorTitle}
                    onChange={e => setEditorTitle(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px',
                             borderRadius: 8, border: '1px solid #e5e7eb',
                             fontSize: 13, boxSizing: 'border-box' }}
                  />
                </div>

                {/* Body */}
                <div style={{ marginBottom: 16 }}>
                  <label style={{ fontSize: 12, fontWeight: 600,
                                  color: '#4A4A4A', display: 'block',
                                  marginBottom: 6 }}>
                    Message
                  </label>
                  <textarea
                    id="fest-body"
                    aria-label="Message"
                    placeholder="Write your message"
                    value={editorBody}
                    onChange={e => setEditorBody(e.target.value)}
                    rows={4}
                    style={{ width: '100%', padding: '8px 12px',
                             borderRadius: 8, border: '1px solid #e5e7eb',
                             fontSize: 13, resize: 'vertical',
                             fontFamily: 'inherit', boxSizing: 'border-box' }}
                  />
                </div>

                {/* Where the notification click-through goes — home page
                    or a specific product. Reordered ImageUploadPair to
                    sit after this (was directly after Title/Body before
                    this task) so both editors now share the same field
                    order: Title, Body, ProductPicker, ImageUploadPair,
                    Scheduled date — matching QueueScreen's edit modal. */}
                <ProductPicker
                  shop={shop}
                  value={{
                    targetType: editorTargetType,
                    productId: editorProductId,
                    productHandle: editorProductHandle,
                    productTitle: editorProductTitle,
                  }}
                  onChange={(next) => {
                    setEditorTargetType(next.targetType);
                    setEditorProductId(next.productId);
                    setEditorProductHandle(next.productHandle);
                    setEditorProductTitle(next.productTitle);
                  }}
                />

                {/* Mobile Image + Desktop Image — shared widget, see
                    frontend/app/admin/components/ImageUploadPair.jsx.
                    See audits/horizontal-upload-audit.txt (was
                    audits/separate-images-audit.txt, stacked). */}
                <div style={{ marginBottom: 16 }}>
                  <ImageUploadPair
                    mobileImageUrl={editorMobileImageUrl}
                    desktopImageUrl={editorDesktopImageUrl}
                    onMobileChange={setEditorMobileImageUrl}
                    onDesktopChange={setEditorDesktopImageUrl}
                  />
                </div>

                {/* Scheduled date — entered and displayed in the STORE's
                    timezone (never UTC, never the browser's local zone).
                    See formatLocalDateTimeInput in QuietHoursWarning.jsx. */}
                <div style={{ marginBottom: 20 }}>
                  <label style={{ fontSize: 12, fontWeight: 600,
                                  color: '#4A4A4A', display: 'block',
                                  marginBottom: 6 }}>
                    Schedule Date & Time ({quietSettings.timezone || 'Asia/Kolkata'})
                  </label>
                  <input
                    type="datetime-local"
                    value={formatLocalDateTimeInput(editorDate, quietSettings.timezone)}
                    onChange={e => setEditorDate(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px',
                             borderRadius: 8, border: '1px solid #e5e7eb',
                             fontSize: 13, boxSizing: 'border-box' }}
                  />
                  <QuietHoursWarning value={editorDate} settings={quietSettings} />
                </div>

                {/* Multi-date scheduling — shared with QueueScreen.jsx's
                    edit modal, see frontend/app/admin/components/
                    MultiDateScheduler.jsx. Remounts (via key) whenever a
                    different suggestion is opened, resetting its internal
                    state cleanly. */}
                <MultiDateScheduler
                  key={selectedFestival?.name || 'none'}
                  firstDate={editorDate}
                  timezone={quietSettings.timezone}
                  onDatesChange={setMultiDates}
                />

                {/* Action buttons */}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={async () => {
                      setSendingNow(true);
                      try {
                        const result = await apiSend('/api/push/send-store', 'POST', {
                          shop,
                          title: editorTitle,
                          body: editorBody,
                          mobileImageUrl: editorMobileImageUrl,
                          desktopImageUrl: editorDesktopImageUrl,
                          targetType: editorTargetType,
                          productHandle: editorProductHandle,
                        });
                        setShowEditor(false);
                        setSendingNow(false);
                        // Show success toast
                        setSuccessMsg('Notification sent successfully!');
                        setTimeout(() => setSuccessMsg(''), 3000);
                      } catch(e) {
                        setSendingNow(false);
                        showError('Failed to send notification');
                      }
                    }}
                    disabled={sendingNow || multiDateMode || editorEmpty}
                    title={multiDateMode ? 'Send Now is a single immediate send — turn off multi-date scheduling to use it' : undefined}
                    style={{
                      flex: 1, padding: '10px 0', borderRadius: 8,
                      border: 'none',
                      background: (sendingNow || multiDateMode || editorEmpty) ? '#8A8A8A' : '#303030',
                      color: '#fff', fontSize: 13, fontWeight: 600,
                      cursor: (sendingNow || multiDateMode || editorEmpty) ? 'not-allowed' : 'pointer',
                      opacity: (sendingNow || multiDateMode || editorEmpty) ? 0.5 : 1,
                      display: 'flex', alignItems: 'center',
                      justifyContent: 'center', gap: 6,
                    }}>
                    {sendingNow ? (
                      <>
                        <span style={{
                          width: 12, height: 12, border: '2px solid #fff',
                          borderTopColor: 'transparent', borderRadius: '50%',
                          display: 'inline-block',
                          animation: 'spin 0.8s linear infinite',
                        }} />
                        Sending...
                      </>
                    ) : 'Send Now'}
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        await apiSend(
                          `/api/queue/${encodeURIComponent(shop)}/festival`,
                          'POST',
                          {
                            title: editorTitle,
                            body: editorBody,
                            mobileImageUrl: editorMobileImageUrl,
                            desktopImageUrl: editorDesktopImageUrl,
                            scheduledAt: multiDateMode ? multiDates : editorDate,
                            festival: selectedFestival.name,
                            targetType: editorTargetType,
                            productId: editorProductId,
                            productHandle: editorProductHandle,
                            productTitle: editorProductTitle,
                            status: 'approved',
                          }
                        );
                        setQueuedFestivals(prev => [
                          ...prev,
                          { festival: selectedFestival.name, status: 'approved' },
                        ]);
                        setShowEditor(false);
                        setEditorMobileImageUrl('');
                        setEditorDesktopImageUrl('');
                        setSendingNow(false);
                        setSuccessMsg(
                          multiDateMode
                            ? `Added ${multiDates.length} notifications to the queue as approved!`
                            : 'Added to queue as approved!'
                        );
                        setTimeout(() => {
                          setSuccessMsg('');
                          navigate('/admin/queue');
                        }, 1200);
                      } catch(e) {
                        showError('Failed to approve');
                      }
                    }}
                    disabled={multiDateEmpty || editorEmpty}
                    style={{
                      flex: 1, padding: '10px 0', borderRadius: 8,
                      border: 'none',
                      background: (multiDateEmpty || editorEmpty) ? '#86efac' : '#16a34a',
                      color: '#fff', fontSize: 13, fontWeight: 600,
                      cursor: (multiDateEmpty || editorEmpty) ? 'not-allowed' : 'pointer',
                      opacity: (multiDateEmpty || editorEmpty) ? 0.6 : 1,
                    }}>
                    Approve
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        await apiSend(
                          `/api/queue/${encodeURIComponent(shop)}/festival`,
                          'POST',
                          {
                            title: editorTitle,
                            body: editorBody,
                            mobileImageUrl: editorMobileImageUrl,
                            desktopImageUrl: editorDesktopImageUrl,
                            scheduledAt: multiDateMode ? multiDates : editorDate,
                            festival: selectedFestival.name,
                            targetType: editorTargetType,
                            productId: editorProductId,
                            productHandle: editorProductHandle,
                            productTitle: editorProductTitle,
                            status: 'draft',
                          }
                        );
                        setQueuedFestivals(prev => [
                          ...prev,
                          { festival: selectedFestival.name, status: 'draft' },
                        ]);
                        setShowEditor(false);
                        setEditorMobileImageUrl('');
                        setEditorDesktopImageUrl('');
                        setSendingNow(false);
                        setSuccessMsg(
                          multiDateMode
                            ? `Added ${multiDates.length} notifications to the queue`
                            : 'Added to queue'
                        );
                        setTimeout(() => {
                          setSuccessMsg('');
                          navigate('/admin/queue');
                        }, 1200);
                      } catch(e) {
                        showError('Failed to save');
                      }
                    }}
                    disabled={multiDateEmpty || editorEmpty}
                    style={{
                      flex: 1, padding: '10px 0', borderRadius: 8,
                      border: '1px solid #e5e7eb', background: '#fff',
                      color: (multiDateEmpty || editorEmpty) ? '#d1d5db' : '#4A4A4A',
                      fontSize: 13, fontWeight: 600,
                      cursor: (multiDateEmpty || editorEmpty) ? 'not-allowed' : 'pointer',
                    }}>
                    Add to Queue
                  </button>
                </div>
                </>)}
              </div>

              {/* Right: Live Preview — compact phone frame + Mac desktop
                  toast, resized to fit the panel without cutting off.
                  See audits/preview-redesign-audit.txt. */}
              {editorChannel === 'push' && (
              <div data-testid="festival-preview" style={{
                width: isMobileView ? '100%' : 260,
                boxSizing: 'border-box',
                flexShrink: 0,
                padding: '14px 12px',
                background: '#f8fafc',
                borderLeft: '1px solid #e5e7eb',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
              }}>
                <div style={{ fontSize: 10, fontWeight: 600, color: '#94a3b8',
                              textTransform: 'uppercase', letterSpacing: '0.08em',
                              textAlign: 'center' }}>
                  Live Preview
                </div>

                {/* MOBILE PREVIEW */}
                <div>
                  <div style={{ fontSize: 10, fontWeight: 600, color: '#64748b',
                                textAlign: 'center', marginBottom: 6 }}>
                    <LineIcon name="mobile" size={13} /> Mobile
                  </div>
                  {/* Phone outer frame */}
                  <div style={{
                    width: 180, margin: '0 auto',
                    background: '#111', borderRadius: 24,
                    padding: '8px 5px',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
                  }}>
                    {/* Screen */}
                    <div style={{
                      background: '#f2f2f7',
                      borderRadius: 18,
                      overflow: 'hidden',
                    }}>
                      {/* Status bar */}
                      <div style={{
                        padding: '5px 10px 2px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        background: '#f2f2f7',
                      }}>
                        <span style={{ fontSize: 8, fontWeight: 600,
                                       color: '#111' }}>9:41</span>
                        <span style={{ fontSize: 8, color: '#111' }}>
                          <svg width="26" height="8" viewBox="0 0 26 8" fill="#111" aria-hidden="true"><rect x="0" y="5" width="1.6" height="3" rx=".5" /><rect x="2.6" y="3.4" width="1.6" height="4.6" rx=".5" /><rect x="5.2" y="1.7" width="1.6" height="6.3" rx=".5" /><rect x="7.8" y="0" width="1.6" height="8" rx=".5" /><rect x="13.4" y=".4" width="10.2" height="7.2" rx="2" fill="none" stroke="#111" strokeWidth=".8" /><rect x="14.8" y="1.8" width="7.4" height="4.4" rx="1" /><rect x="24.4" y="2.6" width="1.2" height="2.8" rx=".6" /></svg>
                        </span>
                      </div>
                      {/* Notification card */}
                      <div style={{
                        margin: '3px 5px 5px',
                        background: 'rgba(255,255,255,0.92)',
                        borderRadius: 10,
                        overflow: 'hidden',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
                      }}>
                        {/* App row */}
                        <div style={{
                          display: 'flex', alignItems: 'center',
                          gap: 5, padding: '6px 8px 3px',
                        }}>
                          <div style={{
                            width: 12, height: 12,
                            background: '#303030', borderRadius: 3,
                            flexShrink: 0,
                          }} />
                          <span style={{ fontSize: 8, fontWeight: 600,
                                         color: '#555', flex: 1 }}>
                            ShopiReachBoost AI
                          </span>
                          <span style={{ fontSize: 7, color: '#999' }}>now</span>
                        </div>
                        {/* Title + body + thumbnail */}
                        <div style={{
                          display: 'flex', gap: 6,
                          padding: '0 8px 6px',
                          alignItems: 'flex-start',
                        }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{
                              fontSize: 10, fontWeight: 600, color: '#111',
                              marginBottom: 2,
                              overflow: 'hidden', textOverflow: 'ellipsis',
                              overflowWrap: 'anywhere',
                            }}>
                              {editorTitle || 'Notification Title'}
                            </div>
                            <div style={{
                              fontSize: 8, color: '#555', lineHeight: 1.3,
                              display: '-webkit-box',
                              WebkitLineClamp: 4,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            }}>
                              {editorBody || 'Message preview...'}
                            </div>
                          </div>
                          {/* Thumbnail */}
                          <div style={{
                            width: 32, height: 32, borderRadius: 6,
                            overflow: 'hidden', flexShrink: 0,
                            background: '#F1F1F1',
                            display: 'flex', alignItems: 'center',
                            justifyContent: 'center',
                          }}>
                            {editorMobileImageUrl ? (
                              <img src={editorMobileImageUrl} alt=""
                                style={{ width: '100%', height: '100%',
                                         objectFit: 'cover' }}
                                onError={e => e.target.style.display = 'none'} />
                            ) : (
                              <LineIcon name="bell" size={16} />
                            )}
                          </div>
                        </div>
                        {/* Banner image when uploaded */}
                        {editorMobileImageUrl && (
                          <img src={editorMobileImageUrl} alt=""
                            style={{ width: '100%', height: 55,
                                     objectFit: 'cover', display: 'block' }}
                            onError={e => e.target.style.display = 'none'}
                          />
                        )}
                      </div>
                      {/* Home bar */}
                      <div style={{
                        height: 14, display: 'flex',
                        alignItems: 'center', justifyContent: 'center',
                        background: '#f2f2f7',
                      }}>
                        <div style={{ width: 40, height: 3,
                                      background: '#c7c7cc', borderRadius: 2 }} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* DESKTOP PREVIEW */}
                <div>
                  <div style={{ fontSize: 10, fontWeight: 600, color: '#64748b',
                                textAlign: 'center', marginBottom: 6 }}>
                    <LineIcon name="desktop" size={13} /> Desktop
                  </div>
                  {/* Mac desktop background */}
                  <div style={{
                    background: 'linear-gradient(135deg, #1e3a5f 0%, #0f2027 100%)',
                    borderRadius: 10, padding: 8, maxWidth: 220, margin: '0 auto',
                  }}>
                    {/* Notification toast */}
                    <div style={{
                      background: 'rgba(50,50,50,0.92)',
                      borderRadius: 10, overflow: 'hidden',
                      boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
                    }}>
                      {/* App header */}
                      <div style={{
                        display: 'flex', alignItems: 'center',
                        gap: 5, padding: '7px 8px 3px',
                      }}>
                        <div style={{ width: 12, height: 12,
                                      background: '#303030', borderRadius: 3,
                                      flexShrink: 0 }} />
                        <span style={{ fontSize: 8, fontWeight: 600,
                                       color: 'rgba(255,255,255,0.7)', flex: 1 }}>
                          ShopiReachBoost AI
                        </span>
                        <span style={{ fontSize: 7,
                                       color: 'rgba(255,255,255,0.4)' }}>now</span>
                      </div>
                      {/* Content */}
                      <div style={{
                        display: 'flex', gap: 6,
                        padding: '0 8px 8px', alignItems: 'flex-start',
                      }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{
                            fontSize: 10, fontWeight: 600, color: '#fff',
                            marginBottom: 2,
                            overflow: 'hidden', textOverflow: 'ellipsis',
                            overflowWrap: 'anywhere',
                          }}>
                            {editorTitle || 'Notification Title'}
                          </div>
                          <div style={{
                            fontSize: 8, color: 'rgba(255,255,255,0.65)',
                            lineHeight: 1.3,
                            display: '-webkit-box',
                            WebkitLineClamp: 4,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}>
                            {editorBody || 'Message preview here...'}
                          </div>
                        </div>
                        {/* Desktop thumbnail */}
                        <div style={{
                          width: 36, height: 36, borderRadius: 6,
                          overflow: 'hidden', flexShrink: 0,
                          background: 'rgba(255,255,255,0.15)',
                          display: 'flex', alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                          {editorDesktopImageUrl ? (
                            <img src={editorDesktopImageUrl} alt=""
                              style={{ width: '100%', height: '100%',
                                       objectFit: 'cover' }}
                              onError={e => e.target.style.display = 'none'} />
                          ) : (
                            <span style={{ color: '#fff', display: 'flex' }}><LineIcon name="bell" size={18} /></span>
                          )}
                        </div>
                      </div>
                    </div>
                    {/* Mac taskbar hint */}
                    <div style={{
                      display: 'flex', justifyContent: 'flex-end',
                      marginTop: 4, paddingRight: 2,
                    }}>
                      <div style={{ display: 'flex', gap: 3 }}>
                        {['#ff5f57','#febc2e','#28c840'].map(c => (
                          <div key={c} style={{ width: 6, height: 6,
                                                borderRadius: '50%',
                                                background: c }} />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: 9, color: '#94a3b8',
                              textAlign: 'center' }}>
                  Updates as you type
                </div>
              </div>
              )}
            </div>
          </div>
        </div>
      )}

      <PopupsShownPanel
        shop={shop}
        from={kpiFrom}
        to={kpiTo}
        open={popupsPanelOpen}
        onClose={() => setPopupsPanelOpen(false)}
      />

      {openChannel && (() => {
        const { from: drFrom, to: drTo } = dateFilter === 'custom'
          ? getCustomRange(customRange.from, customRange.to)
          : getDateRange(dateFilter);
        return (
          <ChannelDrawer
            shop={shop}
            channel={openChannel.channel}
            initialStatus={openChannel.status}
            onClose={() => setOpenChannel(null)}
            isMobileView={isMobileView}
            from={drFrom}
            to={drTo}
          />
        );
      })()}
    </div>
  );
}
