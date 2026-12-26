// Days and times of the Queue. A day is 'YYYY-MM-DD' in the store's time zone, so a message stands on the day it goes
// out for the seller, wherever the browser is.
const DEFAULT_TZ = 'Asia/Kolkata';
const pad = (n) => String(n).padStart(2, '0');

/** The day of an instant in the store's time zone. The browser's own day when the zone can't be used. */
export function dayOf(date, tz) {
  const d = new Date(date);
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || DEFAULT_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
}

/** "10:30 am" in the store's time zone. */
export function timeOf(date, tz) {
  const how = { hour: 'numeric', minute: '2-digit', hour12: true };
  try {
    return new Intl.DateTimeFormat('en-IN', { ...how, timeZone: tz || DEFAULT_TZ }).format(new Date(date));
  } catch {
    return new Date(date).toLocaleTimeString('en-IN', how);
  }
}

/** A day as a local date at midnight, for its weekday and its name. */
export function dateOf(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** 'YYYY-MM-DD' plus n days (calendar maths in UTC, so time zones cannot shift the day). */
export function addDaysStr(dateStr, n) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export const longDay = (day) => dateOf(day).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDay = (day) => dateOf(day).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

/** "Today", "Tomorrow", "In 6 days", "3 days ago". */
export function farOff(day, today) {
  const n = Math.round((dateOf(day) - dateOf(today)) / 864e5);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return n > 0 ? `In ${n} days` : `${-n} days ago`;
}

/** Items by day, the earliest first. [{ day, items }] */
export function byDay(items, tz) {
  const days = new Map();
  [...items].sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt)).forEach((item) => {
    const day = dayOf(item.scheduledAt, tz);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(item);
  });
  return [...days].map(([day, list]) => ({ day, items: list }));
}

/** The first festival on or after today (calendar dates are YYYY-MM-DD…); null when none. */
export function nextFestival(festivals, todayStr) {
  return (festivals || [])
    .filter((f) => f && f.name && typeof f.date === 'string' && f.date.slice(0, 10) >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}

/** The weeks a month is drawn with: whole weeks from Sunday, the days of the months around it included. */
export function daysShown(month) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const count = Math.ceil((first.getDay() + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7) * 7;
  const start = `${first.getFullYear()}-${pad(first.getMonth() + 1)}-01`;
  return Array.from({ length: count }, (_, i) => addDaysStr(start, i - first.getDay()));
}

/** Said beside a time only when the seller's computer has another time than the store. */
export function zoneNote(tz) {
  const zone = tz || DEFAULT_TZ;
  const now = new Date();
  const how = { dateStyle: 'short', timeStyle: 'short' };
  try {
    return now.toLocaleString('en-IN', how) === now.toLocaleString('en-IN', { ...how, timeZone: zone }) ? '' : `In your store’s time zone, ${zone}`;
  } catch {
    return '';
  }
}
