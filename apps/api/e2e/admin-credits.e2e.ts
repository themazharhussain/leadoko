import { HTTP_FETCH } from '@leadoko/application-generic/providers/http-fetch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/admin.md, Credits: each paid provider's balance, read live (faked here), and this month's use from our ledger.

const reply = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

const fakeFetch: typeof fetch = async (input) => {
  const url = String(input);
  if (url.includes('/account')) {
    return reply({
      data: {
        plan_name: 'Growth',
        reset_date: '2026-12-01',
        requests: { credits: { used: 550, available: 10000, remaining: 9450 } },
      },
    });
  }
  if (url.includes('millionverifier') && url.includes('/credits')) return reply({ credits: 4200 });
  throw new Error(`Unexpected request to ${url}`);
};

let api: TestApi;
let staff: Client;
let customer: Client;

beforeAll(async () => {
  // Every provider call is faked above, so the paid-call switch is on whatever the local settings say.
  Object.assign(process.env, {
    HUNTER_API_KEY: 'test-key',
    MILLIONVERIFIER_API_KEY: 'test-key',
    PAID_CALLS_DISABLED: 'false',
  });
  api = await startTestApi([{ provide: HTTP_FETCH, useValue: fakeFetch }]);
  customer = await signIn(api, 'dora.credits@example.com', 'Dora Customer');
  staff = await signIn(api, 'credits.admin@example.com', 'Staff Person');
  await testDb(api).user.updateMany({ where: { email: 'credits.admin@example.com' }, data: { role: 'super_admin' } });
});

afterAll(async () => {
  await api?.app.close();
});

describe('Admin credits', () => {
  it('shows what each provider has left and what we used this month, to staff only', async () => {
    expect((await customer.get('/admin/credits')).status).toBe(404);
    const before = (await staff.get('/admin/credits')).json.providers;
    const paidBefore = before.find((row: { provider: string }) => row.provider === 'hunter').paidCalls;
    await testDb(api).usageEntry.createMany({
      data: [
        { provider: 'hunter', op: 'domain_search', costMicroUsd: 34_000, cached: false, result: '3 people' },
        { provider: 'hunter', op: 'domain_search', costMicroUsd: 0, cached: true, result: '3 people' },
      ],
    });

    const { providers } = (await staff.get('/admin/credits')).json;
    expect(providers.find((row: { provider: string }) => row.provider === 'hunter')).toMatchObject({
      paidCalls: paidBefore + 1,
      balance: { left: 9450, total: 10000, used: 550, resetsAt: '2026-12-01', plan: 'Growth' },
      balanceMissing: null,
    });
    expect(providers.find((row: { provider: string }) => row.provider === 'millionverifier')).toMatchObject({
      balance: { left: 4200 },
    });
    // Anthropic has no balance to ask for: use only.
    expect(providers.find((row: { provider: string }) => row.provider === 'claude')).toMatchObject({
      balance: null,
      balanceMissing: 'not_offered',
    });
  });
});
