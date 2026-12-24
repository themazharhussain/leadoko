import { signOpenTicket } from '@leadoko/application-generic/campaigns/open-ticket';
import { APP_CONFIG } from '@leadoko/application-generic/config/config.module';
import { MX_LOOKUP } from '@leadoko/application-generic/mailboxes/domains/mail-provider-lookup.service';
import { OPEN_AUTO_WITHIN_MS } from '@leadoko/application-generic/sending/limits';
import type { Prisma } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, type Client as ClientType, signIn, testDb, testIp } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/campaigns.md: the campaign and lead routes, against the test database.
// DNS is a fake here, so a lead's mail provider comes from the table below and nothing is looked up.

const MX: Record<string, string[]> = {
  'acme.com': ['aspmx.l.google.com'],
  'bolt.co.uk': ['bolt-co-uk.mail.protection.outlook.com'],
  'fernway.co': ['fernway-co.mail.protection.outlook.com'],
};
const fakeMx = async (domain: string) => ({ hosts: MX[domain] ?? ['mx.somewhere.net'], transient: false });

let api: TestApi;
let anna: ClientType;
let ben: ClientType;
let annaWorkspace: string;
let benWorkspace: string;

const steps = [
  {
    subject: 'Quick one, {{firstName}}',
    body: 'Hi {{firstName}},\n\n{{openingLines}}\n\nWorth a chat?',
    offsetDays: 0,
  },
  { subject: 'Quick one, {{firstName}}', body: 'Just floating this back up.', offsetDays: 3 },
];

beforeAll(async () => {
  api = await startTestApi([{ provide: MX_LOOKUP, useValue: fakeMx }]);
  anna = await signIn(api, 'anna.camp@example.com', 'Anna Campaign');
  ben = await signIn(api, 'ben.camp@example.com', 'Ben Campaign');
  annaWorkspace = (await anna.get('/workspaces/current')).json.id;
  benWorkspace = (await ben.get('/workspaces/current')).json.id;
});

afterAll(async () => {
  await api?.app.close();
});

async function seedMailbox(workspaceId: string, address: string) {
  const created = await testDb(api).mailbox.create({
    data: { workspaceId, address, kind: 'client', provider: 'google', auth: 'app_password', status: 'ready' },
  });
  return created.id;
}

describe('campaigns', () => {
  it('creates a draft, lists it, reads it and changes it; another workspace sees 404', async () => {
    const created = await anna.post('/campaigns', { name: 'Gyms in Leeds', steps });
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({ name: 'Gyms in Leeds', status: 'draft', mailboxIds: [], openTracking: false });
    expect(created.json.counts).toEqual({ queued: 0, active: 0, replied: 0, bounced: 0, opted_out: 0, finished: 0 });
    const id = created.json.id;

    expect((await anna.get('/campaigns')).json.items.map((c: { id: string }) => c.id)).toContain(id);
    expect((await anna.get(`/campaigns/${id}`)).json.name).toBe('Gyms in Leeds');
    expect((await anna.patch(`/campaigns/${id}`, { name: 'Gyms in Leeds and York' })).json.name).toBe(
      'Gyms in Leeds and York'
    );

    expect((await ben.get(`/campaigns/${id}`)).status).toBe(404);
    expect((await ben.patch(`/campaigns/${id}`, { name: 'Mine now' })).status).toBe(404);
    expect((await ben.delete(`/campaigns/${id}`)).status).toBe(404);
    expect((await ben.get('/campaigns')).json.items).toEqual([]);
  });

  it('refuses an unknown merge tag, a name that looks like a link, and a mailbox from another workspace', async () => {
    const badTag = await anna.post('/campaigns', { name: 'X', steps: [{ ...steps[0], body: 'Hi {{frstName}}' }] });
    expect(badTag.json.code).toBe('VALIDATION_FAILED');
    expect((await anna.post('/campaigns', { name: 'acme.com', steps })).json.code).toBe('VALIDATION_FAILED');
    const bensMailbox = await seedMailbox(benWorkspace, 'ben.ready@bolt.co.uk');
    expect((await anna.post('/campaigns', { name: 'X', steps, mailboxIds: [bensMailbox] })).status).toBe(404);
  });

  it('keeps its own send days and hours only inside the safe window, and null goes back to the full one', async () => {
    const id = (await anna.post('/campaigns', { name: 'Window', steps })).json.id;
    const narrowed = await anna.patch(`/campaigns/${id}`, { sendWindow: { days: [2, 4], fromHour: 9, untilHour: 17 } });
    expect(narrowed.json.sendWindow).toEqual({ days: [2, 4], fromHour: 9, untilHour: 17 });
    expect((await anna.get(`/campaigns/${id}`)).json.sendWindow).toEqual({ days: [2, 4], fromHour: 9, untilHour: 17 });

    const weekend = await anna.patch(`/campaigns/${id}`, { sendWindow: { days: [6], fromHour: 9, untilHour: 17 } });
    expect(weekend.json.code).toBe('VALIDATION_FAILED');
    const early = await anna.patch(`/campaigns/${id}`, { sendWindow: { days: [1], fromHour: 7, untilHour: 17 } });
    expect(early.json.code).toBe('VALIDATION_FAILED');
    const late = await anna.patch(`/campaigns/${id}`, { sendWindow: { days: [1], fromHour: 9, untilHour: 19 } });
    expect(late.json.code).toBe('VALIDATION_FAILED');
    const inverted = await anna.patch(`/campaigns/${id}`, { sendWindow: { days: [1], fromHour: 12, untilHour: 10 } });
    expect(inverted.json.code).toBe('VALIDATION_FAILED');

    expect((await anna.patch(`/campaigns/${id}`, { sendWindow: null })).json.sendWindow).toBeUndefined();
  });

  it('keeps names unique in a workspace: numbers a new one, refuses a rename, frees a deleted one', async () => {
    const first = (await anna.post('/campaigns', { name: 'Dorset salons', steps })).json;
    const second = (await anna.post('/campaigns', { name: 'dorset  SALONS', steps })).json;
    expect(second.name).toBe('dorset SALONS (2)');

    const other = (await anna.post('/campaigns', { name: 'Bristol cafes', steps })).json;
    const rename = await anna.patch(`/campaigns/${other.id}`, { name: 'Dorset Salons' });
    expect(rename.status).toBe(409);
    expect(rename.json.message).toBe('You already have a campaign called “Dorset Salons”. Choose another name.');

    // Ben's workspace has its own names.
    expect((await ben.post('/campaigns', { name: 'Dorset salons', steps })).json.name).toBe('Dorset salons');

    expect((await anna.delete(`/campaigns/${first.id}`)).status).toBe(204);
    expect((await anna.patch(`/campaigns/${other.id}`, { name: 'Dorset salons' })).json.name).toBe('Dorset salons');
    for (const id of [second.id, other.id]) await anna.delete(`/campaigns/${id}`);
  });

  it('saves follow-ups without a subject (they answer in the thread), never a first email without one', async () => {
    const followUpNoSubject = [steps[0], { ...steps[1], subject: '' }];
    expect((await anna.post('/campaigns', { name: 'Thread only', steps: followUpNoSubject })).status).toBe(201);
    const introNoSubject = [{ ...steps[0], subject: '' }, steps[1]];
    expect((await anna.post('/campaigns', { name: 'No subject', steps: introNoSubject })).json.code).toBe(
      'VALIDATION_FAILED'
    );
  });

  it('starts only with a mailbox and a first email, pauses, and deletes (sending stops)', async () => {
    const id = (await anna.post('/campaigns', { name: 'Start me', steps })).json.id;
    const all = (await anna.post('/campaigns', { name: 'No account yet', steps, sendFrom: 'all' })).json.id;
    expect((await anna.post(`/campaigns/${all}/start`)).json.code).toBe('CAMPAIGN_NO_EMAIL_ACCOUNT');
    await anna.delete(`/campaigns/${all}`);
    const noMailbox = await anna.post(`/campaigns/${id}/start`);
    expect(noMailbox.json.code).toBe('VALIDATION_FAILED');
    expect(noMailbox.json.message).toContain('email account');

    const mailboxId = await seedMailbox(annaWorkspace, 'anna.ready@acme.com');
    await anna.patch(`/campaigns/${id}`, { mailboxIds: [mailboxId] });
    // Nobody to email and no brief to find anyone: starting would say "Flying" and never send.
    const nobody = await anna.post(`/campaigns/${id}/start`);
    expect(nobody.json.message).toBe(
      'Add people from a spreadsheet, or tell us who you want to reach, before you start.'
    );

    await anna.post(`/campaigns/${id}/leads/import`, { csv: 'email,first name\nstart.me@acme.com,Sam' });
    expect((await anna.post(`/campaigns/${id}/start`)).json.status).toBe('active');
    expect((await anna.post(`/campaigns/${id}/pause`)).json.status).toBe('paused');

    expect((await anna.delete(`/campaigns/${id}`)).status).toBe(204);
    expect((await anna.get(`/campaigns/${id}`)).status).toBe(404);
  });

  it('sends from every ready inbox with sendFrom all, and reads an older campaign as chosen', async () => {
    const older = (await anna.post('/campaigns', { name: 'Older', steps })).json;
    expect(older.sendFrom).toBe('chosen');

    const all = (await anna.post('/campaigns', { name: 'All inboxes', steps, sendFrom: 'all' })).json;
    expect(all).toMatchObject({ sendFrom: 'all', mailboxIds: [] });
    // Anna seeded a ready inbox in the test above, so "all" has something to send from without choosing any.
    await anna.post(`/campaigns/${all.id}/leads/import`, { csv: 'email,first name\nall.inboxes@acme.com,Ali' });
    expect((await anna.post(`/campaigns/${all.id}/start`)).json.status).toBe('active');

    const chosen = (await anna.patch(`/campaigns/${all.id}`, { sendFrom: 'chosen' })).json;
    expect(chosen.sendFrom).toBe('chosen');
    expect((await anna.post(`/campaigns/${all.id}/start`)).json.code).toBe('VALIDATION_FAILED');
    expect((await anna.post('/campaigns', { name: 'X', steps, sendFrom: 'some' })).json.code).toBe('VALIDATION_FAILED');
  });

  it('counts how it is going from its own leads and replies', async () => {
    const id = (await anna.post('/campaigns', { name: 'Numbers', steps })).json.id;
    const db = testDb(api);
    const workspaceId = annaWorkspace;
    const campaignId = id;
    const base = {
      workspaceId,
      campaignId,
      verification: 'valid' as const,
      source: 'csv' as const,
      companyDomain: 'acme.com',
    };
    await db.lead.create({ data: { ...base, email: 'queued@acme.com' } });
    await db.lead.create({ data: { ...base, email: 'sent@acme.com', status: 'active', lastSentAt: new Date() } });
    await db.lead.create({
      data: {
        ...base,
        email: 'opened@acme.com',
        status: 'active',
        lastSentAt: new Date(),
        openedAt: new Date(),
      },
    });
    const replied = await db.lead.create({
      data: { ...base, email: 'back@acme.com', status: 'replied', lastSentAt: new Date() },
    });
    await db.inboundMessage.create({
      data: {
        workspaceId,
        mailboxId: newId(),
        kind: 'reply',
        providerMessageId: `numbers-${id}`,
        placement: 'inbox',
        outboundKey: `campaign:${id}:${replied.id}:0`,
        receivedAt: new Date(),
        excerpt: 'Yes please',
      },
    });

    const view = (await anna.get(`/campaigns/${id}`)).json;
    expect(view.stats).toEqual({ emailed: 3, opened: 1, replied: 1, interested: 1 });
    expect(view.openTracking).toBe(false);
    const people = (await anna.get(`/campaigns/${id}/leads`)).json.items;
    expect(people.find((p: { email: string }) => p.email === 'opened@acme.com').openedAt).toBeDefined();
  });

  it('counts opens only from the pixel of a real send, only by a person, and always answers the same gif', async () => {
    const id = (await anna.post('/campaigns', { name: 'Opens', steps })).json.id;
    expect((await anna.patch(`/campaigns/${id}`, { openTracking: true })).json.openTracking).toBe(true);
    expect((await anna.get(`/campaigns/${id}`)).json.openTracking).toBe(true);

    const db = testDb(api);
    const workspaceId = annaWorkspace;
    const campaignId = id;
    const sentAt = new Date(Date.now() - 2 * OPEN_AUTO_WITHIN_MS);
    const lead = await db.lead.create({
      data: {
        workspaceId,
        campaignId,
        verification: 'valid',
        source: 'csv',
        companyDomain: 'acme.com',
        email: 'opens@acme.com',
        status: 'active',
        lastSentAt: sentAt,
      },
    });
    const makeSend = (step: number, extra: Partial<Prisma.CampaignSendUncheckedCreateInput>) =>
      db.campaignSend.create({
        data: {
          workspaceId,
          campaignId,
          leadId: lead.id,
          step,
          mailboxId: newId(),
          outboundKey: `campaign:${id}:${lead.id}:${step}`,
          day: '2026-11-03',
          dueAt: sentAt,
          state: 'sent',
          sentAt,
          ...extra,
        },
      });
    const person = await makeSend(0, {});
    const fresh = await makeSend(1, { sentAt: new Date() });
    const secret = api.app.get<{ LINK_SIGNING_SECRET: string }>(APP_CONFIG).LINK_SIGNING_SECRET;
    const pixel = (ticket: string) => new Client(api).get(`/t/o/${ticket}`, testIp());

    const good = await pixel(`${signOpenTicket(person.id, secret)}.gif`);
    expect(good.status).toBe(200);
    const bad = await pixel('not-a-ticket.gif');
    expect(bad.status).toBe(200);
    expect(bad.json).toEqual(good.json);
    const auto = await pixel(signOpenTicket(fresh.id, secret));
    expect(auto.status).toBe(200);
    const unknown = await pixel(`${signOpenTicket(newId(), secret)}.gif`);
    expect(unknown.status).toBe(200);

    expect(await db.campaignSend.findFirst({ where: { id: person.id, workspaceId } })).toMatchObject({ openCount: 1 });
    expect((await db.campaignSend.findFirst({ where: { id: person.id, workspaceId } }))?.openedAt).toBeInstanceOf(Date);
    const machine = await db.campaignSend.findFirst({ where: { id: fresh.id, workspaceId } });
    expect(machine).toMatchObject({ openCount: 1 });
    expect(machine?.openedAt).toBeNull();
    expect(machine?.firstOpenAt).toBeInstanceOf(Date);
    const opened = await db.lead.findFirst({ where: { id: lead.id, workspaceId } });
    expect(opened).toMatchObject({ openCount: 1 });
    expect(opened?.openedAt).toBeInstanceOf(Date);
    expect((await anna.get(`/campaigns/${id}`)).json.stats).toMatchObject({ emailed: 1, opened: 1 });
    // The pixel names Anna's send; Ben's view of his own campaigns knows nothing of it.
    expect((await ben.get('/campaigns')).json.items.every((c: { stats: { opened: number } }) => !c.stats.opened)).toBe(
      true
    );
  });

  it('a member who is not an owner or admin can read but not change', async () => {
    const id = (await anna.post('/campaigns', { name: 'Read only', steps })).json.id;
    const invited = await signIn(api, 'cara.camp@example.com', 'Cara Campaign');
    const me = (await invited.get('/me')).json.user.userId;
    await testDb(api).member.create({ data: { workspaceId: annaWorkspace, userId: me, role: 'member' } });
    const headers = { 'x-workspace-id': annaWorkspace };

    expect((await invited.get(`/campaigns/${id}`, headers)).status).toBe(200);
    expect((await invited.post(`/campaigns/${id}/start`, {}, headers)).status).toBe(403);
  });
});

describe('leads', () => {
  it('imports a CSV: adds the new, counts repeats, blocked and locked addresses, and records each mail provider', async () => {
    const id = (await anna.post('/campaigns', { name: 'Import', steps })).json.id;
    await testDb(api).suppression.create({
      data: { workspaceId: annaWorkspace, value: 'blocked@acme.com', kind: 'email', reason: 'manual' },
    });
    await testDb(api).contactLock.create({
      data: { email: 'taken@bolt.co.uk', heldBy: benWorkspace, until: new Date(Date.now() + 86_400_000) },
    });

    const csv = [
      'first name,last name,title,company,website,email',
      'Jane,Cooper,Ops,Acme,acme.com,Juno@Acme.com',
      'Jane,Cooper,Ops,Acme,acme.com,juno@acme.com',
      'Bob,Blocked,,Acme,acme.com,blocked@acme.com',
      'Tom,Taken,,Bolt,bolt.co.uk,taken@bolt.co.uk',
      'Mia,Moss,CEO,Fernway,https://www.fernway.co,maeve@fernway.co',
      'bad row,,,,,not-an-email',
    ].join('\n');
    const imported = await anna.post(`/campaigns/${id}/leads/import`, { csv });
    expect(imported.json).toEqual({ added: 2, duplicate: 1, suppressed: 1, locked: 1, invalid: 1, total: 6 });

    const list = await anna.get(`/campaigns/${id}/leads`);
    const byEmail = Object.fromEntries(list.json.items.map((lead: { email: string }) => [lead.email, lead]));
    expect(byEmail['juno@acme.com']).toMatchObject({
      firstName: 'Jane',
      companyDomain: 'acme.com',
      mailProvider: 'google',
      status: 'queued',
      source: 'csv',
    });
    expect(byEmail['maeve@fernway.co']).toMatchObject({ companyDomain: 'fernway.co', mailProvider: 'microsoft' });
    expect((await anna.get(`/campaigns/${id}`)).json.counts.queued).toBe(2);
    expect((await anna.get(`/campaigns/${id}/leads?status=replied`)).json.items).toEqual([]);
    expect((await anna.get(`/campaigns/${id}/leads?search=maeve`)).json.items).toHaveLength(1);

    // The lock now belongs to Anna, so Ben cannot take the same person for 90 days.
    const bens = (await ben.post('/campaigns', { name: 'Ben import', steps })).json.id;
    expect((await ben.post(`/campaigns/${bens}/leads/import`, { csv: 'email\njuno@acme.com' })).json.locked).toBe(1);

    expect((await ben.get(`/campaigns/${id}/leads`)).status).toBe(404);
    expect((await ben.post(`/campaigns/${id}/leads/import`, { csv })).status).toBe(404);
  });

  it('refuses a CSV with no email column as all invalid, and an empty body', async () => {
    const id = (await anna.post('/campaigns', { name: 'Bad import', steps })).json.id;
    expect((await anna.post(`/campaigns/${id}/leads/import`, { csv: 'name\nBob' })).json).toMatchObject({
      added: 0,
      invalid: 1,
    });
    expect((await anna.post(`/campaigns/${id}/leads/import`, { csv: '' })).status).toBe(400);
  });
});
