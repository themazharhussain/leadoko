// Sending numbers, each with the doc section it comes from. Never inline these elsewhere.

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

// warmup.md §6 "after 5 failed attempts, skip that lead"; CLAUDE.md Send Outcome Loop "retried, up to 5 attempts".
export const SEND_MAX_ATTEMPTS = 5;
// The first retry waits this long and each later one twice as long (30 s, 1 m, 2 m, 4 m), riding out a provider blip.
export const SEND_RETRY_BACKOFF_MS = 30 * SECOND_MS;
// docs/sending.md, Sender: emails one sender process handles at once, each from a different mailbox lease.
export const SENDER_CONCURRENCY = 8;

// docs/sending.md, Timeouts: how long one provider call may take before we stop waiting for it.
export const SMTP_CONNECT_TIMEOUT_MS = 15 * SECOND_MS;
export const SMTP_SOCKET_TIMEOUT_MS = 60 * SECOND_MS;
export const HTTP_CALL_TIMEOUT_MS = 30 * SECOND_MS;

// docs/sending.md, Lease: comfortably longer than one whole send, so the lease never lapses mid-call.
export const SEND_LEASE_TTL_MS = 5 * MINUTE_MS;
// A server or provider that says "slow down" (SMTP 421 or 454, HTTP 429) gets no email from that mailbox for this long;
// waiting emails are held, not failed. Knocking again straight away is what gets an account blocked.
export const SEND_COOL_DOWN_MS = 20 * MINUTE_MS;

// docs/sending.md, Reclaimer. A send still in flight after this crashed mid-call: it may have gone, so it becomes
// ambiguous. Far above the longest possible call (connect + socket timeouts) so a slow send is never reclaimed.
export const SENDING_STUCK_AFTER_MS = 15 * MINUTE_MS;
// A reservation no job finished within this was never sent (the job's retries ran out), so it is skipped.
export const RESERVATION_EXPIRES_AFTER_MS = 6 * HOUR_MS;
export const RECLAIM_EVERY_MS = 5 * MINUTE_MS;

// docs/sending.md, Errors: the provider's own words are kept for us, bounded so one reply cannot bloat a record.
export const SERVER_TEXT_MAX_CHARS = 500;
// Old send errors delete themselves; they only help while someone is looking into a recent problem.
export const MAILBOX_ERROR_KEEP_DAYS = 90;

// docs/sending.md, Microsoft tokens. One renewal of a mailbox's Microsoft sign-in at a time, across every engine.
// How long one call to Microsoft's token service may take before we give up on it.
export const MICROSOFT_TOKEN_TIMEOUT_MS = 10 * SECOND_MS;
// The renewal lock outlives the worst case it guards: two token calls (the second-chance retry) plus the saves.
export const MICROSOFT_REFRESH_LOCK_TTL_MS = 30 * SECOND_MS;
// A job that finds the lock taken waits this long for the holder's token, checking every poll, then retries later.
export const MICROSOFT_REFRESH_WAIT_MS = 15 * SECOND_MS;
export const MICROSOFT_REFRESH_POLL_MS = 250;
// A cached access token is dropped this long before Microsoft's expiry, so no call starts with one about to lapse.
export const MICROSOFT_TOKEN_EXPIRY_MARGIN_MS = 5 * MINUTE_MS;
// Storing a rotated refresh token is tried this many times, this far apart, before the renewal is given up.
export const MICROSOFT_SECRET_SAVE_ATTEMPTS = 3;
export const MICROSOFT_SECRET_SAVE_RETRY_MS = 200;

// ── Readiness and cold sending (docs/warmup-patterns.md, Readiness and cold sending). Ready from the first day of
// warm-up once the domain's records pass and the inbox is healthy (readiness.ts); campaigns then start slow and climb.
// Decided 5 Nov 2026: no fixed wait, the ramp and the brakes keep a new inbox safe.
// Campaign emails on the first ready day, and how many more each day after, up to the daily limit below.
export const COLD_RAMP_START = 5;
export const COLD_RAMP_STEP = 5;
// Cold (campaign) emails a ready mailbox sends a day: 30, then 40 once it has been ready and healthy for 3 months.
// Volume grows by adding mailboxes, never by pushing one harder (CLAUDE.md, Sending Safety).
export const COLD_DAILY_LIMIT = 30;
export const COLD_DAILY_LIMIT_MATURE = 40;
export const COLD_MATURE_DAYS = 90;
// warmup.md §6 "then up to 5 new first emails": whatever the limit allows, never more new people than this a day.
export const COLD_NEW_FIRST_EMAILS_MAX = 5;
// warmup.md §6 "Follow-ups in the same thread on day 3, 5 and 7": days after the intro, one entry per follow-up.
export const FOLLOW_UP_OFFSET_DAYS = [3, 5, 7] as const;
export const FOLLOW_UPS_PER_LEAD = FOLLOW_UP_OFFSET_DAYS.length;
// warmup.md §6 "send weekdays 08:00–18:00 (lead's timezone if known), spread through the day with random gaps";
// docs/followup-rules.md, Timing "at least 10 minutes between two sends from one mailbox".
export const CAMPAIGN_HOURS_START = 8;
export const CAMPAIGN_HOURS_END = 18;
// Monday to Friday as JavaScript weekdays (0 is Sunday). A campaign's own send days may only leave some of these out.
export const CAMPAIGN_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5];
export const COLD_GAP_MIN_MS = 10 * MINUTE_MS;
export const COLD_GAP_MAX_MS = 25 * MINUTE_MS;
// A send moved to "the next working morning" lands somewhere in the first half hour, not on the stroke of eight.
export const COLD_MORNING_JITTER_MS = 30 * MINUTE_MS;
// How often the planner looks for due campaign work; a tick plans only the slots left in today's window.
export const CAMPAIGN_PLAN_EVERY_MS = 15 * MINUTE_MS;
// One more than the reservation allows, as mailbox.send: an attempt refused for the lease or put back for firing
// early does not use up a send attempt.
export const CAMPAIGN_SEND_ATTEMPTS = SEND_MAX_ATTEMPTS + 1;

// ── Open tracking (warmup.md §9), for the campaign module once built. Off by default and per campaign
// (decided 2 Nov 2026): a pixel is one more thing a filter can hold against a first email.
export const CAMPAIGN_OPEN_TRACKING_DEFAULT = false;
// Machine activity is labelled, never counted as a person: an open within 60 s of sending, a click within 30 s, or
// several links clicked within 5 s (security scanners, Apple Mail Privacy Protection).
export const OPEN_KINDS = ['person', 'auto'] as const;
export type OpenKind = (typeof OPEN_KINDS)[number];
export const OPEN_AUTO_WITHIN_MS = 60 * SECOND_MS;
// The open pixel: a person's mail client fetches it a few times; hundreds from one address is a scanner or a flood.
export const OPEN_PIXEL_MAX_PER_WINDOW = 120;
export const OPEN_PIXEL_WINDOW_SECONDS = 15 * 60;
export const CLICK_AUTO_WITHIN_MS = 30 * SECOND_MS;
export const MULTI_CLICK_AUTO_WITHIN_MS = 5 * SECOND_MS;

// ── Email versions (docs/campaigns.md, Versions). Each email can have up to three wordings, A, B and C. New people
// are shared evenly until every version has gone to this many; then each new person gets the best reply rate.
export const EMAIL_VERSIONS_MAX = 3;
export const VERSION_TRIAL_PEOPLE = 50;
