import { FIRST_READ_LOOK_BACK_MS } from './limits.js';

// Where each mailbox last read up to (CLAUDE.md, Mail Servers Are Dialects: "each mailbox stores its sync marker").
// Pure decisions about a stored marker; the readers do the provider calls and the read service stores the result.

const DAY_MS = 24 * 60 * 60 * 1000;

/** One IMAP folder's marker. UIDVALIDITY is a 32-bit number kept as text, the way the server sends it. */
export type ImapFolderMarker = { path: string; uidValidity: string; uidNext: number };

/** What SELECT told us about the folder right now. */
export type ImapFolderState = { path: string; uidValidity: string; uidNext: number };

export type ImapFolderPlan =
  // No marker, and the first read found nothing since the mailbox was connected (or could not search): start from now.
  | { action: 'start'; marker: ImapFolderMarker }
  // The server renumbered the folder (or it is another folder now): the old UIDs mean nothing, start from now.
  | { action: 'reset'; marker: ImapFolderMarker; reason: 'uid_validity_changed' | 'folder_changed' }
  | { action: 'none' }
  // Read UIDs firstUid..lastUid (inclusive); some may not exist, which is normal.
  | { action: 'read'; firstUid: number; lastUid: number; done: boolean };

/** What to do with one folder, reading at most `limit` UIDs past the marker. */
export function planImapFolder(
  stored: ImapFolderMarker | undefined,
  current: ImapFolderState,
  limit: number
): ImapFolderPlan {
  const fromNow = { path: current.path, uidValidity: current.uidValidity, uidNext: current.uidNext };
  if (!stored) return { action: 'start', marker: fromNow };
  if (stored.path !== current.path) return { action: 'reset', marker: fromNow, reason: 'folder_changed' };
  if (stored.uidValidity !== current.uidValidity) {
    return { action: 'reset', marker: fromNow, reason: 'uid_validity_changed' };
  }
  if (current.uidNext <= stored.uidNext || limit < 1) return { action: 'none' };
  const lastUid = Math.min(current.uidNext - 1, stored.uidNext + limit - 1);
  return { action: 'read', firstUid: stored.uidNext, lastUid, done: lastUid === current.uidNext - 1 };
}

/**
 * Where a folder's first read starts: when the mailbox was connected, so mail that arrived before its first check is
 * still read, but never more than FIRST_READ_LOOK_BACK_MS ago and never in the future.
 */
export function firstReadSince(connectedAt: Date | undefined, now: Date): Date {
  const earliest = now.getTime() - FIRST_READ_LOOK_BACK_MS;
  const connected = connectedAt?.getTime() ?? now.getTime();
  return new Date(Math.min(now.getTime(), Math.max(earliest, connected)));
}

/**
 * The day to send in UID SEARCH SINCE. SINCE is a whole date in the server's own timezone, so asking from the day
 * before covers every timezone; the reader then keeps only messages whose internal date is on or after `since`.
 */
export function imapSearchDay(since: Date): Date {
  const day = new Date(since);
  day.setUTCHours(0, 0, 0, 0);
  return new Date(day.getTime() - DAY_MS);
}

/** The marker a first read starts from: the lowest UID the search found, or undefined when it found none. */
export function imapFirstReadMarker(current: ImapFolderState, foundUids: number[]): ImapFolderMarker | undefined {
  const lowest = foundUids.reduce(
    (low, uid) => (uid > 0 && uid < current.uidNext ? Math.min(low, uid) : low),
    current.uidNext
  );
  if (lowest === current.uidNext) return undefined;
  return { path: current.path, uidValidity: current.uidValidity, uidNext: lowest };
}

/** The marker after reading up to `lastUid`. */
export function imapMarkerAfter(stored: ImapFolderMarker, lastUid: number): ImapFolderMarker {
  return { ...stored, uidNext: Math.max(stored.uidNext, lastUid + 1) };
}

// Graph answers an expired or unknown delta token with 410 Gone, or a 400 naming the sync state.
const GRAPH_RESYNC_CODES = /syncStateNotFound|syncStateInvalid|resyncRequired|SyncStateNotFound/;

/** True when Graph says the stored deltaLink can no longer be followed and the folder must start again. */
export function isGraphResync(status: number, body: string): boolean {
  if (status === 410) return true;
  return (status === 400 || status === 404) && GRAPH_RESYNC_CODES.test(body);
}
