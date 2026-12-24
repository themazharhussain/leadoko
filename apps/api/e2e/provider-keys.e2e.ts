import { ProviderKeyStore } from '@leadoko/application-generic/provider-keys/provider-key-store';
import { HTTP_FETCH } from '@leadoko/application-generic/providers/http-fetch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// Each workspace brings its own provider keys: set by owners and admins only, checked with the provider before they
// are saved, sealed at rest, and never returned. The provider is faked: no request ever leaves this test.

const HUNTER_KEY = 'hunter-secret-key-1a2b3c4d5e6f7a8b';
const ANTHROPIC_KEY = 'sk-ant-api03-secret-key-9z8y7x6w5v4u';

// What the fake provider answers to the key check; a test changes it before it runs.
const provider = { status: 200, body: {} as unknown, calls: [] as string[] };

const fakeFetch: typeof fetch = async (input) => {
  provider.calls.push(String(input));
  return new Response(JSON.stringify(provider.body), { status: provider.status });
};

let api: TestApi;
let anna: Client;
let ben: Client;
let annaWorkspace: string;
let benWorkspace: string;

beforeAll(async () => {
  api = await startTestApi([{ provide: HTTP_FETCH, useValue: fakeFetch }]);
  anna = await signIn(api, 'anna.keys@example.com', 'Anna Keys');
  ben = await signIn(api, 'ben.keys@example.com', 'Ben Keys');
  annaWorkspace = (await anna.get('/workspaces/current')).json.id;
  benWorkspace = (await ben.get('/workspaces/current')).json.id;
});

afterAll(async () => {
  await api?.app.close();
});

const annaHeader = () => ({ 'x-workspace-id': annaWorkspace });

describe('PUT /provider-keys/:provider', () => {
  it('lets the owner add a key, shows only its last four characters, and never returns the key', async () => {
    provider.status = 200;
    const saved = await anna.put('/provider-keys/hunter', { apiKey: HUNTER_KEY });
    expect(saved.status).toBe(200);
    expect(saved.json).toMatchObject({ provider: 'hunter', isSet: true, last4: '7a8b', setBy: 'Anna Keys' });
    expect(typeof saved.json.setAt).toBe('string');
    expect(JSON.stringify(saved.json)).not.toContain(HUNTER_KEY);
    expect(provider.calls.at(-1)).toBe('https://api.hunter.io/v2/account');

    const listed = await anna.get('/provider-keys');
    expect(listed.status).toBe(200);
    expect(listed.json.canManage).toBe(true);
    expect(listed.json.items.map((item: { provider: string }) => item.provider)).toEqual([
      'hunter',
      'anthropic',
      'millionverifier',
    ]);
    expect(listed.json.items[0]).toMatchObject({ provider: 'hunter', isSet: true, last4: '7a8b' });
    expect(listed.json.items[1]).toMatchObject({ provider: 'anthropic', isSet: false, last4: null, setBy: null });
    expect(JSON.stringify(listed.json)).not.toContain(HUNTER_KEY);
  });

  it('stores the key sealed, bound to its workspace and provider, so a copied row cannot be opened', async () => {
    const db = testDb(api);
    const row = await db.providerKey.findFirst({
      where: { workspaceId: annaWorkspace, provider: 'hunter' },
      omit: { sealed: false },
    });
    expect(row?.sealed).toBeTruthy();
    expect(row?.sealed).not.toContain(HUNTER_KEY);

    const store = api.app.get(ProviderKeyStore);
    expect(await store.find(annaWorkspace, 'hunter')).toBe(HUNTER_KEY);

    // The same sealed text copied to another workspace, and to another provider, opens nothing.
    await db.providerKey.create({
      data: { workspaceId: benWorkspace, provider: 'hunter', sealed: row?.sealed ?? '', last4: '7a8b', setBy: 'x' },
    });
    await db.providerKey.create({
      data: { workspaceId: annaWorkspace, provider: 'anthropic', sealed: row?.sealed ?? '', last4: '7a8b', setBy: 'x' },
    });
    expect(await store.find(benWorkspace, 'hunter')).toBeNull();
    expect(await store.find(annaWorkspace, 'anthropic')).toBeNull();
    await db.providerKey.deleteMany({ where: { workspaceId: benWorkspace, provider: 'hunter' } });
    await db.providerKey.deleteMany({ where: { workspaceId: annaWorkspace, provider: 'anthropic' } });
  });

  it('writes the audit log without the key, and says replaced when a key is already there', async () => {
    const db = testDb(api);
    const added = await db.auditEntry.findFirst({
      where: { workspaceId: annaWorkspace, action: 'provider_key.added', targetId: 'hunter' },
    });
    expect(added?.details).toEqual({ provider: 'hunter' });

    const replaced = await anna.put('/provider-keys/hunter', { apiKey: `${HUNTER_KEY}-new0` });
    expect(replaced.json).toMatchObject({ isSet: true, last4: 'new0' });
    expect(await db.auditEntry.count({ where: { workspaceId: annaWorkspace, action: 'provider_key.replaced' } })).toBe(
      1
    );

    const entries = await db.auditEntry.findMany({ where: { workspaceId: annaWorkspace } });
    expect(JSON.stringify(entries)).not.toContain('secret-key');
  });

  it('refuses a key the provider does not accept, in plain words and without the provider text', async () => {
    provider.status = 401;
    provider.body = { error: { type: 'authentication_error', message: 'invalid x-api-key: raw provider words' } };
    const refused = await anna.put('/provider-keys/anthropic', { apiKey: ANTHROPIC_KEY });
    expect(refused.status).toBe(400);
    expect(refused.json.code).toBe('PROVIDER_KEY_INVALID');
    expect(refused.json.message).not.toContain('raw provider words');
    expect(refused.json.message).toContain('Settings, API keys');
    expect(JSON.stringify(refused.json)).not.toContain(ANTHROPIC_KEY);
    expect(await testDb(api).providerKey.count({ where: { workspaceId: annaWorkspace, provider: 'anthropic' } })).toBe(
      0
    );

    provider.status = 503;
    const down = await anna.put('/provider-keys/anthropic', { apiKey: ANTHROPIC_KEY });
    expect(down.status).toBe(502);
    expect(down.json.code).toBe('PROVIDER_KEY_CHECK_UNAVAILABLE');
    provider.status = 200;
  });

  it('refuses a key that is too short or holds characters a key never has, before any provider is asked', async () => {
    const before = provider.calls.length;
    expect((await anna.put('/provider-keys/hunter', { apiKey: 'short' })).json.code).toBe('VALIDATION_FAILED');
    expect((await anna.put('/provider-keys/hunter', { apiKey: 'has spaces in it, quite long' })).json.code).toBe(
      'VALIDATION_FAILED'
    );
    expect((await anna.put('/provider-keys/hunter', {})).json.code).toBe('VALIDATION_FAILED');
    expect((await anna.put('/provider-keys/stripe', { apiKey: HUNTER_KEY })).json.code).toBe('NOT_FOUND');
    expect(provider.calls).toHaveLength(before);
  });
});

describe('who can see and change keys', () => {
  let cara: Client;

  beforeAll(async () => {
    cara = await signIn(api, 'cara.keys@example.com', 'Cara Keys');
    const me = (await cara.get('/me')).json.user.userId;
    await testDb(api).member.create({ data: { workspaceId: annaWorkspace, userId: me, role: 'member' } });
  });

  it('shows a member the status only, and refuses to set or remove a key', async () => {
    const seen = await cara.get('/provider-keys', annaHeader());
    expect(seen.status).toBe(200);
    expect(seen.json.canManage).toBe(false);
    expect(seen.json.items[0]).toMatchObject({ provider: 'hunter', isSet: true, last4: 'new0' });
    expect(JSON.stringify(seen.json)).not.toContain('secret-key');

    const calls = provider.calls.length;
    expect((await cara.request('PUT', '/provider-keys/hunter', { apiKey: ANTHROPIC_KEY }, annaHeader())).status).toBe(
      403
    );
    expect((await cara.delete('/provider-keys/hunter', annaHeader())).status).toBe(403);
    expect(provider.calls).toHaveLength(calls);
    expect(await testDb(api).providerKey.count({ where: { workspaceId: annaWorkspace, provider: 'hunter' } })).toBe(1);
  });

  it('answers 404 to a person outside the workspace, whatever they try', async () => {
    expect((await ben.get('/provider-keys', annaHeader())).status).toBe(404);
    expect((await ben.request('PUT', '/provider-keys/hunter', { apiKey: ANTHROPIC_KEY }, annaHeader())).status).toBe(
      404
    );
    expect((await ben.delete('/provider-keys/hunter', annaHeader())).status).toBe(404);
  });

  it('keeps one workspace’s keys out of another’s list', async () => {
    const own = await ben.get('/provider-keys');
    expect(own.json.items.every((item: { isSet: boolean }) => !item.isSet)).toBe(true);
  });

  it('needs a signed-in person', async () => {
    const stranger = await signIn(api, 'dan.keys@example.com', 'Dan Keys');
    expect((await stranger.get('/provider-keys')).status).toBe(200);
    expect((await new (stranger.constructor as new (api: TestApi) => Client)(api).get('/provider-keys')).status).toBe(
      401
    );
  });
});

describe('DELETE /provider-keys/:provider', () => {
  it('removes the stored key at once and says so in the audit log', async () => {
    const removed = await anna.delete('/provider-keys/hunter');
    expect(removed.status).toBe(200);
    expect(removed.json).toEqual({ provider: 'hunter', isSet: false, last4: null, setBy: null, setAt: null });
    expect(await testDb(api).providerKey.count({ where: { workspaceId: annaWorkspace, provider: 'hunter' } })).toBe(0);
    expect(
      await testDb(api).auditEntry.count({ where: { workspaceId: annaWorkspace, action: 'provider_key.removed' } })
    ).toBe(1);
    // Removing a key that is not there changes nothing and adds no audit row.
    expect((await anna.delete('/provider-keys/hunter')).status).toBe(200);
    expect(
      await testDb(api).auditEntry.count({ where: { workspaceId: annaWorkspace, action: 'provider_key.removed' } })
    ).toBe(1);
  });
});

describe('saving is rate limited', () => {
  it('answers 429 after too many tries in a short time, per workspace', async () => {
    const eve = await signIn(api, 'eve.keys@example.com', 'Eve Keys');
    provider.status = 401;
    let last = 0;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      last = (await eve.put('/provider-keys/millionverifier', { apiKey: `mv-guess-0123456789-${attempt}` })).status;
    }
    expect(last).toBe(429);
    provider.status = 200;
  });
});
