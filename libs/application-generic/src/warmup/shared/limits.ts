// Seed action numbers (what a seed does with a warm-up email it received), each with the doc section it comes from.
// Never inline these elsewhere.

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

// warmup.md §4 "What a seed inbox does". Every email is filed, most spam is rescued, and reading, marking important and starring vary by
// email and by mailbox, so the pool never acts in lockstep. Rates are chances per warm-up email, 0 to 1.

// warmup.md §4 "Move out of spam": the chance a seed rescues an email that landed in spam, straight away.
export const SEED_RESCUE_RATE = 0.85;
// warmup.md §4 "For an inbox in recovery mode, seeds help more": rescue nearly always (below 1 so the persona still
// varies it).
export const SEED_RECOVERY_RESCUE_RATE = 0.95;

// warmup.md §4 "~7% of emails are neglected": filed (and rescued) but never opened, marked important or starred.
export const SEED_NEGLECT_RATE = 0.07;

// warmup.md §4 "Open / mark read", "Mark important", "Star": the chance of each on an email that is not neglected.
export const SEED_READ_RATE = 0.95;
export const SEED_IMPORTANT_RATE = 0.3;
// warmup.md §4 "For an inbox in recovery mode, seeds help more": mark important twice as often.
export const SEED_RECOVERY_IMPORTANT_RATE = 0.6;
export const SEED_STAR_RATE = 0.2;
// No mailbox's bias turns a chance into a certainty: a biased rate is capped here.
export const SEED_RATE_CEILING = 0.98;

// warmup.md §4 "Each seed has its own fixed personality": per-mailbox multipliers on each chance and on the wait,
// [low, high], fixed for a mailbox by its id.
export type BiasRange = readonly [low: number, high: number];
export const SEED_PERSONA_BIAS = {
  rescue: [0.8, 1.2],
  neglect: [0.6, 1.4],
  read: [0.85, 1.15],
  important: [0.7, 1.3],
  star: [0.6, 1.4],
  dwell: [0.7, 1.3],
} as const satisfies Record<string, BiasRange>;

// warmup.md §4 "after a short random wait": how long after arrival a seed opens, marks important and stars. Heavy
// tailed (a random number raised to this power): most within minutes, a few up to an hour.
export const SEED_DWELL_MIN_MS = 45 * SECOND_MS;
export const SEED_DWELL_MAX_MS = 60 * MINUTE_MS;
export const SEED_DWELL_CURVE = 2.2;
// Marking important and starring follow the open by a few seconds, as a person does, never all at once.
export const SEED_ENGAGEMENT_GAP_MIN_MS = 5 * SECOND_MS;
export const SEED_ENGAGEMENT_GAP_MAX_MS = 60 * SECOND_MS;

// warmup.md §4 "File": straight away, but a rescue goes first; filing waits this long after a rescue is planned (and
// docs/reading.md: a file job that finds the rescue not yet recorded tries again later).
export const SEED_FILE_AFTER_RESCUE_MS = 1 * MINUTE_MS;

// warmup.md §4 "Nothing is opened, marked important or starred between 22:30 and 07:30", in the seed's
// own timezone. Rescue and filing are not held.
export const SEED_QUIET_START_MINUTE = 22 * 60 + 30;
export const SEED_QUIET_END_MINUTE = 7 * 60 + 30;
// Actions held over the night start at a random point in the first part of the morning, never all at 07:30.
export const SEED_MORNING_SPREAD_MS = 60 * MINUTE_MS;

// warmup.md §4 "File into a warm-up folder". The same name in every provider: a Gmail label, an Outlook folder, an
// IMAP folder at the top level.
export const WARMUP_FOLDER_NAME = 'Warm-up';

// docs/reading.md, Seed actions: a provider blip is retried a few times; after that the action is given up and
// recorded as failed, with the server's words in mailbox_errors. The backoff outlasts the 5-minute lease another
// engine may hold after reading the mailbox.
export const SEED_ACTION_ATTEMPTS = 4;
export const SEED_ACTION_BACKOFF_MS = 2 * MINUTE_MS;
// Seed actions one sender process runs at once, each under its mailbox's lease.
export const SEED_ACTION_CONCURRENCY = 4;

// An IMAP search by Message-ID finds a handful at most; more means the id is not one we can trust to pick ours.
export const IMAP_SEARCH_MAX_CANDIDATES = 5;
