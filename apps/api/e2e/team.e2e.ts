import { acrossWorkspaces } from '@leadoko/application-generic/db/tenancy';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, openLink, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/sending.md, Team: one workspace per company, one workspace per person, people added by email.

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

  it('answers every address the same way and emails each a link, so an invite never shows who has an account', async () => {
    await signIn(api, 'staff.team@example.com', 'Staff Person');
    await testDb(api).user.updateMany({ where: { email: 'staff.team@example.com' }, data: { role: 'super_admin' } });
    const beforeBen = api.mailer.sentTo('ben.team@example.com').length;
    const beforeStaff = api.mailer.sentTo('staff.team@example.com').length;

    const known = await anna.post('/workspaces/current/members', { email: 'Ben.Team@example.com', role: 'member' });
    const unknown = await anna.post('/workspaces/current/members', { email: 'zed.team@example.com', role: 'member' });
    const staff = await anna.post('/workspaces/current/members', { email: 'staff.team@example.com', role: 'member' });

    for (const reply of [known, unknown, staff]) {
      expect(reply.status).toBe(201);
      expect(Object.keys(reply.json).sort()).toEqual(['email', 'id', 'name', 'role', 'status']);
      expect(reply.json).toMatchObject({ name: '', role: 'member', status: 'invited' });
    }
    expect(api.mailer.sentTo('ben.team@example.com')).toHaveLength(beforeBen + 1);
    expect(api.mailer.sentTo('staff.team@example.com')).toHaveLength(beforeStaff);
    const emails = (await anna.get('/workspaces/current/members')).json.map((row: { email: string }) => row.email);
    expect(emails).not.toContain('staff.team@example.com');
    await anna.delete(`/workspaces/current/invites/${known.json.id}`);
    await anna.delete(`/workspaces/current/invites/${unknown.json.id}`);
  });

  it('refuses to invite someone already on the team, with no invite stored or emailed', async () => {
    const before = api.mailer.sentTo('anna.team@example.com').length;
    const reply = await anna.post('/workspaces/current/members', { email: 'Anna.Team@example.com', role: 'member' });

    expect(reply.status).toBe(400);
    expect(reply.json.message).toBe('That person is already on your team.');
    expect(api.mailer.sentTo('anna.team@example.com')).toHaveLength(before);
    const invited = (await anna.get('/workspaces/current/members')).json.filter(
      (row: { status: string }) => row.status === 'invited'
    );
    expect(invited).toEqual([]);
  });

  it('keeps someone who already has a workspace in it when they open an invite link', async () => {
    await anna.post('/workspaces/current/members', { email: 'ben.team@example.com', role: 'member' });
    const again = await openLink(api, api.mailer.lastLinkTo('ben.team@example.com'));

    expect((await again.get('/me')).json.workspaces).toEqual([expect.objectContaining({ id: benWorkspace })]);
    const invite = (await anna.get('/workspaces/current/members')).json.find(
      (row: { email: string }) => row.email === 'ben.team@example.com'
    );
    await anna.delete(`/workspaces/current/invites/${invite.id}`);
  });

  it('lets an existing account with no workspace join by signing in with the invite link', async () => {
    const hal = await signIn(api, 'hal.team@example.com', 'Hal Team');
    const halId = (await hal.get('/me')).json.user.userId;
    await acrossWorkspaces('test: a person with no workspace', () =>
      testDb(api).member.deleteMany({ where: { userId: halId } })
    );
    await anna.post('/workspaces/current/members', { email: 'hal.team@example.com', role: 'admin' });

    const joined = await openLink(api, api.mailer.lastLinkTo('hal.team@example.com'));
    expect((await joined.get('/me')).json.workspaces).toEqual([
      expect.objectContaining({ id: annaWorkspace, role: 'admin' }),
    ]);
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

    // Invited again: she is already in this workspace, so her role is kept and she just gets a fresh link.
    await anna.post('/workspaces/current/members', { email: 'cara.team@example.com', role: 'member' });
    expect((await cara.get('/me')).json.workspaces).toEqual([expect.objectContaining({ role: 'admin' })]);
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

  it('lets a member read replies but not answer them, mark them handled or use the writing help', async () => {
    const someReply = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    expect((await dan.get('/replies')).status).toBe(200);
    expect((await dan.post(`/replies/${someReply}/handled`)).status).toBe(403);
    expect((await dan.post(`/replies/${someReply}/answer`, { body: 'Hello' })).status).toBe(403);
    expect((await dan.post('/writing/email', {})).status).toBe(403);
    expect((await dan.post('/writing/reply', { replyId: someReply })).status).toBe(403);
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
    expect(actions).toEqual(expect.arrayContaining(['member.invited', 'member.removed']));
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
