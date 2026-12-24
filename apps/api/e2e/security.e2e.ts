import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, signIn, testIp } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// Limits that sit on every route or on a route that looks things up for the caller (CLAUDE.md, Public routes).

let api: TestApi;
let anna: Client;
let campaignId: string;

beforeAll(async () => {
  api = await startTestApi();
  anna = await signIn(api, 'anna.security@example.com', 'Anna Security');
});

afterAll(async () => {
  await api?.app.close();
});

describe('per-address backstop', () => {
  it('answers 429 past the minute allowance for one address and leaves other addresses alone', async () => {
    const flooder = testIp();
    const anonymous = new Client(api);
    let last = 0;
    for (let i = 0; i < 1501; i++) last = (await anonymous.get('/me', flooder)).status;

    expect(last).toBe(429);
    expect((await anonymous.get('/me', testIp())).status).toBe(401);
  });
});

describe('POST /campaigns/:id/leads/import', () => {
  it('limits how often a workspace can send a file', async () => {
    const created = await anna.post('/campaigns', {
      name: 'Import limit',
      steps: [{ offsetDays: 0, subject: 'Hello', body: 'Hi there' }],
    });
    campaignId = created.json.id;
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) {
      statuses.push((await anna.post(`/campaigns/${campaignId}/leads/import`, { csv: 'email' })).status);
    }

    expect(statuses.slice(0, 30).every((status) => status === 201)).toBe(true);
    expect(statuses[30]).toBe(429);
  });
});
