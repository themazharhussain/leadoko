import type { Db } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../config/config.js';
import { fakeKeys } from '../providers/test-fakes.js';
import type { InboundReceivedJob } from '../reading/read-jobs.js';
import { REPLY_AI_DAILY_MAX } from './limits.js';
import type { ReplyAi, ReplyAiAnswer } from './reply-ai.js';
import { ReplyLabelsService } from './reply-labels.service.js';

// A fake Claude, a fake Valkey, a fake queue and a fake database: nothing is ever spent or written in this test.

const ON = { REPLY_AI: true, PAID_CALLS_DISABLED: false, AI_MODEL_FAST: 'claude-haiku-5-5' } as AppConfig;
const OFF = { ...ON, REPLY_AI: false } as AppConfig;

const JOB = { workspaceId: newId(), inboundId: newId() };

function fakeValkey() {
  const values = new Map<string, number>();
  return {
    values,
    incr: async (key: string) => {
      const next = (values.get(key) ?? 0) + 1;
      values.set(key, next);
      return next;
    },
    expire: async () => 1,
  };
}

/** One stored reply, or none; `updateMany` records what would be written. */
function fakeInbound(reply: { excerpt?: string } | null) {
  const writes: unknown[] = [];
  const stored = reply ? { excerpt: reply.excerpt ?? null } : null;
  const db = {
    inboundMessage: {
      findFirst: async () => stored,
      updateMany: async ({ data }: { data: unknown }) => {
        writes.push(data);
        return { count: 1 };
      },
    },
  };
  return { db: db as unknown as Db, writes };
}

function fakeAi(answer: Partial<ReplyAiAnswer> | Error) {
  const asked: string[] = [];
  const ai: ReplyAi = {
    ask: async (prompt) => {
      asked.push(prompt.user);
      if (answer instanceof Error) throw answer;
      return { text: null, model: 'claude-haiku-5-5', inputTokens: 400, outputTokens: 15, ...answer };
    },
  };
  return { ai, asked };
}

function setup(
  reply: { excerpt?: string } | null,
  answer: Partial<ReplyAiAnswer> | Error = {},
  config: AppConfig = ON,
  key: string | null = 'sk-ant-key'
) {
  const valkey = fakeValkey();
  const inbound = fakeInbound(reply);
  const { ai, asked } = fakeAi(answer);
  const queued: InboundReceivedJob[] = [];
  const jobs = { ask: async (job: InboundReceivedJob) => void queued.push(job) };
  const service = new ReplyLabelsService(
    config,
    valkey as unknown as Redis,
    () => ai,
    fakeKeys(key ? { anthropic: key } : {}),
    jobs,
    inbound.db
  );
  return { service, valkey, writes: inbound.writes, asked, queued };
}

describe('ReplyLabelsService.received', () => {
  it('labels an opt-out at once by the word list, without queueing or spending', async () => {
    const { service, writes, queued } = setup({ excerpt: 'Please remove me' });
    expect(await service.received(JOB)).toBe('labelled');
    expect(writes).toEqual([{ label: 'opted_out', labelSource: 'rules' }]);
    expect(queued).toEqual([]);
  });

  it('labels an opt-out even while AI labels are off', async () => {
    const { service, writes } = setup({ excerpt: 'STOP' }, {}, OFF);
    expect(await service.received(JOB)).toBe('labelled');
    expect(writes).toHaveLength(1);
  });

  it('queues any other reply for Claude', async () => {
    const { service, queued, writes } = setup({ excerpt: 'Sure, send me some times' });
    expect(await service.received(JOB)).toBe('queued');
    expect(queued).toEqual([JOB]);
    expect(writes).toEqual([]);
  });

  it('queues nothing while AI labels are off, or for a reply with no words', async () => {
    expect(await setup({ excerpt: 'Sure' }, {}, OFF).service.received(JOB)).toBe('skipped');
    expect(await setup({}).service.received(JOB)).toBe('skipped');
  });

  it('skips what is not an unlabelled campaign reply, and a job no release queued', async () => {
    expect(await setup(null).service.received(JOB)).toBe('skipped');
    expect(await setup({ excerpt: 'Sure' }).service.received({ nope: true })).toBe('skipped');
  });
});

describe('ReplyLabelsService.process', () => {
  it('stores a confident label from Claude and masks addresses in what it asks', async () => {
    const { service, writes, asked } = setup(
      { excerpt: 'Yes please, email me at sam@stm.agency' },
      { text: '{"label":"interested","confidence":0.95}' }
    );
    await service.process(JOB);
    expect(asked).toEqual(['<reply>\nYes please, email me at <address>\n</reply>']);
    expect(writes).toEqual([{ label: 'interested', labelSource: 'ai' }]);
  });

  it('stores an unsure answer as other', async () => {
    const { service, writes } = setup({ excerpt: 'Hmm' }, { text: '{"label":"not_interested","confidence":0.4}' });
    await service.process(JOB);
    expect(writes).toEqual([{ label: 'other', labelSource: 'ai' }]);
  });

  it('leaves the reply unlabelled on an unusable answer', async () => {
    const { service, writes } = setup({ excerpt: 'Hmm' }, { text: null });
    await service.process(JOB);
    expect(writes).toEqual([]);
  });

  it('spends nothing when switched off after queueing, or when already labelled', async () => {
    const off = setup({ excerpt: 'Sure' }, { text: '{"label":"interested","confidence":1}' }, OFF);
    await off.service.process(JOB);
    expect(off.asked).toEqual([]);

    const labelled = setup(null, { text: '{"label":"interested","confidence":1}' });
    await labelled.service.process(JOB);
    expect(labelled.asked).toEqual([]);
  });

  it('stops asking past the daily maximum', async () => {
    const { service, valkey, asked } = setup({ excerpt: 'Sure' }, { text: '{"label":"interested","confidence":1}' });
    valkey.values.set(`reply-ai:asked:${JOB.workspaceId}:${new Date().toISOString().slice(0, 10)}`, REPLY_AI_DAILY_MAX);
    await service.process(JOB);
    expect(asked).toEqual([]);
  });

  it('queues nothing and asks nothing when the workspace has no Anthropic key', async () => {
    const { service, queued, asked } = setup({ excerpt: 'Sure' }, {}, ON, null);
    expect(await service.received(JOB)).toBe('skipped');
    await service.process(JOB);
    expect(queued).toEqual([]);
    expect(asked).toEqual([]);
  });

  it('lets a failed call throw, so the job retries', async () => {
    const { service } = setup({ excerpt: 'Sure' }, new Error('overloaded'));
    await expect(service.process(JOB)).rejects.toThrow('overloaded');
  });
});
