import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import type { UsageService } from '../../usage/usage.service.js';
import type { PaidCallGate } from '../paid-call-gate.js';
import { fakeDb, fakeGate, fakeKeys, fakeUsage, json, scriptedFetch } from '../test-fakes.js';
import { MillionVerifierClient } from './millionverifier.client.js';

const DAY_MS = 86_400_000;
const WORKSPACE = newId();
const OTHER_WORKSPACE = newId();
const who = { workspaceId: WORKSPACE };

function client(
  replies: (Response | Error)[],
  options: { off?: boolean; emailChecks?: Record<string, unknown>[]; key?: string } = {}
) {
  const { fetch, requests } = scriptedFetch(replies);
  const gate = fakeGate(options.off);
  const usage = fakeUsage();
  const { db, emailChecks } = fakeDb({ emailChecks: options.emailChecks });
  const verifier = new MillionVerifierClient(
    fakeKeys(options.key === '' ? {} : { millionverifier: options.key ?? 'mv-key' }),
    gate as unknown as PaidCallGate,
    usage as unknown as UsageService,
    fetch,
    db
  );
  return { verifier, requests, usage, emailChecks };
}

const reply = (result: string, error = '') =>
  json({ email: 'jo@acme.co.uk', quality: 'good', result, resultcode: 1, credits: 100, error, livemode: true });

describe('MillionVerifierClient.verify', () => {
  it('checks once, stores the result for the workspace, and writes a paid ledger row', async () => {
    const { verifier, requests, usage, emailChecks } = client([reply('ok')]);
    expect(await verifier.verify('jo@acme.co.uk', who)).toBe('valid');
    expect(requests[0]?.url).toBe(
      'https://api.millionverifier.com/api/v3/?api=mv-key&email=jo%40acme.co.uk&timeout=20'
    );
    expect(emailChecks.docs[0]).toMatchObject({ workspaceId: WORKSPACE, email: 'jo@acme.co.uk', result: 'valid' });
    expect(usage.rows).toEqual([
      expect.objectContaining({ provider: 'millionverifier', op: 'verify', costMicroUsd: 3_700, result: 'valid' }),
    ]);
  });

  it('reuses a result under 90 days old without a call, and checks again after', async () => {
    const recent = client([], {
      emailChecks: [
        {
          workspaceId: WORKSPACE,
          email: 'jo@acme.co.uk',
          result: 'risky',
          checkedAt: new Date(Date.now() - 5 * DAY_MS),
        },
      ],
    });
    expect(await recent.verifier.verify('jo@acme.co.uk', who)).toBe('risky');
    expect(recent.requests).toHaveLength(0);
    expect(recent.usage.rows[0]).toMatchObject({ cached: true, costMicroUsd: 0 });

    const stale = client([reply('invalid')], {
      emailChecks: [
        {
          workspaceId: WORKSPACE,
          email: 'jo@acme.co.uk',
          result: 'valid',
          checkedAt: new Date(Date.now() - 95 * DAY_MS),
        },
      ],
    });
    expect(await stale.verifier.verify('jo@acme.co.uk', who)).toBe('invalid');
    expect(stale.requests).toHaveLength(1);
  });

  it('never stores unknown, so the address is checked again next time', async () => {
    const { verifier, emailChecks } = client([reply('unknown')]);
    expect(await verifier.verify('jo@acme.co.uk', who)).toBe('unknown');
    expect(emailChecks.docs).toHaveLength(0);
  });

  it("never reuses another workspace's answer, which was paid for with that workspace's key", async () => {
    const other = client([reply('invalid')], {
      emailChecks: [{ workspaceId: OTHER_WORKSPACE, email: 'jo@acme.co.uk', result: 'valid', checkedAt: new Date() }],
    });
    expect(await other.verifier.verify('jo@acme.co.uk', who)).toBe('invalid');
    expect(other.requests).toHaveLength(1);
  });

  it('refuses with a typed error and calls nothing when the workspace has no MillionVerifier key', async () => {
    const { verifier, requests, usage } = client([reply('ok')], { key: '' });
    await expect(verifier.verify('jo@acme.co.uk', who)).rejects.toMatchObject({ code: 'MILLIONVERIFIER_KEY_MISSING' });
    expect(requests).toHaveLength(0);
    expect(usage.rows).toHaveLength(0);
  });

  // MillionVerifier answers every failure with HTTP 200 and a sentence in `error` (its demo keys, 24 Dec 2026).
  it('tells a refused key and an empty balance apart from the checker being down', async () => {
    const refused = client([reply('error', 'Apikey not found')]);
    await expect(refused.verifier.verify('jo@acme.co.uk', who)).rejects.toMatchObject({ code: 'PROVIDER_KEY_INVALID' });

    const empty = client([reply('error', 'Insufficient credits')]);
    await expect(empty.verifier.verify('jo@acme.co.uk', who)).rejects.toMatchObject({
      code: 'MILLIONVERIFIER_NO_CREDITS',
    });
    expect(empty.usage.rows[0]).toMatchObject({ result: 'failed', costMicroUsd: 0 });
    expect(empty.emailChecks.docs).toHaveLength(0);
  });

  it('names a refused key without the provider words', async () => {
    const { verifier } = client([json({ error: 'nope' }, 401)]);
    await expect(verifier.verify('jo@acme.co.uk', who)).rejects.toMatchObject({ code: 'PROVIDER_KEY_INVALID' });
  });

  it('makes no call when paid calls are off, and names a checker failure without its words', async () => {
    const off = client([reply('ok')], { off: true });
    await expect(off.verifier.verify('jo@acme.co.uk', who)).rejects.toMatchObject({ code: 'PAID_CALLS_OFF' });
    expect(off.requests).toHaveLength(0);

    const failed = client([reply('error', 'Internal error')]);
    await expect(failed.verifier.verify('jo@acme.co.uk', who)).rejects.toMatchObject({ code: 'VERIFIER_UNAVAILABLE' });
    expect(failed.usage.rows[0]).toMatchObject({ result: 'failed', costMicroUsd: 0 });

    const down = client([new Error('ETIMEDOUT')]);
    await expect(down.verifier.verify('jo@acme.co.uk', who)).rejects.toMatchObject({ code: 'VERIFIER_UNAVAILABLE' });
  });
});
