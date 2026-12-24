import { OPEN_AUTO_WITHIN_MS, type OpenKind } from '../sending/limits.js';

/**
 * Whether an open was a person or a machine (docs/campaigns.md, Open tracking). A pixel fetched within OPEN_AUTO_WITHIN_MS of sending,
 * or before the provider confirmed the send, is a scanner or a mail app prefetching; only a person's open counts.
 * Apple Mail Privacy Protection fetches later and looks like a person, so a few counted opens may still be Apple.
 */
export function openKind(sentAt: Date | null | undefined, openedAt: Date): OpenKind {
  if (!sentAt) return 'auto';
  return openedAt.getTime() - sentAt.getTime() < OPEN_AUTO_WITHIN_MS ? 'auto' : 'person';
}
