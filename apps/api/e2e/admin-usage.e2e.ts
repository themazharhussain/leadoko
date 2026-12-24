import { acrossWorkspaces } from '@leadoko/application-generic/db/tenancy';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/security.md, Usage: what each workspace's own provider keys spent this month, from our usage ledger.

let api: TestApi;
let staff: Client;
let customer: Client;
let customerWorkspace = '';

beforeAll(async () => {
  api = await startTestApi();
  customer = await signIn(api, 'dora.usage@example.com', 'Dora Customer');
  staff = await signIn(api, 'usage.admin@example.com', 'Staff Person');
  await testDb(api).user.updateMany({ where: { email: 'usage.admin@example.com' }, data: { role: 'super_admin' } });
  const doraId = await userId('dora.usage@example.com');
  const member = await acrossWorkspaces('test: find the customer workspace', () =>
    testDb(api).member.findFirst({ where: { userId: doraId } })
  );
  customerWorkspace = member?.workspaceId ?? '';
});

afterAll(async () => {
  await api?.app.close();
});

async function userId(email: string): Promise<string> {
  return (await testDb(api).user.findFirstOrThrow({ where: { email } })).id;
}

describe('Admin usage', () => {
  it('shows each workspace what its own keys spent this month, to staff only', async () => {
    expect((await customer.get('/admin/usage')).status).toBe(404);
    await testDb(api).usageEntry.createMany({
      data: [
        {
          provider: 'hunter',
          op: 'domain_search',
          billedWorkspaceId: customerWorkspace,
          costMicroUsd: 23_000,
          cached: false,
          result: '3 people',
        },
        {
          provider: 'hunter',
          op: 'domain_search',
          billedWorkspaceId: customerWorkspace,
          costMicroUsd: 0,
          cached: true,
          result: '3 people',
        },
        {
          provider: 'claude',
          op: 'plan',
          billedWorkspaceId: customerWorkspace,
          costMicroUsd: 4_500,
          cached: false,
          result: 'answered',
        },
      ],
    });

    const { monthStart, workspaces } = (await staff.get('/admin/usage')).json;
    expect(Date.parse(monthStart)).not.toBeNaN();
    const row = workspaces.find((each: { workspaceId: string }) => each.workspaceId === customerWorkspace);
    expect(row).toMatchObject({
      name: expect.any(String),
      costMicroUsd: 27_500,
      providers: [
        { provider: 'hunter', paidCalls: 1, cachedCalls: 1, costMicroUsd: 23_000 },
        { provider: 'claude', paidCalls: 1, cachedCalls: 0, costMicroUsd: 4_500 },
      ],
    });
  });
});
