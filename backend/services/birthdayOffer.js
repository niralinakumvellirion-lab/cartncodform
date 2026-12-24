/**
 * The birthday gift: when it goes out, and the job that sends it.
 *
 * The nightly sweep in server.js looks for birthdays exactly `leadDays` from today. A shopper who tells us their
 * birthday when it is already closer than that would be missed, although the box says "Your gift will arrive before
 * your birthday", so scheduleBirthdayIfSoon() takes care of them as soon as they save it.
 */
const { resolveTz, zonedParts, zonedTimeToUtc, resolveQuietWindow, isQuietHour } = require('../utils/timezone');
const { hasActivePlan } = require('../utils/planAccess');
const { PLAN_FIELDS } = require('../utils/plans');
const Store = require('../models/Store');
const AutomationConfig = require('../models/AutomationConfig');
const ScheduledJob = require('../models/ScheduledJob');

const DAY_MS = 24 * 60 * 60 * 1000;
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** The next 9 am in the store's timezone, moved out of its quiet hours. */
function birthdayRunAt(tz, quietStart, quietEnd, now = new Date()) {
  const resolved = resolveTz(tz);
  const cur = zonedParts(now, resolved);
  const TARGET = 9;
  let h = TARGET;
  if (isQuietHour(h, quietStart, quietEnd)) {
    for (let i = 1; i <= 24; i++) {
      const next = (TARGET + i) % 24;
      if (!isQuietHour(next, quietStart, quietEnd)) { h = next; break; }
    }
  }
  let runAt = zonedTimeToUtc(cur.y, cur.mo, cur.d, h, 0, resolved);
  if (runAt.getTime() <= now.getTime()) {
    const t = new Date(Date.UTC(cur.y, cur.mo - 1, cur.d + 1));
    runAt = zonedTimeToUtc(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), h, 0, resolved);
  }
  return runAt;
}

/** Whole days from today (store time) to the next birthday; 0 = today. 29 Feb counts as 28 Feb in other years. */
function daysUntilBirthday(month, day, tz, now = new Date()) {
  const cur = zonedParts(now, resolveTz(tz));
  const today = Date.UTC(cur.y, cur.mo - 1, cur.d);
  const inYear = (y) => Date.UTC(y, month - 1, month === 2 && day === 29 && !isLeap(y) ? 28 : day);
  const next = inYear(cur.y) >= today ? inYear(cur.y) : inYear(cur.y + 1);
  return Math.round((next - today) / DAY_MS);
}

/** Email first (a birthday is personal), else push. null = we have no way to reach them. */
function birthdayChannel(profile) {
  const c = (profile && profile.channels) || {};
  if (c.email && c.email.address) return 'email';
  if (c.push && c.push.subscribed) return 'push';
  return null;
}

/** Queue one gift. false when one is already waiting (unique index) or there is no channel. */
async function createBirthdayJob(shop, profile, runAt) {
  const channel = birthdayChannel(profile);
  if (!channel) return false;
  try {
    await ScheduledJob.create({
      shopDomain: shop, profileId: profile._id, signalType: 'birthday', channel, reason: 'birthday sweep',
      payload: { title: '', body: '' }, status: 'pending', runAt, origin: 'automated',
    });
    return true;
  } catch (err) {
    if (err && err.code === 11000) return false;
    throw err;
  }
}

/** Called when a shopper saves their birthday. Never throws: saving the birthday must not fail because of it. */
async function scheduleBirthdayIfSoon(shop, profile, config, now = new Date()) {
  try {
    const gift = config && config.birthdayDiscount;
    const b = profile && profile.birthday;
    if (!gift || !gift.enabled || !b || !b.month || !b.day || profile.suppressed) return false;
    const store = await Store.findOne({ shopDomain: shop })
      .select(`shopDomain timezone quietHours suspended subscriptionStatus ${PLAN_FIELDS}`).lean();
    if (!store || store.suspended || !hasActivePlan(store)) return false;
    const auto = await AutomationConfig.findOne({ shopDomain: shop }, 'enabled').lean();
    if (auto && auto.enabled === false) return false;

    const tz = store.timezone || 'Asia/Kolkata';
    const leadDays = gift.leadDays != null ? gift.leadDays : 3;
    const days = daysUntilBirthday(b.month, b.day, tz, now);
    if (days > leadDays) return false; // the nightly sweep will find it
    if (b.lastOfferYear === zonedParts(now, resolveTz(tz)).y) return false; // one gift a year

    const { start, end } = resolveQuietWindow(store.quietHours);
    // Today is the birthday: send now (the poller itself waits out quiet hours). Otherwise the next 9 am.
    return await createBirthdayJob(shop, profile, days === 0 ? now : birthdayRunAt(tz, start, end, now));
  } catch (err) {
    console.error('[birthday] schedule error:', err.message);
    return false;
  }
}

module.exports = { birthdayRunAt, daysUntilBirthday, birthdayChannel, createBirthdayJob, scheduleBirthdayIfSoon };
