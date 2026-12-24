import { MailboxesService } from '@leadoko/application-generic/mailboxes/mailboxes.service';
import type { Prisma } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, openLink, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// POST /mailboxes/bulk: pause, start again and remove many inboxes at once, inside one workspace only.

let api: TestApi;
let anna: Client;
let ben: Client;
let annaWorkspace: string;
let benWorkspace: string;

beforeAll(async () => {
  api = await startTestApi();
  anna = await signIn(api, 'anna.bulk@example.com', 'Anna Bulk');
  ben = await signIn(api, 'ben.bulk@example.com', 'Ben Bulk');
  annaWorkspace = (await anna.get('/workspaces/current')).json.id;
  benWorkspace = (await ben.get('/workspaces/current')).json.id;
});

afterAll(async () => {
  await api?.app.close();
});

const db = () => testDb(api);

async function seedMailbox(
  workspaceId: string,
  address: string,
  extra: Partial<Prisma.MailboxUncheckedCreateInput> = {}
) {
  const created = await db().mailbox.create({
    data: {
      workspaceId,
      address,
      kind: 'client',
      provider: 'google',
      auth: 'app_password',
      status: 'warming',
      ...extra,
    },
  });
  return created.id;
}

const stored = (workspaceId: string, id: string) => db().mailbox.findFirst({ where: { id, workspaceId } });
const statusOf = async (id: string, workspaceId = annaWorkspace) => (await stored(workspaceId, id))?.status;

describe('POST /mailboxes/bulk', () => {
  it('pauses the ticked inboxes, keeps where they were, and starts them again from there', async () => {
    const warming = await seedMailbox(annaWorkspace, 'warming.bulk@hf-test.co.uk');
    const ready = await seedMailbox(annaWorkspace, 'ready.bulk@hf-test.co.uk', { status: 'ready' });
    const reconnect = await seedMailbox(annaWorkspace, 'reconnect.bulk@hf-test.co.uk', { status: 'reconnect' });

    const paused = await anna.post('/mailboxes/bulk', { action: 'pause', ids: [warming, ready, reconnect] });
    expect(paused.json).toEqual({ count: 2 });
    expect(await statusOf(warming)).toBe('paused');
    expect(await statusOf(ready)).toBe('paused');
    expect(await statusOf(reconnect)).toBe('reconnect');

    // Pausing again changes nothing: the ones already paused are not counted twice.
    expect((await anna.post('/mailboxes/bulk', { action: 'pause', ids: [warming, ready] })).json).toEqual({ count: 0 });

    const started = await anna.post('/mailboxes/bulk', { action: 'start', ids: [warming, ready, reconnect] });
    expect(started.json).toEqual({ count: 2 });
    expect(await statusOf(warming)).toBe('warming');
    expect(await statusOf(ready)).toBe('ready');
    expect((await stored(annaWorkspace, warming))?.customerPause).toBeNull();

    const audit = db().auditEntry;
    const workspaceId = annaWorkspace;
    expect(await audit.count({ where: { workspaceId, action: 'mailbox.paused' } })).toBe(2);
    expect(await audit.count({ where: { workspaceId, action: 'mailbox.started' } })).toBe(1);
  });

  it('never starts an inbox paused because its login failed; that needs signing in again', async () => {
    const failing = await seedMailbox(annaWorkspace, 'failing.bulk@hf-test.co.uk', {
      status: 'paused',
      authFailingSince: new Date(),
    });

    expect((await anna.post('/mailboxes/bulk', { action: 'start', ids: [failing] })).json).toEqual({ count: 0 });
    expect(await statusOf(failing)).toBe('paused');
  });

  it('keeps a customer pause when the company grant recovers', async () => {
    const grantId = newId();
    const byCustomer = await seedMailbox(annaWorkspace, 'grant.customer@hf-test.co.uk', { grantId });
    const byGrant = await seedMailbox(annaWorkspace, 'grant.failed@hf-test.co.uk', { grantId });
    await anna.post('/mailboxes/bulk', { action: 'pause', ids: [byCustomer] });

    const service = api.app.get(MailboxesService);
    await service.setGrantMailboxesPaused(annaWorkspace, grantId, true);
    expect(await statusOf(byGrant)).toBe('paused');
    await service.setGrantMailboxesPaused(annaWorkspace, grantId, false);
    expect(await statusOf(byGrant)).toBe('connected');
    expect(await statusOf(byCustomer)).toBe('paused');
  });

  it('acts on every inbox matching a filter, and removes through the single disconnect', async () => {
    const one = await seedMailbox(annaWorkspace, 'filter.one@hf-test.co.uk', { status: 'connected' });
    const two = await seedMailbox(annaWorkspace, 'filter.two@hf-test.co.uk', { status: 'connected' });

    const removed = await anna.post('/mailboxes/bulk', { action: 'remove', filter: { search: 'filter.' } });
    expect(removed.json).toEqual({ count: 2 });
    expect(await stored(annaWorkspace, one)).toBeNull();
    expect(await stored(annaWorkspace, two)).toBeNull();

    const audit = db().auditEntry;
    const workspaceId = annaWorkspace;
    expect(await audit.count({ where: { workspaceId, action: 'mailbox.disconnected', targetId: one } })).toBe(1);
    expect(await audit.count({ where: { workspaceId, action: 'mailbox.disconnected', targetId: two } })).toBe(1);
  });

  it('never reaches another workspace, whether by id or by filter', async () => {
    const bens = await seedMailbox(benWorkspace, 'ben.only@hf-test.co.uk');

    expect((await anna.post('/mailboxes/bulk', { action: 'pause', ids: [bens] })).json).toEqual({ count: 0 });
    expect((await anna.post('/mailboxes/bulk', { action: 'remove', filter: { search: 'ben.only' } })).json).toEqual({
      count: 0,
    });
    expect(await statusOf(bens, benWorkspace)).toBe('warming');
  });

  it('refuses a member who is not an owner or admin, too many ids, an unknown action and a bad id', async () => {
    const invite = await anna.post('/workspaces/current/members', { email: 'mia.bulk@example.com', role: 'member' });
    expect(invite.status).toBe(201);
    await api.linksSent();
    const mia = await openLink(api, api.mailer.lastLinkTo('mia.bulk@example.com'));
    expect((await mia.post('/mailboxes/bulk', { action: 'pause', ids: [newId()] })).status).toBe(403);

    const tooMany = Array.from({ length: 101 }, () => newId());
    expect((await anna.post('/mailboxes/bulk', { action: 'pause', ids: tooMany })).json.code).toBe('VALIDATION_FAILED');
    expect((await anna.post('/mailboxes/bulk', { action: 'delete', ids: tooMany.slice(0, 1) })).json.code).toBe(
      'VALIDATION_FAILED'
    );
    expect((await anna.post('/mailboxes/bulk', { action: 'pause', ids: ['not-an-id'] })).status).toBe(404);
  });
});
