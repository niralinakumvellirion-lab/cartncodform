/** Festivals in the next 60 days, soonest first (Dashboard and More details). */
export function getUpcomingFestivals(festivals, count) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return festivals
    .map(f => {
      // Parse as LOCAL midnight (not UTC) so diffDays doesn't shift by a
      // day in timezones behind UTC — new Date('YYYY-MM-DD') parses as
      // UTC midnight, which used to be diffed against local-midnight today.
      const parts = f.date.split('-');
      const fDate = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      const diffMs = fDate - today;
      const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
      return { ...f, diffDays, fDate };
    })
    .filter(f => f.diffDays >= 0 && f.diffDays <= 60)
    .sort((a, b) => a.diffDays - b.diffDays)
    .slice(0, count);
}
