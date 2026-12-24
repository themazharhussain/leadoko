import { checkConversation, type DraftConversation, threadKeys } from './check-conversation.js';
import type { StyleDraw } from './themes.js';
import { subjectOptions, toDraft, type WrittenThread } from './write-prompt.js';

// Which of Claude's written threads joins the library, and why the others do not (docs/warmup-patterns.md,
// Conversation library). Pure, so every reason is tested without a batch or a database.

/** Subjects and openings already in the library, lower case with single spaces (threadKeys). */
export type TakenKeys = { subjects: Set<string>; openings: Set<string> };

export type PickedThread =
  | { ok: true; draft: DraftConversation; fingerprint: string[] }
  | { ok: false; reasons: string[] };

export const UNREADABLE = 'answer could not be read';
export const SUBJECT_TAKEN = 'every subject already used';
export const OPENING_TAKEN = 'opening already used';

/** The thread under the first of Claude's subjects the library does not have yet, checked; or why it cannot be used. */
export function pickThread(
  thread: WrittenThread,
  draw: StyleDraw,
  taken: TakenKeys,
  fingerprints: string[][]
): PickedThread {
  const subject = subjectOptions(thread).find((option) => !taken.subjects.has(keyOf(option)));
  if (!subject) return { ok: false, reasons: [SUBJECT_TAKEN] };
  const draft = toDraft(thread, draw, subject);
  if (taken.openings.has(threadKeys(draft).openingKey)) return { ok: false, reasons: [OPENING_TAKEN] };
  const checked = checkConversation(draft, fingerprints);
  return checked.ok ? { ok: true, draft, fingerprint: checked.fingerprint } : { ok: false, reasons: checked.problems };
}

/** Records a stored thread's keys, so the rest of the batch cannot repeat them. */
export function takeKeys(taken: TakenKeys, draft: DraftConversation): void {
  const keys = threadKeys(draft);
  taken.subjects.add(keys.subjectKey);
  taken.openings.add(keys.openingKey);
}

/** A reason as one counter: numbers, quoted words and the listed words are dropped, so like problems add up. */
export function reasonKey(problem: string): string {
  return problem
    .replace(/^(American spelling|ALL CAPS|spam words): .*/, '$1')
    .replace(/"[^"]*"/g, '""')
    .replace(/\d+/g, 'N');
}

/** Reason counts, most common first, as stored on the batch. */
export function reasonCounts(reasons: Map<string, number>): { reason: string; count: number }[] {
  return [...reasons].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}

function keyOf(subject: string): string {
  return subject.toLowerCase().replace(/\s+/g, ' ').trim();
}
