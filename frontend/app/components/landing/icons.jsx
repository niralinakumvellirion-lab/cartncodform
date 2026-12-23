// Small line-icon set for the marketing site: 24px grid, 1.5 stroke, round caps.
const PATHS = {
  cod: 'M3 7.5h18v10a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 17.5v-10zM3 7.5L5 4h14l2 3.5M12 11.5v4M9.5 13.5h5',
  prepaid: 'M3 6.5h18v11H3zM3 10h18M7 14.5h3',
  offer: 'M3.5 12.5l8-8h8v8l-8 8-8-8zM15.5 8.5h.01',
  progress: 'M4 17h16M4 17V7m5 10v-6m5 6V9m5 8V5',
  sticky: 'M6 3h12v18H6zM6 16h12M10 18.5h4',
  game: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v9l6.4 6.4M12 12l-6.4 6.4M12 12H3',
  size: 'M4 8l4-4 12 12-4 4L4 8zM8 8l1.5-1.5M11 11l1.5-1.5M14 14l1.5-1.5',
  review: 'M12 4l2.5 5 5.5.8-4 3.9.9 5.5L12 16.6 7.1 19.2l.9-5.5-4-3.9 5.5-.8L12 4z',
  reels: 'M7.5 3h9A1.5 1.5 0 0118 4.5v15a1.5 1.5 0 01-1.5 1.5h-9A1.5 1.5 0 016 19.5v-15A1.5 1.5 0 017.5 3zM10.3 9v6l4.4-3-4.4-3z',
  pin: 'M12 21s-7-6.2-7-11.3a7 7 0 0114 0C19 14.8 12 21 12 21zM12 12.2a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  stock: 'M4 7.5L12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  price: 'M4 6l6 6 4-4 6 6M20 10v4h-4',
  push: 'M6 15V10a6 6 0 1112 0v5l1.5 2h-15L6 15zM10 19.5a2 2 0 004 0',
  email: 'M3.5 6h17v12h-17zM3.5 6.5l8.5 6.5 8.5-6.5',
  brain: 'M5 12h3l2-5 4 10 2-5h3',
  profile: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20a7.5 7.5 0 0115 0',
  chart: 'M4 4v16h16M8 14l3-3 3 2 5-6',
  shield: 'M12 3l7.5 3v5.5c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6L12 3zM9 12l2 2 4-4',
  lock: 'M6.5 10.5h11v9h-11zM8.5 10.5V8a3.5 3.5 0 017 0v2.5M12 14v2.5',
  truck: 'M5.2 17H3V6.5h11V17H8.8M14 10.2h3.9l3.1 3.1V17h-1.9M15.5 17H14M5.2 17a1.8 1.8 0 103.6 0 1.8 1.8 0 10-3.6 0M15.5 17a1.8 1.8 0 103.6 0 1.8 1.8 0 10-3.6 0',
  tiers: 'M3 20h18M5 20v-5h4v5M10 20v-9h4v9M15 20V6h4v14',
  popup: 'M4 5h16v14H4zM8 9h8M8 12.5h8M10 16h4',
  bar: 'M3.5 9h17v6h-17zM13.5 9v6',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  external: 'M14 5h5v5M19 5l-8 8M17 14v5H5V7h5',
  spark: 'M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1L5 10.5l5.1-1.9L12 3.5zM18.5 15.5l.8 1.7 1.7.8-1.7.8-.8 1.7-.8-1.7-1.7-.8 1.7-.8.8-1.7z',
  apps: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
  close: 'M6 6l12 12M18 6L6 18',
};

export default function Icon({ name, className = 'h-5 w-5' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
