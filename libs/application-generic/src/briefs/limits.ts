// Lead finding numbers, each with the doc section they come from. Never inline these elsewhere.

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

// outreach.md §4: a brief becomes 40 to 100 slices.
export const SLICES_MIN = 40;
export const SLICES_MAX = 100;
// outreach.md §5: the waiting list is filled whenever it drops below 3 times the daily need.
export const WAITLIST_DEPTH_DAYS = 3;
// A brief with no ready inbox yet still gets a small list ready, so the first morning is not empty.
export const WAITLIST_MIN_TARGET = 10;
// Pages one fill job reads before handing back, so one brief never hogs the worker.
export const FILL_PAGES_PER_RUN = 3;
// outreach.md §5: nothing new for 3 days in a row → "widen your brief?".
export const WIDEN_AFTER_DAYS = 3;
export const WIDEN_AFTER_MS = WIDEN_AFTER_DAYS * DAY_MS;
// A company added while the AI was unavailable waits with this score until scored (outreach.md §10).
export const UNSCORED_SCORE = 50;
// A company scored under this is not the kind of business the brief describes (a booking site among hotels, a
// trade body among shops) and is never emailed (decided 6 Nov 2026). Unscored companies (50) wait until scored.
export const MIN_FIT_SCORE = 60;
export const UNSCORED_REASON = 'Not scored yet: added while our scoring was unavailable.';

// outreach.md §6: the morning pick runs at 08:00 in the workspace's timezone, on working days.
export const MORNING_HOUR = 8;
// The scheduler looks for due mornings and short waiting lists this often.
export const LEAD_SCHEDULE_EVERY_MS = 15 * MINUTE_MS;
// outreach.md §6: at most one new person per company per day; §7 and §9: up to 10 people per search.
export const PEOPLE_PER_COMPANY_PER_DAY = 1;
export const PEOPLE_TRIED_PER_COMPANY_MAX = 10;
// outreach.md §7: never the same person from two customers within 90 days.
export const CONTACT_LOCK_DAYS = 90;
export const CONTACT_LOCK_MS = CONTACT_LOCK_DAYS * DAY_MS;

// outreach.md §8: a daily cap on company searches, so a mistake cannot spend a month of Hunter credits in one morning.
export const DAILY_SEARCH_CAP = 150;

// Review-first (the customer ticks people before they are emailed) is off, decided 3 Nov 2026: the tick list has no
// place in the app yet, so a waiting pick would never be seen. Every brief runs automatically; the schema keeps the
// mode fields for when it comes back.
export const REVIEW_FIRST_ON = false;
