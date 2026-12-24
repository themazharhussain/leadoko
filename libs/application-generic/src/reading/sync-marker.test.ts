import { describe, expect, it } from 'vitest';
import { pollJobOptions, pollSlot } from './read-jobs.js';
import {
  firstReadSince,
  imapFirstReadMarker,
  imapMarkerAfter,
  imapSearchDay,
  isGraphResync,
  planImapFolder,
} from './sync-marker.js';

const now = { path: 'INBOX', uidValidity: '1700000000', uidNext: 120 };

describe('planImapFolder', () => {
  it('starts from now on a first run that found nothing since the mailbox was connected', () => {
    expect(planImapFolder(undefined, now, 50)).toEqual({ action: 'start', marker: now });
  });

  it('starts again when the server renumbered the folder', () => {
    const stored = { ...now, uidValidity: '1600000000', uidNext: 90 };
    expect(planImapFolder(stored, now, 50)).toEqual({ action: 'reset', marker: now, reason: 'uid_validity_changed' });
  });

  it('starts again when the junk folder is a different folder now', () => {
    const stored = { ...now, path: 'Junk' };
    expect(planImapFolder(stored, { ...now, path: 'Spam' }, 50)).toMatchObject({ reason: 'folder_changed' });
  });

  it('reads only the new UIDs, bounded by the limit', () => {
    expect(planImapFolder({ ...now, uidNext: 100 }, now, 50)).toEqual({
      action: 'read',
      firstUid: 100,
      lastUid: 119,
      done: true,
    });
    expect(planImapFolder({ ...now, uidNext: 100 }, now, 5)).toEqual({
      action: 'read',
      firstUid: 100,
      lastUid: 104,
      done: false,
    });
  });

  it('does nothing when nothing is new or the run has no room left', () => {
    expect(planImapFolder(now, now, 50)).toEqual({ action: 'none' });
    expect(planImapFolder({ ...now, uidNext: 100 }, now, 0)).toEqual({ action: 'none' });
  });

  it('moves the marker past the last UID read, never backwards', () => {
    expect(imapMarkerAfter({ ...now, uidNext: 100 }, 104).uidNext).toBe(105);
    expect(imapMarkerAfter({ ...now, uidNext: 100 }, 50).uidNext).toBe(100);
  });
});

describe('first read', () => {
  const at = new Date('2026-11-02T14:04:00Z');

  it('starts when the mailbox was connected, so mail that arrived before its first check is read', () => {
    expect(firstReadSince(new Date('2026-11-02T13:55:00Z'), at)).toEqual(new Date('2026-11-02T13:55:00Z'));
  });

  it('never looks back more than 48 hours, never into the future, and from now without a connect time', () => {
    expect(firstReadSince(new Date('2026-01-01T00:00:00Z'), at)).toEqual(new Date('2026-10-31T14:04:00Z'));
    expect(firstReadSince(new Date('2026-11-02T15:00:00Z'), at)).toEqual(at);
    expect(firstReadSince(undefined, at)).toEqual(at);
  });

  it('searches IMAP from the day before, so a server in any timezone includes the start', () => {
    expect(imapSearchDay(new Date('2026-11-02T00:30:00Z'))).toEqual(new Date('2026-11-01T00:00:00Z'));
    expect(imapSearchDay(new Date('2026-11-02T23:59:00Z'))).toEqual(new Date('2026-11-01T00:00:00Z'));
  });

  it('starts an IMAP folder at the lowest UID found, ignoring UIDs a server should not have answered', () => {
    expect(imapFirstReadMarker(now, [118, 105, 111])).toEqual({ ...now, uidNext: 105 });
    expect(imapFirstReadMarker(now, [0, 120, 400, 117])).toEqual({ ...now, uidNext: 117 });
  });

  it('has no IMAP start when the search found nothing, so the folder starts from now', () => {
    expect(imapFirstReadMarker(now, [])).toBeUndefined();
    expect(imapFirstReadMarker(now, [120])).toBeUndefined();
  });

  it('reads from the first-read marker like any other, in pages bounded by the run', () => {
    const start = imapFirstReadMarker(now, [105, 110]);
    expect(planImapFolder(start, now, 50)).toEqual({ action: 'read', firstUid: 105, lastUid: 119, done: true });
  });
});

describe('isGraphResync', () => {
  it.each([
    [410, '', true],
    [400, '{"error":{"code":"SyncStateNotFound","message":"The sync state is not found"}}', true],
    [400, '{"error":{"code":"resyncRequired"}}', true],
    [400, '{"error":{"code":"BadRequest"}}', false],
    [503, '', false],
  ])('%i %s → %s', (status, body, expected) => {
    expect(isGraphResync(status, body)).toBe(expected);
  });
});

describe('poll jobs', () => {
  const at = new Date('2026-11-02T09:07:00Z');

  it('uses one job id per mailbox per slot, so a second plan in the slot adds nothing', () => {
    const first = pollJobOptions('m1', at, () => 0.1);
    const again = pollJobOptions('m1', new Date('2026-11-02T09:14:00Z'), () => 0.9);
    const nextSlot = pollJobOptions('m1', new Date('2026-11-02T09:16:00Z'));
    expect(first.jobId).toBe(again.jobId);
    expect(nextSlot.jobId).not.toBe(first.jobId);
    expect(first.jobId).toBe(`poll-m1-${pollSlot(at)}`);
  });

  it('spreads mailboxes over the first minutes of the slot', () => {
    expect(pollJobOptions('m1', at, () => 0).delay).toBe(0);
    expect(pollJobOptions('m1', at, () => 0.5).delay).toBe(150_000);
  });
});
