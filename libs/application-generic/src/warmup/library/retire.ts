import {
  LIBRARY_RETIRE_MIN_SENDS,
  LIBRARY_RETIRE_MIN_SPAM,
  LIBRARY_RETIRE_SPAM_RATE,
} from '../shared/pattern-limits.js';

// docs/warmup-patterns.md, Conversation library: a thread that keeps landing in spam is retired. Its
// words are what filters dislike, and sending it again would hurt every inbox that uses it.

/** Whether a thread with these sends and spam landings over the last 14 days is retired. */
export function shouldRetire(recent: { sends: number; spam: number }): boolean {
  if (recent.sends < LIBRARY_RETIRE_MIN_SENDS || recent.spam < LIBRARY_RETIRE_MIN_SPAM) return false;
  return recent.spam / recent.sends >= LIBRARY_RETIRE_SPAM_RATE;
}
