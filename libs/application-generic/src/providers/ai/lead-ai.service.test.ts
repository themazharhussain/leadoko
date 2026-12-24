import { describe, expect, it } from 'vitest';
import type { UsageService } from '../../usage/usage.service.js';
import type { PaidCallGate } from '../paid-call-gate.js';
import { fakeGate, fakeKeys, fakeUsage } from '../test-fakes.js';
import type { LeadAi, LeadAiFactory } from './lead-ai.js';
import { LeadAiService } from './lead-ai.service.js';

function service(answer: string | null | Error, options: { off?: boolean; key?: string } = {}) {
  const asked: string[] = [];
  const ai: LeadAi = {
    ask: async (prompt) => {
      asked.push(prompt.user);
      if (answer instanceof Error) throw answer;
      return { text: answer, model: 'claude-sonnet-5-5', inputTokens: 1000, outputTokens: 100 };
    },
  };
  const gate = fakeGate(options.off);
  const usage = fakeUsage();
  const keysUsed: string[] = [];
  const makeAi: LeadAiFactory = (apiKey) => {
    keysUsed.push(apiKey);
    return ai;
  };
  const lead = new LeadAiService(
    { PAID_CALLS_DISABLED: options.off ?? false, AI_MODEL_SMART: 'claude-sonnet-5-5' },
    fakeKeys(options.key === '' ? {} : { anthropic: options.key ?? 'sk-ant-key' }),
    gate as unknown as PaidCallGate,
    usage as unknown as UsageService,
    makeAi
  );
  return { lead, asked, usage, gate, keysUsed };
}

const who = { workspaceId: '0197a1c2-0000-7000-8000-000000000001' };

describe('LeadAiService', () => {
  it('answers null and asks nothing when paid calls are off or the workspace has no key', async () => {
    const off = service('{"score":90,"reason":"x"}', { off: true });
    expect(await off.lead.scoreCompany('brief', 'plan', { domain: 'a.com' }, who)).toBeNull();
    expect(off.asked).toHaveLength(0);
    const noKey = service('{"score":90,"reason":"x"}', { key: '' });
    expect(await noKey.lead.scoreCompany('brief', 'plan', { domain: 'a.com' }, who)).toBeNull();
    expect(noKey.asked).toHaveLength(0);
  });

  it("refuses to plan a brief without the workspace's Anthropic key, naming the key", async () => {
    const noKey = service('{}', { key: '' });
    await expect(noKey.lead.planBrief('brief', who)).rejects.toMatchObject({ code: 'ANTHROPIC_KEY_MISSING' });
    expect(noKey.asked).toHaveLength(0);
  });

  it("asks with the workspace's own key", async () => {
    const { lead, keysUsed } = service('{"score":77,"reason":"Fits"}', { key: 'sk-ant-mine' });
    await lead.scoreCompany('brief', 'plan', { domain: 'a.com' }, who);
    expect(keysUsed).toEqual(['sk-ant-mine']);
  });

  it('validates the answer with zod and writes a ledger row costed from the tokens', async () => {
    const { lead, usage, gate } = service('{"score":77,"reason":"Fits the brief"}');
    expect(await lead.scoreCompany('brief', 'plan', { domain: 'a.com' }, who)).toEqual({
      score: 77,
      reason: 'Fits the brief',
    });
    expect(gate.opened).toEqual(['claude']);
    expect(usage.rows).toEqual([
      expect.objectContaining({
        provider: 'claude',
        op: 'score',
        costMicroUsd: 4500,
        result: 'answered',
        inputTokens: 1000,
        outputTokens: 100,
      }),
    ]);
  });

  it('treats a bad answer as no answer but still records the spend', async () => {
    const { lead, usage } = service('{"score":"high"}');
    expect(await lead.scoreCompany('brief', 'plan', { domain: 'a.com' }, who)).toBeNull();
    expect(usage.rows[0]).toMatchObject({ result: 'unusable' });
    const refused = service(null);
    expect(await refused.lead.openingLines('brief', { companyDomain: 'a.com', reason: 'r' }, who)).toBeNull();
    const failed = service(new Error('overloaded'));
    expect(await failed.lead.planBrief('brief', who)).toBeNull();
    expect(failed.usage.rows).toHaveLength(0);
  });

  it('never lets the AI name a person: an index outside the shortlist is refused, one candidate needs no call', async () => {
    const roles = { departments: [], seniority: ['senior' as const], titles: [] };
    const bad = service('{"ranked":[5]}');
    expect(await bad.lead.rankPeople('plan', roles, [{ index: 0 }, { index: 1 }], who)).toBeNull();
    const good = service('{"ranked":[1,0]}');
    expect(await good.lead.rankPeople('plan', roles, [{ index: 0 }, { index: 1 }], who)).toEqual([1, 0]);
    const single = service('{"ranked":[0]}');
    expect(await single.lead.rankPeople('plan', roles, [{ index: 0 }], who)).toEqual([0]);
    expect(single.asked).toHaveLength(0);
  });
});
