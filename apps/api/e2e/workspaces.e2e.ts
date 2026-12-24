import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, signIn } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

let api: TestApi;

beforeAll(async () => {
  api = await startTestApi();
});

afterAll(async () => {
  await api?.app.close();
});

describe('Workspaces', () => {
  it('gives a new person their own workspace, as owner', async () => {
    const anna = await signIn(api, 'anna.ws@example.com', 'Anna Smith');

    const me = await anna.get('/me');
    expect(me.json.user.name).toBe('Anna Smith');
    expect(me.json.workspaces).toEqual([expect.objectContaining({ name: "Anna's workspace", role: 'owner' })]);
  });

  it('renames the workspace, and refuses a name that looks like a link', async () => {
    const anna = await signIn(api, 'anna.ws@example.com');

    expect((await anna.patch('/workspaces/current', { name: 'Acme Ltd' })).json.name).toBe('Acme Ltd');
    const refused = await anna.patch('/workspaces/current', { name: 'acme.com' });
    expect(refused.json.code).toBe('VALIDATION_FAILED');
  });

  it('stores the provider split warm-up pairs by, and refuses shares that do not add up', async () => {
    const anna = await signIn(api, 'anna.ws@example.com');

    expect((await anna.get('/workspaces/current')).json.providerSplit).toBeUndefined();
    const set = await anna.put('/workspaces/current/provider-split', { google: 0.2, microsoft: 0.7, other: 0.1 });
    expect(set.json.providerSplit).toEqual({ google: 0.2, microsoft: 0.7, other: 0.1 });
    expect((await anna.get('/workspaces/current')).json.providerSplit).toEqual({
      google: 0.2,
      microsoft: 0.7,
      other: 0.1,
    });
    const refused = await anna.put('/workspaces/current/provider-split', { google: 0.5, microsoft: 0.5, other: 0.1 });
    expect(refused.json.code).toBe('VALIDATION_FAILED');
    expect(
      (await anna.put('/workspaces/current/provider-split', { google: 1.5, microsoft: -0.5, other: 0 })).status
    ).toBe(400);
  });

  it("answers 404 for another workspace's id, exactly like one that does not exist", async () => {
    const anna = await signIn(api, 'anna.ws@example.com');
    const ben = await signIn(api, 'ben.ws@example.com');
    const annaWorkspace = (await anna.get('/workspaces/current')).json.id;

    expect((await ben.get('/workspaces/current', { 'x-workspace-id': annaWorkspace })).status).toBe(404);
    expect((await ben.get('/workspaces/current', { 'x-workspace-id': 'aaaaaaaaaaaaaaaaaaaaaaaa' })).status).toBe(404);
    expect((await ben.get('/workspaces/current', { 'x-workspace-id': 'not-an-id' })).status).toBe(404);
  });

  it('asks which workspace when a person has two and did not say', async () => {
    const carl = await signIn(api, 'carl.ws@example.com');
    await carl.post('/workspaces', { name: 'Second Co' });

    const reply = await carl.get('/workspaces/current');
    expect(reply.json.code).toBe('VALIDATION_FAILED');
    expect(reply.json.message).toContain('Choose a workspace');
  });

  it('refuses everything without a session', async () => {
    const anonymous = new Client(api);

    expect((await anonymous.get('/me')).status).toBe(401);
    expect((await anonymous.post('/workspaces', { name: 'X' })).status).toBe(401);
  });

  it('every error reply carries a request id and never internal details', async () => {
    const reply = await new Client(api).get('/me');

    expect(reply.json).toEqual({ code: 'UNAUTHENTICATED', message: expect.any(String), requestId: expect.any(String) });
  });
});
