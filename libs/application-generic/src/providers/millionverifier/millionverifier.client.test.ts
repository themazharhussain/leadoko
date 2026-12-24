import { describe, expect, it } from 'vitest';
import type { UsageService } from '../../usage/usage.service.js';
import type { PaidCallGate } from '../paid-call-gate.js';
import { fakeDb, fakeGate, fakeUsage, json, scriptedFetch } from '../test-fakes.js';
import { MillionVerifierClient } from './millionverifier.client.js';

const DAY_MS = 86_400_000;
const who = {};

function client(replies: (Response | Error)[], options: { off?: boolean; people?: Record<string, unknown>[] } = {}) {
  const { fetch, requests } = scriptedFetch(replies);
  const gate = fakeGate(options.off);
  const usage = fakeUsage();
  const { db, people } = fakeDb({ people: options.people });
  const verifier = new MillionVerifierClient(
    { MILLIONVERIFIER_API_KEY: 'mv-key' },
    gate as unknown as PaidCallGate,
    usage as unknown as UsageService,
    fetch,
    db
  );
  return { verifier, requests, usage, people };
}

const reply = (result: string, error = '') =>
  json({ email: 'jo@acme.co.uk', quality: 'good', result, resultcode: 1, credits: 100, error, livemode: true });

describe('MillionVerifierClient.verify', () => {
  it('checks once, stores the result on the person, and writes a paid ledger row', async () => {
    const { verifier, requests, usage, people } = client([reply('ok')], { people: [{ email: 'jo@acme.co.uk' }] });
    expect(await verifier.verify('jo@acme.co.uk', who)).toBe('valid');
    expect(requests[0]?.url).toBe(
      'https://api.millionverifier.com/api/v3/?api=mv-key&email=jo%40acme.co.uk&timeout=20'
    );
    expect(people.docs[0]?.verify).toMatchObject({ result: 'valid' });
    expect(usage.rows).toEqual([
      expect.objectContaining({ provider: 'millionverifier', op: 'verify', costMicroUsd: 3_700, result: 'valid' }),
    ]);
  });

  it('reuses a result under 90 days old without a call, and checks again after', async () => {
    const recent = client([], {
      people: [{ email: 'jo@acme.co.uk', verify: { result: 'risky', checkedAt: new Date(Date.now() - 5 * DAY_MS) } }],
    });
    expect(await recent.verifier.verify('jo@acme.co.uk', who)).toBe('risky');
    expect(recent.requests).toHaveLength(0);
    expect(recent.usage.rows[0]).toMatchObject({ cached: true, costMicroUsd: 0 });

    const stale = client([reply('invalid')], {
      people: [{ email: 'jo@acme.co.uk', verify: { result: 'valid', checkedAt: new Date(Date.now() - 95 * DAY_MS) } }],
    });
    expect(await stale.verifier.verify('jo@acme.co.uk', who)).toBe('invalid');
    expect(stale.requests).toHaveLength(1);
  });

  it('never stores unknown, so the address is checked again next time', async () => {
    const { verifier, people } = client([reply('unknown')], { people: [{ email: 'jo@acme.co.uk' }] });
    expect(await verifier.verify('jo@acme.co.uk', who)).toBe('unknown');
    expect(people.docs[0]?.verify).toBeUndefined();
  });

  it('makes no call when paid calls are off, and names a checker failure without its words', async () => {
    const off = client([reply('ok')], { off: true });
    await expect(off.verifier.verify('jo@acme.co.uk', who)).rejects.toMatchObject({ code: 'PAID_CALLS_OFF' });
    expect(off.requests).toHaveLength(0);

    const failed = client([reply('error', 'Insufficient credits')]);
    await expect(failed.verifier.verify('jo@acme.co.uk', who)).rejects.toMatchObject({ code: 'VERIFIER_UNAVAILABLE' });
    expect(failed.usage.rows[0]).toMatchObject({ result: 'failed', costMicroUsd: 0 });

    const down = client([new Error('ETIMEDOUT')]);
    await expect(down.verifier.verify('jo@acme.co.uk', who)).rejects.toMatchObject({ code: 'VERIFIER_UNAVAILABLE' });
  });
});
