import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { deliverQueuedEmails } from './system-emails.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/security.md, Staff: a super admin adds or removes super admins; nobody else can, and nobody removes themselves.

let api: TestApi;
let staff: Client;
let staffId: string;
let erin: Client;
let erinId: string;

beforeAll(async () => {
  api = await startTestApi();
  staff = await signIn(api, 'staff.admin@example.com', 'Staff Admin');
  staffId = (await staff.get('/me')).json.user.userId;
  erin = await signIn(api, 'erin.customer@example.com', 'Erin Customer');
  erinId = (await erin.get('/me')).json.user.userId;
  await testDb(api).user.updateMany({ where: { email: 'staff.admin@example.com' }, data: { role: 'super_admin' } });
});

afterAll(async () => {
  await api?.app.close();
});

describe('staff', () => {
  it('is a 404 for anyone who is not a super admin', async () => {
    expect((await erin.get('/admin/staff')).status).toBe(404);
    expect((await erin.post('/admin/staff', { email: 'erin.customer@example.com' })).status).toBe(404);
    expect((await erin.delete(`/admin/staff/${staffId}`)).status).toBe(404);
  });

  it('makes someone a super admin, at once, and lists them', async () => {
    const added = await staff.post('/admin/staff', { email: 'Erin.Customer@example.com' });
    expect(added.json).toEqual({ userId: erinId, created: false });
    expect((await erin.get('/admin/staff')).status).toBe(200);
    const emails = (await staff.get('/admin/staff')).json.items.map((row: { email: string }) => row.email);
    expect(emails).toEqual(expect.arrayContaining(['staff.admin@example.com', 'erin.customer@example.com']));
    expect((await staff.post('/admin/staff', { email: 'erin.customer@example.com' })).json.code).toBe(
      'STAFF_ALREADY_SUPER_ADMIN'
    );
  });

  it('files each change as a staff entry, under Leadoko staff, never in a customer workspace', async () => {
    const entries = (await staff.get('/admin/audit-log?action=staff')).json.items;
    const granted = entries.find(
      (entry: { action: string; targetId?: string }) =>
        entry.action === 'user.role.granted' && entry.targetId === erinId
    );
    expect(granted).toMatchObject({ workspaceName: 'Leadoko staff', userEmail: 'staff.admin@example.com' });
    // Erin was a customer before, so she keeps her own workspace.
    expect((await erin.get('/me')).json.workspaces).toHaveLength(1);
  });

  it('makes an account for an email that has none', async () => {
    const added = await staff.post('/admin/staff', { email: 'fresh.superadmin@example.com' });
    expect(added.json).toMatchObject({ created: true });
    // A new super admin is not a customer: no workspace of their own, and they still sign in to admin.
    const newStaff = await signIn(api, 'fresh.superadmin@example.com');
    const me = (await newStaff.get('/me')).json;
    expect(me.user.role).toBe('super_admin');
    expect(me.workspaces).toEqual([]);
    expect((await newStaff.get('/admin/staff')).status).toBe(200);
    // A super admin made here is not a customer: no "Welcome to Leadoko, connect a mailbox" email.
    await deliverQueuedEmails(api.app, api.mailer);
    // A customer who signed up still gets it.
    expect(api.mailer.sentTo('erin.customer@example.com').some((email) => email.subject.startsWith('Welcome'))).toBe(
      true
    );
    expect(
      api.mailer.sentTo('fresh.superadmin@example.com').filter((email) => email.subject.startsWith('Welcome'))
    ).toEqual([]);
    expect((await staff.post('/admin/staff', { email: 'not an email' })).status).toBe(400);
  });

  it('takes the role back at once, but never from yourself', async () => {
    expect((await staff.delete(`/admin/staff/${staffId}`)).json.code).toBe('STAFF_CANNOT_REMOVE_SELF');
    expect((await staff.delete(`/admin/staff/${erinId}`)).json).toEqual({ ok: true });
    // Signed out everywhere, so their next click goes to the sign-in page.
    expect((await erin.get('/me')).status).toBe(401);
    expect((await erin.get('/admin/staff')).status).toBe(401);
    // Signing in again works, as the customer she was, with her workspace; the person who removed her stays signed in.
    erin = await signIn(api, 'erin.customer@example.com');
    expect((await erin.get('/me')).json).toMatchObject({ user: { role: 'user' }, workspaces: [expect.any(Object)] });
    expect((await staff.get('/admin/staff')).status).toBe(200);
    expect((await staff.delete(`/admin/staff/${erinId}`)).status).toBe(404);
    expect((await staff.delete('/admin/staff/not-an-id')).status).toBe(404);
  });
});

describe('pausing a customer', () => {
  it('only staff can pause, with a reason, and the customer and the audit log both see it', async () => {
    const erinWorkspace = (await erin.get('/workspaces/current')).json.id;
    const customer = await signIn(api, 'paused.customer@example.com', 'Paused Customer');
    const workspace = (await customer.get('/workspaces/current')).json.id;

    expect((await customer.post(`/admin/workspaces/${workspace}/pause`, { reason: 'Spam' })).status).toBe(404);
    expect((await staff.post(`/admin/workspaces/${workspace}/pause`, {})).status).toBe(400);
    expect((await staff.post(`/admin/workspaces/${workspace}/pause`, { reason: 'Spam complaints' })).json).toEqual({
      ok: true,
    });
    expect((await staff.post(`/admin/workspaces/${workspace}/pause`, { reason: 'Again' })).json.code).toBe(
      'WORKSPACE_ALREADY_PAUSED'
    );

    expect((await customer.get('/me')).json.workspaces[0]).toMatchObject({ id: workspace, paused: true });
    const detail = (await staff.get(`/admin/workspaces/${workspace}`)).json;
    expect(detail).toMatchObject({
      state: 'paused',
      pause: { by: 'staff.admin@example.com', reason: 'Spam complaints' },
    });
    const staffOnly = (await staff.get('/admin/audit-log?action=staff')).json.items;
    expect(staffOnly).toEqual(
      expect.arrayContaining([expect.objectContaining({ action: 'admin.workspace_paused', workspaceId: workspace })])
    );
    // Another customer is untouched.
    expect(
      (await erin.get('/me')).json.workspaces.find((each: { id: string }) => each.id === erinWorkspace)
    ).not.toHaveProperty('paused');

    expect((await staff.post(`/admin/workspaces/${workspace}/resume`, {})).json).toEqual({ ok: true });
    expect((await staff.post(`/admin/workspaces/${workspace}/resume`, {})).json.code).toBe('WORKSPACE_NOT_PAUSED');
    expect((await customer.get('/me')).json.workspaces[0]).not.toHaveProperty('paused');
    expect((await staff.post('/admin/workspaces/aaaaaaaaaaaaaaaaaaaaaaaa/pause', { reason: 'Spam' })).status).toBe(404);
  });
});
