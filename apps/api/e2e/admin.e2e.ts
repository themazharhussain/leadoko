import { grantSuperAdmin, planSuperAdmin, type StaffDeps } from '@leadoko/application-generic/admin/grant-super-admin';
import type { Auth } from '@leadoko/application-generic/auth/auth';
import { AUTH } from '@leadoko/application-generic/auth/auth.tokens';
import { AuditService } from '@leadoko/application-generic/workspaces/audit.service';
import { newId } from '@leadoko/dal/ids';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, forgetLinkLimits, requestLink, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/admin.md: the super_admin role, admin lists and support access. Staff sign in with the emailed link only.

let api: TestApi;
let carol: Client;
let carolWorkspace: string;

beforeAll(async () => {
  api = await startTestApi();
  carol = await signIn(api, 'carol.admin@example.com', 'Carol Customer');
  carolWorkspace = (await carol.get('/workspaces/current')).json.id;
});

afterAll(async () => {
  await api?.app.close();
});

/** Signs in and gives the person the staff role, the way scripts/make-super-admin.ts does. */
async function signInAsStaff(email: string): Promise<Client> {
  const client = await signIn(api, email, 'Staff Person');
  await testDb(api).user.updateMany({ where: { email }, data: { role: 'super_admin' } });
  return client;
}

describe('The admin guard', () => {
  it('hides every admin route from customers, and opens them to staff straight after the emailed link', async () => {
    expect((await carol.get('/admin/overview')).status).toBe(404);
    expect((await carol.get(`/admin/workspaces/${carolWorkspace}/invoices`)).status).toBe(404);
    expect((await carol.post(`/admin/workspaces/${carolWorkspace}/support-session`, { reason: 'Check' })).status).toBe(
      404
    );

    const staff = await signInAsStaff('linkonly.admin@example.com');
    expect((await staff.get('/admin/overview')).status).toBe(200);
    expect((await staff.get('/me')).json).toMatchObject({ user: { role: 'super_admin' }, supportSession: null });
    expect((await carol.get('/me')).json).toMatchObject({ user: { role: 'user' }, supportSession: null });
    expect((await carol.get('/me')).json).not.toHaveProperty('secondFactorVerified');
  });

  it('sends staff sign-in links to the admin dashboard, and customers to their own', async () => {
    await signInAsStaff('lands.admin@example.com');
    // One link a minute per address: the sign-in just above used this minute's.
    await forgetLinkLimits(api);
    await requestLink(api, 'sign-in', { email: 'lands.admin@example.com' });
    const staffLanding = new URL(api.mailer.lastLinkTo('lands.admin@example.com')).searchParams.get('callbackURL');
    expect(new URL(staffLanding ?? '').pathname).toBe('/admin');

    await requestLink(api, 'sign-in', { email: 'carol.admin@example.com' });
    const customerLanding = new URL(api.mailer.lastLinkTo('carol.admin@example.com')).searchParams.get('callbackURL');
    expect(new URL(customerLanding ?? '').pathname).not.toBe('/admin');
  });

  it('has no authenticator code or enrolment routes any more', async () => {
    const staff = await signInAsStaff('nocode.admin@example.com');
    expect((await staff.post('/admin/verify', { code: '123456' })).status).toBe(404);
    expect((await staff.post('/auth/two-factor/enable', {})).status).toBe(404);
    expect((await staff.post('/auth/two-factor/verify-totp', { code: '123456' })).status).toBe(404);
  });
});

describe('Admin lists and support access', () => {
  let staff: Client;

  beforeAll(async () => {
    staff = await signInAsStaff('support.admin@example.com');
  });

  it('counts and lists workspaces with their owner', async () => {
    const overview = (await staff.get('/admin/overview')).json;
    expect(overview).toMatchObject({
      mailboxes: { total: expect.any(Number) },
      domains: { failing: expect.any(Number) },
    });
    expect(overview.workspaces).toBeGreaterThan(0);
    expect(overview.signupsLast7Days).toBeGreaterThan(0);

    const list = (await staff.get('/admin/workspaces?search=CAROL&limit=1')).json;
    expect(list.items).toEqual([
      expect.objectContaining({ id: carolWorkspace, ownerEmail: 'carol.admin@example.com', members: 1 }),
    ]);
    // The admin design's columns: status, plan, emails this period and people interested, with the pill counts.
    expect(list.items[0]).toMatchObject({
      state: 'trial',
      plan: 'Free trial',
      emailsThisMonth: 0,
      emailLimit: 100,
      interested: 0,
      domain: null,
    });
    expect(list.counts).toMatchObject({ all: 1, trial: 1, payment: 0 });
    const onTrial = (await staff.get('/admin/workspaces?search=CAROL&status=trial')).json.items;
    expect(onTrial.map((row: { id: string }) => row.id)).toEqual([carolWorkspace]);
    expect((await staff.get('/admin/workspaces?search=CAROL&status=payment')).json.items).toEqual([]);
    expect((await staff.get('/admin/workspaces?status=everything')).status).toBe(400);

    const detail = (await staff.get(`/admin/workspaces/${carolWorkspace}`)).json;
    expect(detail.members).toEqual([expect.objectContaining({ email: 'carol.admin@example.com', role: 'owner' })]);
    // What the admin design's drawer shows: the plan state, owner, plan and this period's use, never a secret.
    expect(detail).toMatchObject({
      state: 'trial',
      owner: { email: 'carol.admin@example.com' },
      plan: { onTrial: true, emailsPerMonth: 100 },
      usage: { used: 0, allowance: 100 },
      mailboxList: [],
      campaigns: [],
      billing: null,
      mailboxesNeedingHelp: 0,
      campaignsRunning: 0,
    });
    // Carol signed in with the emailed link, so staff see when; a trial has no invoices to read from Stripe.
    expect(Date.parse(detail.owner.lastSignInAt)).toBeGreaterThan(Date.now() - 3_600_000);
    expect((await staff.get(`/admin/workspaces/${carolWorkspace}/invoices`)).json).toEqual({
      items: [],
      nextCursor: null,
    });
    expect((await staff.get(`/admin/workspaces/${newId()}`)).status).toBe(404);
    expect((await staff.get('/admin/workspaces?cursor=forged')).json.code).toBe('INVALID_CURSOR');
  });

  it('lists mailboxes across workspaces with the workspace name and never a secret', async () => {
    await testDb(api).mailbox.create({
      data: {
        workspaceId: carolWorkspace,
        address: 'carol.inbox@gmail.com',
        kind: 'client',
        provider: 'google',
        auth: 'app_password',
        status: 'reconnect',
        secretSealed: 'sealed-value',
      },
    });

    const list = (await staff.get(`/admin/mailboxes?workspaceId=${carolWorkspace}&status=reconnect`)).json;
    expect(list.items).toEqual([
      expect.objectContaining({ address: 'carol.inbox@gmail.com', workspaceId: carolWorkspace }),
    ]);
    expect(list.items[0].workspaceName).toBeTruthy();
    expect(JSON.stringify(list)).not.toContain('sealed-value');
    expect((await staff.get('/admin/mailboxes?workspaceId=nope')).json.code).toBe('VALIDATION_FAILED');
    expect((await staff.get('/admin/domains')).json).toMatchObject({ items: expect.any(Array) });
    expect((await staff.get('/admin/overview')).json.mailboxes.needsAttention).toBeGreaterThan(0);
  });

  it('opens a workspace only through an audited support session, with owner rights, until it ends', async () => {
    const asCarolWorkspace = { 'x-workspace-id': carolWorkspace };
    expect((await staff.get('/mailboxes', asCarolWorkspace)).status).toBe(404);

    const start = (reason: unknown) => staff.post(`/admin/workspaces/${carolWorkspace}/support-session`, { reason });
    // A reason is optional, but one that is given still goes through the same cleaning as any name.
    expect((await start('see https://evil.example')).json.code).toBe('VALIDATION_FAILED');
    const opened = (await start('Customer asked why an inbox stopped sending')).json;
    expect(opened).toMatchObject({ workspaceId: carolWorkspace, workspaceName: expect.any(String) });
    expect((await staff.get('/me')).json.supportSession).toMatchObject({ workspaceId: carolWorkspace });

    expect((await staff.get('/mailboxes', asCarolWorkspace)).status).toBe(200);
    const renamed = await staff.request('PATCH', '/workspaces/current', { name: 'Carol Renamed' }, asCarolWorkspace);
    expect(renamed.json.role).toBe('owner');

    expect((await staff.delete('/admin/support-session')).status).toBe(204);
    expect((await staff.delete('/admin/support-session')).status).toBe(204);
    expect((await staff.get('/mailboxes', asCarolWorkspace)).status).toBe(404);
    expect((await staff.get('/me')).json.supportSession).toBeNull();

    const audit = (await staff.get(`/admin/audit-log?workspaceId=${carolWorkspace}`)).json.items;
    const actions = audit.map((entry: { action: string }) => entry.action);
    expect(actions.slice(0, 4)).toEqual([
      'support.session.ended',
      'workspace.renamed',
      'support.request',
      'support.session.started',
    ]);
    for (const entry of audit.slice(0, 4)) expect(entry.userEmail).toBe('support.admin@example.com');
    expect(audit[2].details).toEqual({ method: 'PATCH', route: '/api/v1/workspaces/current' });
    expect(audit[3].details.reason).toBe('Customer asked why an inbox stopped sending');

    const supportOnly = (await staff.get('/admin/audit-log?action=support.session')).json.items;
    expect(supportOnly.every((entry: { action: string }) => entry.action.startsWith('support.session'))).toBe(true);
  });

  it('records a staff download of customer data in the audit trail, and a plain read not at all', async () => {
    const asCarolWorkspace = { 'x-workspace-id': carolWorkspace };
    await staff.post(`/admin/workspaces/${carolWorkspace}/support-session`, {
      reason: 'Customer asked for their numbers',
    });

    expect((await staff.get('/mailboxes', asCarolWorkspace)).status).toBe(200);
    expect((await staff.get('/stats/export.csv', asCarolWorkspace)).status).toBe(200);
    await staff.delete('/admin/support-session');

    const requests = (await staff.get(`/admin/audit-log?workspaceId=${carolWorkspace}&action=support.request`)).json
      .items;
    const downloads = requests.filter((entry: { details: { route: string } }) =>
      entry.details.route.endsWith('/export.csv')
    );
    expect(downloads).toHaveLength(1);
    expect(downloads[0].details).toEqual({ method: 'GET', route: '/api/v1/stats/export.csv' });
    expect(requests.some((entry: { details: { route: string } }) => entry.details.route.endsWith('/mailboxes'))).toBe(
      false
    );
  });

  it('ends the previous support session when a new one starts', async () => {
    // One click, no reason: still opened, still audited.
    const noReason = await staff.post(`/admin/workspaces/${carolWorkspace}/support-session`, {});
    expect(noReason.json).toMatchObject({ workspaceId: carolWorkspace });
    const latest = (await staff.get(`/admin/audit-log?workspaceId=${carolWorkspace}&action=support.session.started`))
      .json.items[0];
    expect(latest.details).not.toHaveProperty('reason');
    await staff.delete('/admin/support-session');

    const reason = { reason: 'Second look at the same workspace' };
    await staff.post(`/admin/workspaces/${carolWorkspace}/support-session`, reason);
    await staff.post(`/admin/workspaces/${carolWorkspace}/support-session`, reason);

    const actions = (
      await staff.get(`/admin/audit-log?workspaceId=${carolWorkspace}&action=support.session`)
    ).json.items
      .slice(0, 3)
      .map((entry: { action: string }) => entry.action);
    expect(actions).toEqual(['support.session.started', 'support.session.ended', 'support.session.started']);
    await staff.delete('/admin/support-session');
  });
});

describe('Making a super admin (scripts/make-super-admin.ts)', () => {
  const staffDeps = (): StaffDeps => ({
    auth: api.app.get<Auth>(AUTH),
    audit: api.app.get(AuditService),
  });

  it('creates the account for someone who has none, with no customer workspace, and they then sign in as staff', async () => {
    const email = 'new.staff@example.com';
    expect(await planSuperAdmin(staffDeps().auth, email)).toEqual({ kind: 'create' });

    const result = await grantSuperAdmin(staffDeps(), email, { label: 'e2e' });
    expect(result.created).toBe(true);

    const staff = await signIn(api, email);
    const me = (await staff.get('/me')).json;
    expect(me.user.role).toBe('super_admin');
    expect(me.workspaces).toHaveLength(0);
  });

  it('promotes someone who already has an account, and refuses to do it twice', async () => {
    const email = 'existing.staff@example.com';
    await signIn(api, email, 'Existing Person');
    expect(await planSuperAdmin(staffDeps().auth, email)).toMatchObject({ kind: 'grant', from: 'user' });

    const result = await grantSuperAdmin(staffDeps(), email, { label: 'e2e' });
    expect(result.created).toBe(false);
    expect(await planSuperAdmin(staffDeps().auth, email)).toEqual({ kind: 'already' });
    await expect(grantSuperAdmin(staffDeps(), email, { label: 'e2e' })).rejects.toThrow('already super_admin');
  });
});
