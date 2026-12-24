/** Phase 162: the line icons of the festival popup (24 grid, takes the text colour). Decorative: the label sits beside it. */
const PATHS = {
  wishes: <path d="M12 20.5s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.9c0 5.4-7.5 10-7.5 10z" />,
  offer: <><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3.5 13.5V3.5h10l7.1 7.1a2 2 0 0 1 0 2.8z" /><circle cx="8" cy="8" r="1.3" /></>,
  gifts: <><rect x="3.5" y="8" width="17" height="4.5" rx="1" /><path d="M5 12.5v8h14v-8M12 8v12.5M12 8S11 3.5 8.3 3.5a2.2 2.2 0 0 0 0 4.5H12zm0 0s1-4.5 3.7-4.5a2.2 2.2 0 0 1 0 4.5H12z" /></>,
  collection: <><path d="M5.5 7.5h13l1 13h-15z" /><path d="M8.5 10V7a3.5 3.5 0 0 1 7 0v3" /></>,
  thanks: <><circle cx="12" cy="12" r="8.5" /><path d="M8.5 14a4.2 4.2 0 0 0 7 0M9 9.5v.1M15 9.5v.1" /></>,
  own: <><path d="M4 20l1-4.5L16.5 4a1.8 1.8 0 0 1 2.5 0l1 1a1.8 1.8 0 0 1 0 2.5L8.5 19z" /><path d="M14.5 6l3.5 3.5" /></>,
  mobile: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>,
  desktop: <><rect x="3" y="4" width="18" height="12.5" rx="2" /><path d="M9 20.5h6M12 16.5v4" /></>,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3.5 7l8.5 6.5L20.5 7" /></>,
  size: <><path d="M4 9V4h5M20 15v5h-5M4 4l6.5 6.5M20 20l-6.5-6.5" /></>,
};

export default function LineIcon({ name, size = 18 }) {
  return (
    <svg data-icon={name} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'inline-block', flexShrink: 0, verticalAlign: '-0.2em' }}>
      {PATHS[name]}
    </svg>
  );
}
