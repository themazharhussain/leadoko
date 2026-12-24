import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, openLink, signIn } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// GET and PUT /workspaces/current/sending-plan: how many emails a day the workspace aims to send. The Email
// accounts page turns it into how many domains and accounts to buy; a first campaign is gated until it is set.

let api: TestApi;
let priya: Client;

beforeAll(async () => {
  api = await startTestApi();
  priya = await signIn(api, 'priya.plan@example.com', 'Priya Plan');
});

afterAll(async () => {
  await api?.app.close();
});

describe('Sending plan', () => {
  it('starts unset, then keeps what the owner saved', async () => {
    expect((await priya.get('/workspaces/current/sending-plan')).json).toEqual({ perDay: null });
    expect((await priya.put('/workspaces/current/sending-plan', { perDay: 1000 })).json).toEqual({ perDay: 1000 });
    expect((await priya.get('/workspaces/current/sending-plan')).json).toEqual({ perDay: 1000 });
  });

  it('refuses nonsense amounts, and a member who is not an owner or admin', async () => {
    expect((await priya.put('/workspaces/current/sending-plan', { perDay: 10 })).json.code).toBe('VALIDATION_FAILED');
    expect((await priya.put('/workspaces/current/sending-plan', { perDay: 2.5 })).json.code).toBe('VALIDATION_FAILED');
    expect((await priya.put('/workspaces/current/sending-plan', { perDay: 200_000 })).json.code).toBe(
      'VALIDATION_FAILED'
    );

    await priya.post('/workspaces/current/members', { email: 'omar.plan@example.com', role: 'member' });
    await api.linksSent();
    const omar = await openLink(api, api.mailer.lastLinkTo('omar.plan@example.com'));
    expect((await omar.get('/workspaces/current/sending-plan')).status).toBe(200);
    expect((await omar.put('/workspaces/current/sending-plan', { perDay: 500 })).status).toBe(403);
  });
});
