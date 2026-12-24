import { describe, expect, it } from 'vitest';
import { assembleInboxCounts, emptyRows, totalCounts } from './inbox-stats.js';

describe('assembleInboxCounts', () => {
  it('splits cold sends by step, stops by status, received by the email answered, and lists every inbox', () => {
    const counts = assembleInboxCounts(['a', 'b'], {
      warmupSent: [{ mailboxId: 'a', sent: 12 }],
      coldSent: [
        { mailboxId: 'a', followUp: false, sent: 5 },
        { mailboxId: 'a', followUp: true, sent: 3 },
      ],
      stopped: [
        { mailboxId: 'a', status: 'replied', n: 1 },
        { mailboxId: 'a', status: 'bounced', n: 4 },
        { mailboxId: 'a', status: 'opted_out', n: 2 },
      ],
      received: [
        { mailboxId: 'a', kind: 'warmup_received', n: 3 },
        { mailboxId: 'a', kind: 'reply', purpose: 'warmup', n: 2 },
        { mailboxId: 'a', kind: 'reply', purpose: 'campaign', n: 1 },
        { mailboxId: 'a', kind: 'bounce', purpose: 'campaign', n: 4 },
        { mailboxId: 'a', kind: 'auto_reply', purpose: 'campaign', n: 9 },
      ],
    });

    expect(counts.get('a')).toEqual({
      warmup: { sent: 12, received: 5 },
      cold: { sent: 5, followUps: 3, replies: 1, bounces: 4, optOuts: 2 },
    });
    expect(counts.get('b')).toEqual({
      warmup: { sent: 0, received: 0 },
      cold: { sent: 0, followUps: 0, replies: 0, bounces: 0, optOuts: 0 },
    });
  });

  it('drops rows for inboxes it was not asked about', () => {
    const counts = assembleInboxCounts(['a'], { ...emptyRows(), warmupSent: [{ mailboxId: 'zzz', sent: 9 }] });
    expect(counts.size).toBe(1);
    expect(counts.get('a')?.warmup.sent).toBe(0);
  });
});

describe('totalCounts', () => {
  it('adds every count of every inbox up', () => {
    const counts = assembleInboxCounts(['a', 'b'], {
      warmupSent: [{ mailboxId: 'a', sent: 1 }],
      coldSent: [
        { mailboxId: 'b', followUp: false, sent: 2 },
        { mailboxId: 'b', followUp: true, sent: 1 },
      ],
      stopped: [
        { mailboxId: 'b', status: 'bounced', n: 1 },
        { mailboxId: 'a', status: 'opted_out', n: 1 },
      ],
      received: [],
    });
    expect(totalCounts(counts.values())).toEqual({
      warmup: { sent: 1, received: 0 },
      cold: { sent: 2, followUps: 1, replies: 0, bounces: 1, optOuts: 1 },
    });
  });
});
