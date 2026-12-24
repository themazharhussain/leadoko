import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, openLink, signIn } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// GET and PUT /workspaces/current/business: the name and what they sell, which the writing help reads.

let api: TestApi;
let anna: Client;

beforeAll(async () => {
  api = await startTestApi();
  anna = await signIn(api, 'anna.biz@example.com', 'Anna Business');
});

afterAll(async () => {
  await api?.app.close();
});

describe('Business details', () => {
  it('starts from the workspace name with nothing sold yet, then saves what the owner typed', async () => {
    expect((await anna.get('/workspaces/current/business')).json).toEqual({ name: "Anna's workspace", sell: '' });

    const saved = await anna.put('/workspaces/current/business', {
      name: 'Harbour Media',
      sell: '  We help football clubs find sponsors.  ',
    });
    expect(saved.json).toEqual({ name: 'Harbour Media', sell: 'We help football clubs find sponsors.' });
    expect((await anna.get('/workspaces/current/business')).json).toEqual(saved.json);
    expect((await anna.get('/workspaces/current')).json.name).toBe('Harbour Media');
  });

  it('refuses a name that looks like a link, an essay, and a member who is not an owner or admin', async () => {
    expect((await anna.put('/workspaces/current/business', { name: 'acme.com', sell: '' })).json.code).toBe(
      'VALIDATION_FAILED'
    );
    const essay = 'x'.repeat(1001);
    expect((await anna.put('/workspaces/current/business', { name: 'Harbour', sell: essay })).json.code).toBe(
      'VALIDATION_FAILED'
    );

    await anna.post('/workspaces/current/members', { email: 'mo.biz@example.com', role: 'member' });
    await api.linksSent();
    const mo = await openLink(api, api.mailer.lastLinkTo('mo.biz@example.com'));
    expect((await mo.get('/workspaces/current/business')).status).toBe(200);
    expect((await mo.put('/workspaces/current/business', { name: 'Harbour', sell: 'Boats' })).status).toBe(403);
  });
});
