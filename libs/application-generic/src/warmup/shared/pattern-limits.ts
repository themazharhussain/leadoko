import type { BiasRange } from './limits.js';

// Warm-up sending numbers (docs/warmup-patterns.md, docs/warmup.md §3), each with the reason it is what it is.
// Ranges give every mailbox its own value, fixed by its id, so no two mailboxes share a shape. Never inline these.

// ── Person profile: each mailbox's working life, set once from its id.
// Local minutes after midnight. Starts between 07:30 and 09:30, finishes between 16:30 and 19:00.
export const PROFILE_START_MINUTE: BiasRange = [7 * 60 + 30, 9 * 60 + 30];
export const PROFILE_END_MINUTE: BiasRange = [16 * 60 + 30, 19 * 60];
// Lunch starts between 12:00 and 13:30 and lasts 30 to 60 minutes; sending is much quieter then.
export const PROFILE_LUNCH_START_MINUTE: BiasRange = [12 * 60, 13 * 60 + 30];
export const PROFILE_LUNCH_MINUTES: BiasRange = [30, 60];
// Some people also send a little in the evening; most never do.
export const PROFILE_EVENING_CHANCE = 0.25;
// Most mailboxes never send at weekends; a few do, now and then (a fixed share of mailboxes, then a daily chance).
export const PROFILE_WEEKEND_SENDER_SHARE = 0.15;
export const PROFILE_WEEKEND_DAY_CHANCE = 0.3;
// A quiet day: nothing at all, as when someone is out. A per-mailbox rate, rolled each working day.
export const PROFILE_QUIET_DAY_RATE: BiasRange = [0.02, 0.07];
// Leave: one or two weeks off a year, at a fixed week for this mailbox and year.
export const PROFILE_LEAVE_WEEKS: BiasRange = [1, 2.99];
// How fast this person answers, a multiplier on the seed reply wait.
export const PROFILE_REPLY_SPEED: BiasRange = [0.6, 1.6];

// ── Own ramp: warm-up emails a day for each mailbox, replacing "3, +2 a day, up to 40" for everyone.
export const RAMP_START: BiasRange = [2, 5];
// Added each day on average; the real step varies by day.
export const RAMP_STEP: BiasRange = [1, 2.6];
export const RAMP_CEILING: BiasRange = [18, 35];
// warmup.md §3 "never more than one email per seed per day": also capped by the seeds available that day.
export const RAMP_ABSOLUTE_MAX = 40;
// Busier Mondays, quieter Fridays, and ±25% day to day.
export const RAMP_MONDAY = 1.1;
export const RAMP_FRIDAY = 0.8;
export const RAMP_DAILY_NOISE = 0.25;
// docs/warmup-patterns.md, Health: a throttled mailbox (20%+ of its warm-up mail in spam) sends half. The old rule
// of one spam landing cutting a quarter and freezing the ramp 72 h is gone: at 20+ emails a day one landing is noise.
export const RAMP_SLOW_CUT = 0.5;
// Once ready and sending cold email, warm-up keeps running at a lower level, each mailbox its own number in 10 to 15
// (warmup.md §3; docs/warmup-patterns.md, Readiness and cold sending).
export const RAMP_WITH_CAMPAIGNS: BiasRange = [10, 15];

// ── Scheduler: when in the day each warm-up email goes.
// warmup.md §3 "at least 10 minutes after the inbox's last email of any kind".
export const SCHEDULE_MIN_GAP_MINUTES = 10;
// Lunch keeps this share of the normal rate; the first hour of the day is a little slower too.
export const SCHEDULE_LUNCH_WEIGHT = 0.25;
export const SCHEDULE_FIRST_HOUR_WEIGHT = 0.6;
// Evening sending, for profiles that have it: a short window, a light share of the day.
export const SCHEDULE_EVENING_MINUTES: BiasRange = [19 * 60 + 30, 21 * 60 + 30];
export const SCHEDULE_EVENING_SHARE = 0.1;

// An email the engine could not send within this long of its time is dropped, not sent late (a late burst after an
// outage is a pattern of its own).
export const SCHEDULE_LATE_LIMIT_MINUTES = 60;
// People often send two or three emails in one sitting: this share of emails follows another 10 to 18 minutes later.
export const SCHEDULE_BURST_CHANCE = 0.2;
export const SCHEDULE_BURST_GAP_MINUTES: BiasRange = [10, 18];

// ── Health brakes (docs/warmup-patterns.md, Health): five health bands rather than
// warmup.md §5's "pause under 70%" and "bounces over 3%": placement is a reading of reputation, not misconduct, and
// warm-up is how it recovers, so placement only ever slows a mailbox; bounces are what take it out of the pool.
// Ready only while 85%+ lands in the inbox once there is enough mail to judge (readiness.ts; tabs count as inbox, mail
// that never arrived counts against).
export const BRAKE_READY_INBOX_RATE = 0.85;
// A mailbox is not ready until it has warmed this many days (warmup.md "day 21"): a good-reputation inbox reaches it
// fast from its placement head start (day 14/7), a brand-new one runs the full ramp. Promotion needs this AND a
// measured 85%+; "too little mail to judge" is not evidence of readiness.
export const READY_MIN_WARMUP_DAYS = 21;
// Too few emails tell us nothing: below this many delivered in 7 days, no rate is judged or shown.
export const BRAKE_MIN_SAMPLE = 20;
export const BRAKE_WINDOW_DAYS = 7;
// Spam share of delivered warm-up mail over 7 days. Watch: cold sending eases to 70%, warm-up keeps its volume, seeds
// reply to and rescue more (recovery mode). Throttled: warm-up and cold both at half volume, spacing doubled.
export const BRAKE_SPAM_WATCH_RATE = 0.1;
export const BRAKE_SPAM_THROTTLE_RATE = 0.2;
// A band lifts only once the rate is this far below the line that set it (throttled under 15%, watch under 7.5%), so
// a mailbox near a line does not flap across it.
export const BRAKE_SPAM_EXIT_FACTOR = 0.75;
export const BRAKE_THROTTLE_SPACING = 2;
// Cold sending (campaigns, not built yet) reads these from the mailbox's stored health: its daily sends times this.
export const COLD_WATCH_FACTOR = 0.7;
export const COLD_THROTTLED_FACTOR = 0.5;
// Bounces over 30 days, judged from 100 sent: 5% quarantines the mailbox for 7 days (out of the warm-up pool, no cold
// sending), 10% blocks it for 30. When a hold lifts, 72 hours at half volume (re-entry probation) first.
export const BRAKE_BOUNCE_WINDOW_DAYS = 30;
export const BRAKE_BOUNCE_MIN_SAMPLE = 100;
export const BRAKE_BOUNCE_QUARANTINE_RATE = 0.05;
export const BRAKE_BOUNCE_BLOCK_RATE = 0.1;
export const BRAKE_QUARANTINE_DAYS = 7;
export const BRAKE_BLOCK_DAYS = 30;
export const BRAKE_REST_HOURS = 72;
// A sending domain whose SPF or DMARC has been failing this long stops warm-up and cold sends from every mailbox on
// it (warmup.md §5). A DNS lookup error is "unknown" and never starts the clock.
export const BRAKE_DNS_GRACE_HOURS = 72;

// ── Spread deletion: warm-up mail goes to the bin at a random day in this range, in small batches.
export const DELETE_AFTER_DAYS: BiasRange = [20, 30];
// At most this many in one go, inside the mailbox's working hours.
export const DELETE_BATCH_MAX = 15;

// ── Conversation library (docs/warmup-patterns.md, Conversation library).
// A thread that keeps landing in spam is retired: over 14 days, at least 20 sends, at least 3 spam landings and a
// spam rate of 15% or more. Fewer sends say too little; one bad seed should not retire a good thread.
export const LIBRARY_RETIRE_WINDOW_DAYS = 14;
export const LIBRARY_RETIRE_MIN_SENDS = 20;
export const LIBRARY_RETIRE_MIN_SPAM = 3;
export const LIBRARY_RETIRE_SPAM_RATE = 0.15;
// A mailbox does not see the same thread again within this many days, as sender or receiver. When every thread was
// seen recently, the one seen longest ago is used rather than none.
export const LIBRARY_REPEAT_DAYS = 30;
// The bank of approved threads is kept at least this big, topped up by Claude in batches.
export const LIBRARY_MIN_ACTIVE = 200;
// Never more than this many approved threads, nor more new ones per top-up run or per day: a cost ceiling.
export const LIBRARY_MAX_ACTIVE = 5000;
export const LIBRARY_RUN_MAX = 250;
export const LIBRARY_DAY_MAX = 1000;
// A new write batch starts at most this often; the job in between only checks batches already running.
export const LIBRARY_TOP_UP_EVERY_HOURS = 6;
// Claude offers this many subject lines per thread and the first one no library thread has is used: with one, nearly
// every thread clashed with a subject already taken once the library held a few hundred (checked 2 Dec 2026).
export const LIBRARY_SUBJECT_OPTIONS = 5;

// ── Thread replies (warmup.md §4): 30%, 45 minutes to 5 hours later, conversations up to 6 messages.
export const REPLY_RATE = 0.3;
export const REPLY_RECOVERY_RATE = 0.6;
export const REPLY_WAIT_MIN_MINUTES = 45;
export const REPLY_WAIT_MAX_MINUTES = 5 * 60;
export const REPLY_MAX_TURNS = 6;
// An email that arrived more than this long after it was sent is not answered: a reply to week-old chat reads oddly.
export const REPLY_MAX_PARENT_AGE_DAYS = 7;

// ── Pairing: who emails whom.
// A sender emails each seed at most once a day (warmup.md §2), and the same pair at most this often a week.
export const PAIR_MAX_PER_WEEK = 2;
// Share of a day's seeds by provider (warmup.md §3 "provider mix"): the workspace's own split, worked out from where
// its leads get their mail (plan/provider-split.ts), else this default. Business email is mostly Microsoft 365, then
// Google Workspace; imap stands for every other provider.
export const PAIR_DEFAULT_MIX = { google: 0.35, microsoft: 0.55, imap: 0.1 } as const;
// A split is suggested from the leads' providers only once this many are known; fewer say too little about the list.
export const SPLIT_MIN_SAMPLE = 50;
// A seed receives at most twice what it sends a day on average, between 10 and 60: a real person's inbox
// is not flooded by strangers while they send almost nothing back.
export const PAIR_INBOUND_PER_SEND = 2;
export const PAIR_INBOUND_MIN = 10;
export const PAIR_INBOUND_MAX = 60;
// A seed whose own mail lands in the inbox less than this over 7 days is not used: a weak seed drags its partners
// down. Seeds with too little mail to judge (BRAKE_MIN_SAMPLE) are still used.
export const PAIR_SEED_MIN_INBOX_RATE = 0.85;
// A seed sends at most this many a day (replies and the conversations it starts), its own number in the range, so
// seeds do not all stop at the same count.
export const PAIR_SEED_DAILY_SEND: BiasRange = [40, 55];
// Seeds are steady correspondents: each receives up to its own number in this range a day, whatever it sends (client
// inboxes keep the 2x rule above).
export const PAIR_SEED_DAILY_RECEIVE: BiasRange = [50, 60];
// Seeds also start conversations (docs/warmup-patterns.md, Two-way): each starts at most its own number a day.
export const PAIR_SEED_DAILY_NEW: BiasRange = [20, 30];
// docs/admin.md, Seed load: once the seeds of a provider receive more than this a day each on average, the pool is
// near its ceiling, so admin says to buy a new batch of seed inboxes.
export const SEED_LOAD_BUY_MORE_ABOVE = 40;
// The share of a client inbox's day that a seed starts and the client answers, fixed per inbox, so warm-up is never
// one-way.
export const PLAN_INCOMING_SHARE: BiasRange = [0.2, 0.4];

// ── Placement test (warmup.md §3 "existing inbox → 3-day placement test"): an inbox already in use when it is
// connected sends a short burst to seeds over 3 days, 10 a day, to measure where its mail lands before warm-up
// starts (30 sends clears the 20 needed to judge a rate). Spread over days, the
// burst also shows the seeds a believable start.
export const PLACEMENT_TEST_DAYS = 3;
export const PLACEMENT_TEST_DAILY_SENDS = 10;
// Where warm-up then starts: 85%+ in the inbox skips to day 14, 70% to 85% to day 7, under 70% starts at day 0 in
// recovery mode (seeds rescue, mark important and reply more) for this long, whatever the brakes then say.
export const PLACEMENT_SKIP_TO_DAY_HEALTHY = 14;
export const PLACEMENT_SKIP_TO_DAY_FAIR = 7;
export const PLACEMENT_FAIR_INBOX_RATE = 0.7;
export const PLACEMENT_RECOVERY_DAYS = 7;

// ── Delivery: a warm-up email the receiving inbox has not seen this long after it was sent counts as not delivered
// (against the sender). It is put right if it turns up later.
export const DELIVERY_MISSING_AFTER_MINUTES = 90;
// Older ones are left alone: the reading window has moved on.
export const DELIVERY_LOOK_BACK_HOURS = 48;

// ── Nightly self-check: signs that mailboxes started acting alike.
// More than this share of a day's warm-up emails in one 5-minute slot across the network.
export const CHECK_SEND_SPIKE_SHARE = 0.05;
export const CHECK_SEND_SLOT_MINUTES = 5;
// More than this share of mailboxes on exactly the same daily target.
export const CHECK_RAMP_CLUSTER_SHARE = 0.2;
// One conversation used more than this many times in a week across the network.
export const CHECK_CONVERSATION_REUSE = 3;
// Over 7 days, more than this share of all possible sender and receiver pairs talked: everyone emails everyone, the
// fingerprint of a warm-up network rather than of real working lives.
export const CHECK_PAIR_DENSITY = 0.5;
