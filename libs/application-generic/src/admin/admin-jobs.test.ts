import { describe, expect, it } from 'vitest';
import { groupFailures } from './admin-jobs.js';

describe('groupFailures', () => {
  it('groups by the first line of the reason, keeps the earliest and latest time, and puts the biggest group first', () => {
    const groups = groupFailures('campaign.send', [
      { name: 'send-1', failedReason: 'Graph 429\nRetry-After: 30', finishedOn: 2_000, timestamp: 1_000 },
      { name: 'send-2', failedReason: 'Graph 429\nRetry-After: 60', finishedOn: 5_000, timestamp: 1_000 },
      { name: 'send-3', failedReason: 'Mailbox lease lost', finishedOn: 3_000, timestamp: 1_000 },
    ]);

    expect(groups).toEqual([
      {
        reason: 'Graph 429',
        queue: 'campaign.send',
        count: 2,
        firstSeen: new Date(2_000).toISOString(),
        lastSeen: new Date(5_000).toISOString(),
        sample: 'send-1',
      },
      expect.objectContaining({ reason: 'Mailbox lease lost', count: 1, sample: 'send-3' }),
    ]);
  });

  it('names a job with no reason, and falls back to when it was queued', () => {
    const [group] = groupFailures('leads.fill', [{ name: 'fill', timestamp: 4_000 }]);
    expect(group).toMatchObject({ reason: 'Unknown error', firstSeen: new Date(4_000).toISOString() });
  });
});
