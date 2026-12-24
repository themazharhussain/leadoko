import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, openLink, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/portal.md, Team: one workspace per company, one workspace per person, people added by email.

let api: TestApi;
let anna: Client;
let ben: Client;
let cara: Client;
let dan: Client;
let annaWorkspace: string;
let benWorkspace: string;

beforeAll(async () => {
  api = await startTestApi();
  anna = await signIn(api, 'anna.team@example.com', 'Anna Team');
  ben = await signIn(api, 'ben.team@example.com', 'Ben Team');
  annaWorkspace = (await anna.get('/workspaces/current')).json.id;
  benWorkspace = (await ben.get('/workspaces/current')).json.id;
});

// Ben always says which workspace he means, as the frontend does.
const inBens = () => ({ 'x-workspace-id': benWorkspace });

afterAll(async () => {
  await api?.app.close();
});

describe('GET and POST /workspaces/current/members', () => {
  it('lists the owner alone at first, with their name and email but never another workspace', async () => {
    const list = await anna.get('/workspaces/current/members');

    expect(list.json).toEqual([
      expect.objectContaining({ name: 'Anna Team', email: 'anna.team@example.com', role: 'owner', status: 'active' }),
    ]);
    expect((await ben.get('/workspaces/current/members', inBens())).json).toHaveLength(1);
    expect((await ben.get('/workspaces/current/members', { 'x-workspace-id': annaWorkspace })).status).toBe(404);
  });

  it('refuses someone who already has their own workspace, and emails them nothing', async () => {
    const before = api.mailer.sentTo('ben.team@example.com').length;
    const refused = await anna.post('/workspaces/current/members', { email: 'Ben.Team@example.com', role: 'member' });

    expect(refused.status).toBe(409);
    expect(refused.json.code).toBe('MEMBER_HAS_WORKSPACE');
    expect((await ben.get('/me')).json.workspaces).toEqual([expect.objectContaining({ id: benWorkspace })]);
    expect(api.mailer.sentTo('ben.team@example.com')).toHaveLength(before);
  });

  it('never adds Leadoko staff to a customer team, without saying why, and emails them nothing', async () => {
    await signIn(api, 'staff.team@example.com', 'Staff Person');
    await testDb(api).user.updateMany({ where: { email: 'staff.team@example.com' }, data: { role: 'super_admin' } });
    const before = api.mailer.sentTo('staff.team@example.com').length;

    const refused = await anna.post('/workspaces/current/members', { email: 'staff.team@example.com', role: 'admin' });
    expect(refused.status).toBe(409);
    expect(refused.json).toMatchObject({
      code: 'MEMBER_NOT_INVITABLE',
      message: 'This person can’t be added to a workspace. Try a different email address.',
    });
    expect(api.mailer.sentTo('staff.team@example.com')).toHaveLength(before);
    const emails = (await anna.get('/workspaces/current/members')).json.map((row: { email: string }) => row.email);
    expect(emails).not.toContain('staff.team@example.com');
  });

  it('invites someone new: their link creates the account inside this workspace, with no workspace of their own', async () => {
    const invited = await anna.post('/workspaces/current/members', { email: 'cara.team@example.com', role: 'admin' });
    expect(invited.json).toMatchObject({ email: 'cara.team@example.com', role: 'admin', status: 'invited' });
    expect(invited.json.userId).toBeUndefined();
    expect((await anna.get('/workspaces/current/members')).json).toEqual(
      expect.arrayContaining([expect.objectContaining({ email: 'cara.team@example.com', status: 'invited' })])
    );

    cara = await openLink(api, api.mailer.lastLinkTo('cara.team@example.com'));
    const me = (await cara.get('/me')).json;
    expect(me.workspaces).toEqual([expect.objectContaining({ id: annaWorkspace, role: 'admin' })]);

    const team = (await anna.get('/workspaces/current/members')).json;
    expect(team).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ email: 'cara.team@example.com', status: 'active', role: 'admin' }),
      ])
    );
    expect(team.filter((row: { status: string }) => row.status === 'invited')).toEqual([]);

    // Added again: she is already in this workspace, so her role is kept and she just gets a fresh link.
    const again = await anna.post('/workspaces/current/members', { email: 'cara.team@example.com', role: 'member' });
    expect(again.json).toMatchObject({ role: 'admin', status: 'active' });
  });

  it('a new person invited by two workspaces joins only the newest invite', async () => {
    await anna.post('/workspaces/current/members', { email: 'fay.team@example.com', role: 'member' });
    await ben.post('/workspaces/current/members', { email: 'fay.team@example.com', role: 'admin' }, inBens());

    const fay = await openLink(api, api.mailer.lastLinkTo('fay.team@example.com'));
    expect((await fay.get('/me')).json.workspaces).toEqual([
      expect.objectContaining({ id: benWorkspace, role: 'admin' }),
    ]);
  });

  it('refuses a bad address, an owner role, and a member doing the inviting', async () => {
    expect((await anna.post('/workspaces/current/members', { email: 'nope', role: 'member' })).json.code).toBe(
      'VALIDATION_FAILED'
    );
    expect((await anna.post('/workspaces/current/members', { email: 'x@example.com', role: 'owner' })).json.code).toBe(
      'VALIDATION_FAILED'
    );
    await anna.post('/workspaces/current/members', { email: 'dan.team@example.com', role: 'member' });
    dan = await openLink(api, api.mailer.lastLinkTo('dan.team@example.com'));
    // Dan is a member: he can see the team but not add to it.
    const asMember = await dan.post('/workspaces/current/members', { email: 'gus.team@example.com', role: 'member' });
    expect(asMember.status).toBe(403);
    expect(api.mailer.sentTo('gus.team@example.com')).toEqual([]);
  });
});

describe('DELETE /workspaces/current/members/:id and /invites/:id', () => {
  it('removes a member, never the last owner, and only from its own workspace', async () => {
    const team = (await anna.get('/workspaces/current/members')).json;
    const owner = team.find((row: { role: string }) => row.role === 'owner');
    const danRow = team.find((row: { email: string }) => row.email === 'dan.team@example.com');

    expect((await ben.request('DELETE', `/workspaces/current/members/${danRow.id}`, undefined, inBens())).status).toBe(
      404
    );
    expect((await anna.delete(`/workspaces/current/members/${owner.id}`)).json.message).toContain('at least one owner');
    expect((await anna.delete('/workspaces/current/members/not-an-id')).status).toBe(404);

    expect((await anna.delete(`/workspaces/current/members/${danRow.id}`)).status).toBe(204);
    expect((await dan.get('/me')).json.workspaces.map((w: { id: string }) => w.id)).not.toContain(annaWorkspace);
    expect((await anna.delete(`/workspaces/current/members/${danRow.id}`)).status).toBe(404);

    const actions = (
      await testDb(api).auditEntry.findMany({
        where: { workspaceId: annaWorkspace },
        distinct: ['action'],
        select: { action: true },
      })
    ).map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['member.added', 'member.invited', 'member.removed']));
  });

  it('withdraws an invite so the link no longer joins the workspace', async () => {
    const invited = (await anna.post('/workspaces/current/members', { email: 'eve.team@example.com', role: 'member' }))
      .json;

    expect((await ben.request('DELETE', `/workspaces/current/invites/${invited.id}`, undefined, inBens())).status).toBe(
      404
    );
    expect((await anna.delete(`/workspaces/current/invites/${invited.id}`)).status).toBe(204);
    expect((await anna.delete(`/workspaces/current/invites/${invited.id}`)).status).toBe(404);

    // The link still signs Eve in, as any sign-up link would, but into a workspace of her own.
    const eve = await openLink(api, api.mailer.lastLinkTo('eve.team@example.com'));
    expect((await eve.get('/me')).json.workspaces).toEqual([expect.objectContaining({ role: 'owner' })]);
  });
});

describe('POST /workspaces/current/members/:id/owner', () => {
  it('lets only an owner make a member an owner, in its own workspace', async () => {
    const team = (await anna.get('/workspaces/current/members')).json;
    const caraRow = team.find((row: { email: string }) => row.email === 'cara.team@example.com');

    expect((await cara.post(`/workspaces/current/members/${caraRow.id}/owner`, {})).status).toBe(403);
    expect((await ben.post(`/workspaces/current/members/${caraRow.id}/owner`, {}, inBens())).status).toBe(404);
    expect((await anna.post('/workspaces/current/members/not-an-id/owner', {})).status).toBe(404);

    const made = await anna.post(`/workspaces/current/members/${caraRow.id}/owner`, {});
    expect(made.json).toMatchObject({ email: 'cara.team@example.com', role: 'owner', status: 'active' });
    expect((await cara.get('/me')).json.workspaces).toEqual([
      expect.objectContaining({ id: annaWorkspace, role: 'owner' }),
    ]);

    expect(
      await testDb(api).auditEntry.count({ where: { workspaceId: annaWorkspace, action: 'member.made_owner' } })
    ).toBe(1);
  });
});
