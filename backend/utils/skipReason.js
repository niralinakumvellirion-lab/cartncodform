'use strict';

/** Phase 158 — why the poller skipped a message (ScheduledJob.error) in the seller's words, '' when not known. */
const WORDS = {
  store_suspended: 'app is paused',
  no_active_plan: 'no active plan',
  plan_limit: 'monthly limit reached',
  'Frequency cap reached (3/24h)': 'already got 3 today', // rows from before phase 184
  daily_limit: 'already had the most for a day',
  weekly_limit: 'already had the most for a week',
  switched_off: 'this message is switched off',
  profile_suppressed: 'customer opted out',
  push_consent_withdrawn: 'push turned off',
  no_push_token: 'no device for push',
  no_live_device: 'no device for push',
  'No email address on profile': 'no email address',
  'No customer email for this cart': 'no email for this cart',
};

function skipReason(error) {
  return Object.prototype.hasOwnProperty.call(WORDS, error) ? WORDS[error] : '';
}

module.exports = { skipReason };
