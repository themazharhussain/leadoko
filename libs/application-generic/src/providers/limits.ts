// Provider numbers, each with where it comes from. Never inline these elsewhere.

const SECOND_MS = 1000;
const DAY_MS = 86_400_000;

// outreach.md §7: a Domain Search for a company already searched in the last 90 days costs nothing.
export const DOMAIN_SEARCH_CACHE_DAYS = 90;
export const DOMAIN_SEARCH_CACHE_MS = DOMAIN_SEARCH_CACHE_DAYS * DAY_MS;
// outreach.md §12 rule 5: a check is not repeated within the refresh period either.
export const VERIFY_CACHE_DAYS = 90;
export const VERIFY_CACHE_MS = VERIFY_CACHE_DAYS * DAY_MS;
// outreach.md §7: one credit returns up to 10 people, so one search per company asks for all of them.
export const DOMAIN_SEARCH_PEOPLE_MAX = 10;
// Hunter's Discover page size (its maximum), so a slice is read 100 companies at a time.
export const DISCOVER_PAGE_SIZE = 100;
// Hunter Discover refuses an offset past this, so a slice is done at the latest there.
export const DISCOVER_OFFSET_MAX = 10_000;

// Hunter's documented limits: Discover 5/s and 50/min, Domain Search 15/s and 500/min. The lower pair is applied to
// every Hunter call, so one bucket keeps both endpoints within their limits.
export const HUNTER_RATE = { perSecond: 5, perMinute: 50 } as const;
// MillionVerifier documents no limit; a modest one keeps a bad morning from hammering it.
export const MILLIONVERIFIER_RATE = { perSecond: 5, perMinute: 200 } as const;
// Anthropic's limits are by tokens per minute; a request cap well under ours keeps a scoring burst polite.
export const CLAUDE_RATE = { perSecond: 5, perMinute: 100 } as const;
// Zapmail's documented limits (docs/rate-limiting.md): 5/s and 200/min overall; ours is half, shared by every engine.
export const ZAPMAIL_RATE = { perSecond: 2, perMinute: 100 } as const;
// Zapmail re-serves a mailbox's sign-in details at most 3 times a week, so they are read once and sealed.
export const ZAPMAIL_CREDENTIAL_READS_PER_WEEK = 3;
// A call that finds the bucket full waits up to this long for a slot before giving up to the job's retry.
export const RATE_WAIT_MAX_MS = 3 * SECOND_MS;
export const RATE_WAIT_STEP_MS = 200;

// How long one HTTP call to Hunter or MillionVerifier may take. MillionVerifier itself waits for the mail server, so
// its own timeout parameter is sent shorter than ours.
export const PROVIDER_TIMEOUT_MS = 30 * SECOND_MS;
export const VERIFY_SERVER_TIMEOUT_SECONDS = 20;

// One Claude answer for lead work: short JSON, so a small cap; thinking is off.
export const LEAD_AI_MAX_TOKENS = 1500;
export const LEAD_AI_TIMEOUT_MS = 30 * SECOND_MS;
export const LEAD_AI_MAX_RETRIES = 1;
