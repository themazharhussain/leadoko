// Reply numbers (docs/replies.md). Never inline these elsewhere.

const MINUTE_SECONDS = 60;

// docs/replies.md, Answering: a person answers a handful of replies at a sitting; anything more from one workspace is a
// runaway script using a customer's mailbox against strangers.
export const ANSWERS_MAX_PER_WINDOW = 30;
export const ANSWER_WINDOW_SECONDS = 15 * MINUTE_SECONDS;
// An answer is a short personal email, far under the 100,000 characters a message may hold.
export const ANSWER_BODY_MAX_CHARS = 10_000;
// The subject an answer threads under when the email it answers can no longer be read.
export const ANSWER_FALLBACK_SUBJECT = 'Following up';

// docs/replies.md, Summary: "replies this week" is the last seven days, the same on every day of the week.
export const SUMMARY_WEEK_DAYS = 7;

// docs/replies.md, Writing help: each press is a paid Claude call, so one workspace gets this many per window.
export const WRITING_MAX_PER_WINDOW = 40;
export const WRITING_WINDOW_SECONDS = 10 * MINUTE_SECONDS;
// What a customer may type into "who is this for": enough for a paragraph, never a document.
export const WRITING_WHO_MAX_CHARS = 1000;
// How many fresh versions one press cycle may ask for before the count wraps.
export const WRITING_VARIANT_MAX = 50;

// docs/replies.md, Labels: the reply text sent to Claude, the same cap reading keeps an excerpt to.
export const REPLY_AI_MAX_CHARS = 1000;
// Below this a verdict is stored as `other`, so an unsure guess never tells a customer someone said no.
export const REPLY_AI_MIN_CONFIDENCE = 0.7;
// A ceiling on paid calls in one day across every workspace; a reply storm past it is left unlabelled.
export const REPLY_AI_DAILY_MAX = 2000;
export const REPLY_AI_JOB_ATTEMPTS = 3;
