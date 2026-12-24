import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import { parseSendJob, sendJobOptions } from './send-job.js';

describe('parseSendJob', () => {
  it('accepts the current shape', () => {
    const job = { key: 'campaign:abc', workspaceId: newId(), mailboxId: newId() };

    expect(parseSendJob(job)).toEqual(job);
  });

  it('accepts an older job with only the key, and ignores fields it does not know', () => {
    expect(parseSendJob({ key: 'campaign:abc', addedLater: true })).toEqual({ key: 'campaign:abc' });
  });

  it.each([[null], [{}], [{ key: '' }], [{ key: 'k', workspaceId: 'not-an-id' }]])('drops %o', (payload) => {
    expect(parseSendJob(payload)).toBeNull();
  });
});

describe('sendJobOptions', () => {
  it('gives the same key the same job id, with no characters BullMQ refuses', () => {
    const first = sendJobOptions('campaign:1:lead:2:step:3');

    expect(first.jobId).toBe(sendJobOptions('campaign:1:lead:2:step:3').jobId);
    expect(first.jobId).toMatch(/^send-[0-9a-f]+$/);
  });
});
