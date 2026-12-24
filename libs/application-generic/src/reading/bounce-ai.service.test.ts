import { newId } from '@leadoko/dal/ids';
import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../config/config.js';
import { fakeKeys } from '../providers/test-fakes.js';
import type { BounceAi, BounceAiAnswer } from './bounce-ai.js';
import { BounceAiService } from './bounce-ai.service.js';
import { bounceReportHash } from './bounce-ai-prompt.js';
import type { BounceCause } from './bounce-cause.js';
import type { InboundMessagesService } from './inbound-messages.service.js';
import { BOUNCE_AI_DAILY_MAX } from './limits.js';

// A fake Claude, a fake Valkey and a fake store: nothing is ever spent or written in this test.

const ON = { BOUNCE_AI: true, PAID_CALLS_DISABLED: false, AI_MODEL_FAST: 'claude-haiku-5-5' } as AppConfig;

function fakeValkey() {
  const values = new Map<string, string>();
  return {
    values,
    get: async (key: string) => values.get(key) ?? null,
    set: async (key: string, value: string, ...options: unknown[]) => {
      if (options.includes('NX') && values.has(key)) return null;
      values.set(key, value);
      return 'OK';
    },
    del: async (key: string) => Number(values.delete(key)),
    incr: async (key: string) => {
      const next = Number(values.get(key) ?? 0) + 1;
      values.set(key, String(next));
      return next;
    },
    expire: async () => 1,
  };
}

function fakeAi(answer: Partial<BounceAiAnswer> | Error) {
  const asked: string[] = [];
  const ai: BounceAi = {
    ask: async (prompt) => {
      asked.push(prompt.user);
      if (answer instanceof Error) throw answer;
      return { text: null, model: 'claude-haiku-5-5', inputTokens: 300, outputTokens: 12, ...answer };
    },
  };
  return { ai, asked };
}

function setup(answer: Partial<BounceAiAnswer> | Error, config: AppConfig = ON, key: string | null = 'sk-ant-key') {
  const valkey = fakeValkey();
  const { ai, asked } = fakeAi(answer);
  const stored: BounceCause[] = [];
  const store = {
    setAiBounceCause: async (_workspaceId: string, _id: string, cause: BounceCause) => {
      stored.push(cause);
    },
  } as unknown as InboundMessagesService;
  const service = new BounceAiService(
    config,
    valkey as unknown as Redis,
    () => ai,
    fakeKeys(key ? { anthropic: key } : {}),
    store
  );
  return { service, valkey, asked, stored };
}

function job(report = '550 refused by <address>: see our postmaster page') {
  return { workspaceId: newId(), inboundId: newId(), report };
}

const CONFIDENT = { text: '{"cause":"reputation_block","confidence":0.9}' };

describe('BounceAiService', () => {
  it("stores Claude's confident cause and caches it", async () => {
    const { service, asked, stored, valkey } = setup(CONFIDENT);
    await service.process(job());
    expect(asked).toHaveLength(1);
    expect(stored).toEqual(['reputation_block']);
    expect([...valkey.values.values()]).toContain('reputation_block');
  });

  it('never pays twice for the same report in one workspace', async () => {
    const { service, asked, stored } = setup(CONFIDENT);
    const first = job();
    await service.process(first);
    await service.process({ ...first, inboundId: newId() });
    expect(asked).toHaveLength(1);
    expect(stored).toEqual(['reputation_block', 'reputation_block']);
  });

  it('keeps the word-list cause for an unsure or invalid answer, and does not ask about that report again', async () => {
    for (const text of ['{"cause":"transient","confidence":0.5}', 'not json', null]) {
      const { service, asked, stored } = setup({ text });
      const first = job();
      await service.process(first);
      await service.process({ ...first, inboundId: newId() });
      expect(asked).toHaveLength(1);
      expect(stored).toEqual([]);
    }
  });

  it('spends nothing when switched off, paid calls are disabled or the payload is not ours', async () => {
    for (const config of [
      { ...ON, BOUNCE_AI: false },
      { ...ON, PAID_CALLS_DISABLED: true },
    ]) {
      const { service, asked } = setup(CONFIDENT, config as AppConfig);
      await service.process(job());
      expect(asked).toHaveLength(0);
    }
    const { service, asked } = setup(CONFIDENT);
    await service.process({ inboundId: 'x', report: 'y' });
    expect(asked).toHaveLength(0);
  });

  it('ends the job without asking when the workspace has no Anthropic key', async () => {
    const { service, asked, stored } = setup(CONFIDENT, ON, null);
    await service.process(job());
    expect(asked).toHaveLength(0);
    expect(stored).toEqual([]);
  });

  it("keeps each workspace's answers apart: the same report in another workspace is asked again", async () => {
    const { service, asked } = setup(CONFIDENT);
    await service.process(job());
    await service.process(job());
    expect(asked).toHaveLength(2);
  });

  it('lets a failed call fail the job for a retry, caching nothing and freeing the report', async () => {
    const { service, stored, valkey } = setup(new Error('timeout'));
    await expect(service.process(job())).rejects.toThrow('timeout');
    expect(stored).toEqual([]);
    expect([...valkey.values.keys()].filter((key) => !key.startsWith('bounce-ai:asked:'))).toEqual([]);
  });

  it('retries later rather than paying while another job asks about the same report', async () => {
    const { service, asked, valkey } = setup(CONFIDENT);
    const report = 'another report';
    const queued = job(report);
    valkey.values.set(`bounce-ai:asking:${queued.workspaceId}:${bounceReportHash(report)}`, '1');
    await expect(service.process(queued)).rejects.toThrow('being asked');
    expect(asked).toHaveLength(0);
  });

  it('stops asking past the daily maximum, leaving the word-list cause', async () => {
    const { service, asked, stored, valkey } = setup(CONFIDENT);
    const queued = job();
    valkey.values.set(
      `bounce-ai:asked:${queued.workspaceId}:${new Date().toISOString().slice(0, 10)}`,
      String(BOUNCE_AI_DAILY_MAX)
    );
    await service.process(queued);
    expect(asked).toHaveLength(0);
    expect(stored).toEqual([]);
  });
});
