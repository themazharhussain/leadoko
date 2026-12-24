import { describe, expect, it } from 'vitest';
import { assembleInboxCounts, emptyRows, totalCounts } from './inbox-stats.js';

describe('assembleInboxCounts', () => {
  it('splits campaign sends by step, stops by status, and lists every inbox', () => {
    const counts = assembleInboxCounts(['a', 'b'], {
      coldSent: [
        { mailboxId: 'a', followUp: false, sent: 5 },
        { mailboxId: 'a', followUp: true, sent: 3 },
      ],
      stopped: [
        { mailboxId: 'a', status: 'replied', n: 1 },
        { mailboxId: 'a', status: 'bounced', n: 4 },
        { mailboxId: 'a', status: 'opted_out', n: 2 },
      ],
    });

    expect(counts.get('a')).toEqual({ cold: { sent: 5, followUps: 3, replies: 1, bounces: 4, optOuts: 2 } });
    expect(counts.get('b')).toEqual({ cold: { sent: 0, followUps: 0, replies: 0, bounces: 0, optOuts: 0 } });
  });

  it('drops rows for inboxes it was not asked about', () => {
    const counts = assembleInboxCounts(['a'], {
      ...emptyRows(),
      coldSent: [{ mailboxId: 'zzz', followUp: false, sent: 9 }],
    });
    expect(counts.size).toBe(1);
    expect(counts.get('a')?.cold.sent).toBe(0);
  });
});

describe('totalCounts', () => {
  it('adds every count of every inbox up', () => {
    const counts = assembleInboxCounts(['a', 'b'], {
      coldSent: [
        { mailboxId: 'b', followUp: false, sent: 2 },
        { mailboxId: 'b', followUp: true, sent: 1 },
      ],
      stopped: [
        { mailboxId: 'b', status: 'bounced', n: 1 },
        { mailboxId: 'a', status: 'opted_out', n: 1 },
      ],
    });
    expect(totalCounts(counts.values())).toEqual({
      cold: { sent: 2, followUps: 1, replies: 0, bounces: 1, optOuts: 1 },
    });
  });
});
