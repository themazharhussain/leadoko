// Reading numbers, each with the doc section it comes from. Never inline these elsewhere.

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

// warmup.md §7 "Replies (checked every 15 minutes)"; leadoko-schema.html, mailbox.poll "scheduler, every 15 min".
export const READ_EVERY_MS = 15 * MINUTE_MS;
// docs/reading.md, Jobs: each mailbox's check starts at a random point in the first third of its slot, so thousands
// of mailboxes never hit the providers in the same second.
export const READ_JITTER_MS = 5 * MINUTE_MS;
// A slot's job retries a provider blip a couple of times; after that the next slot simply reads again.
export const READ_JOB_ATTEMPTS = 3;
export const READ_RETRY_BACKOFF_MS = MINUTE_MS;
// Mailboxes one sender process reads at once, each under its own lease.
export const READER_CONCURRENCY = 4;

// docs/reading.md, Limits: one run reads at most this many new messages and stops starting new pages after this
// long. Whatever is left is read by the next slot, because the marker only moves past what was handled.
export const READ_MAX_MESSAGES_PER_RUN = 200;
export const READ_MAX_RUN_MS = 2 * MINUTE_MS;
// docs/reading.md, Markers: a folder's first read starts when the mailbox was connected, never further back than
// this. It matches the delivery check's 48-hour look-back (warm-up pattern-limits), past which a warm-up email found
// late no longer changes anyone's inbox rate, and keeps a long-connected mailbox from reading its history.
export const FIRST_READ_LOOK_BACK_MS = 48 * HOUR_MS;
// Messages asked for per provider page (Gmail history, Graph delta, an IMAP UID range).
export const READ_PAGE_SIZE = 50;
// Per-message header reads in flight at once for one mailbox; Gmail and Graph both limit one user's parallel calls.
export const READ_PARALLEL_GETS = 10;

// docs/reading.md, IMAP: the same waits as an SMTP send (libs/application-generic/src/sending/limits.ts), for the same servers.
export const IMAP_CONNECT_TIMEOUT_MS = 15 * SECOND_MS;
export const IMAP_SOCKET_TIMEOUT_MS = 60 * SECOND_MS;

// docs/reading.md, What is stored: a reply keeps a short text excerpt for the person who answers it, nothing more.
export const EXCERPT_MAX_CHARS = 1000;
// Bytes downloaded to build that excerpt, and to look for the original Message-ID inside a bounce.
export const EXCERPT_FETCH_MAX_BYTES = 16 * 1024;
export const BOUNCE_SCAN_MAX_BYTES = 64 * 1024;
// A bounce quotes a handful of ids; a body with more is not a bounce we can trust.
export const BOUNCE_SCAN_MAX_IDS = 50;

// warmup_messages keep 90 days (libs/application-generic/src/warmup/warmup-message.schema.ts); the seed's record of receiving one goes too.
export const WARMUP_INBOUND_KEEP_DAYS = 90;

// docs/reading.md, Bounce cause: Claude is asked at most this many times a day across the platform. Past it the
// word-list cause stands, so a bounce storm costs nothing extra (Haiku: about $0.0001 a question).
export const BOUNCE_AI_DAILY_MAX = 500;
// The same masked report is answered from Valkey for this long instead of asked again.
export const BOUNCE_AI_CACHE_DAYS = 30;
// The question is retried a couple of times (a provider blip, the same report being asked by another job); after
// that the word-list cause stands.
export const BOUNCE_AI_JOB_ATTEMPTS = 3;
