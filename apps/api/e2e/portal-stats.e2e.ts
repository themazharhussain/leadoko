import type { LeadStatus } from '@leadoko/application-generic/leads/lead.schema';
import type { InboundKind } from '@leadoko/application-generic/reading/relevance';
import { COLD_DAILY_LIMIT } from '@leadoko/application-generic/sending/limits';
import type { OutboundPurpose } from '@leadoko/application-generic/sending/outbound-email.schema';
import { addDays } from '@leadoko/application-generic/shared/local-time';
import { todayIn } from '@leadoko/application-generic/stats/periods';
import { WeeklySummaryService } from '@leadoko/application-generic/stats/weekly-summary.service';
import { type Prisma } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { deliverQueuedEmails } from './system-emails.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/sending.md: the numbers, alerts, domain health, daily limits and the CSV. Every reply is scoped to the
// workspace's own inboxes: Ben's data never appears.

let api: TestApi;
let anna: Client;
let ben: Client;
let annaWorkspace: string;
let benWorkspace: string;
let fresh: string;
let ready: string;
let today: string;

const db = () => testDb(api);

async function plantMailbox(
  workspaceId: string,
  fields: Partial<Prisma.MailboxUncheckedCreateInput> & { address: string }
) {
  const created = await db().mailbox.create({
    data: {
      workspaceId,
      kind: 'client',
      provider: 'google',
      auth: 'app_password',
      status: 'ready',
      ...fields,
    },
  });
  return created.id;
}

async function plantSends(workspaceId: string, mailboxId: string, purpose: OutboundPurpose, day: string, n: number) {
  const sentAt = new Date(`${day}T10:00:00Z`);
  for (let i = 0; i < n; i++) {
    await db().outboundEmailRecord.create({
      data: {
        workspaceId,
        mailboxId,
        key: `${purpose}:${mailboxId}:${day}:${i}`,
        purpose,
        day,
        message: {},
        state: 'sent',
        messageId: `<${purpose}-${mailboxId}-${day}-${i}@test>`,
        sentAt,
      },
    });
  }
}

async function plantInbound(
  workspaceId: string,
  mailboxId: string,
  kind: InboundKind,
  extra: Partial<Prisma.InboundMessageUncheckedCreateInput> = {}
) {
  await db().inboundMessage.create({
    data: {
      workspaceId,
      mailboxId,
      kind,
      providerMessageId: `${kind}-${mailboxId}-${Math.random()}`,
      placement: 'inbox',
      receivedAt: new Date(),
      ...extra,
    },
  });
}

// The day row every confirmed send increments: the number the portal and the admin both read.
async function plantDay(workspaceId: string, mailboxId: string, day: string, counts: { campaignSent?: number }) {
  await db().mailboxDay.create({ data: { workspaceId, mailboxId, day, ...counts } });
}

async function plantCampaignSend(workspaceId: string, mailboxId: string, day: string, step: number) {
  const campaignId = newId();
  const leadId = newId();
  await db().campaignSend.create({
    data: {
      workspaceId,
      campaignId,
      leadId,
      step,
      mailboxId,
      outboundKey: `campaign:${campaignId}:${leadId}:${step}`,
      day,
      dueAt: new Date(`${day}T10:00:00Z`),
      state: 'sent',
      sentAt: new Date(`${day}T10:00:00Z`),
    },
  });
}

async function plantStoppedLead(
  workspaceId: string,
  mailboxId: string,
  status: Extract<LeadStatus, 'replied' | 'bounced' | 'opted_out'>,
  stoppedAt = new Date()
) {
  await db().lead.create({
    data: {
      workspaceId,
      campaignId: newId(),
      mailboxId,
      email: `${status}-${mailboxId}-${Math.random()}@lead.test`,
      companyDomain: 'lead.test',
      verification: 'valid',
      source: 'csv',
      status,
      stopReason: status,
      stoppedAt,
    },
  });
}

beforeAll(async () => {
  api = await startTestApi();
  anna = await signIn(api, 'anna.stats@example.com', 'Anna Stats');
  ben = await signIn(api, 'ben.stats@example.com', 'Ben Stats');
  annaWorkspace = (await anna.get('/workspaces/current')).json.id;
  benWorkspace = (await ben.get('/workspaces/current')).json.id;
  today = todayIn('Europe/London');

  // Ready since today, so it may send 5 campaign emails; the other has been ready for a month, so it may send 30.
  fresh = await plantMailbox(annaWorkspace, { address: 'fresh.stats@gmail.com', readyAt: new Date() });
  ready = await plantMailbox(annaWorkspace, {
    address: 'ready.stats@gmail.com',
    readyAt: new Date(Date.now() - 30 * 86_400_000),
  });
  const bens = await plantMailbox(benWorkspace, { address: 'ben.stats@gmail.com' });

  // Reservations give each inbox its `sentToday`; the day rows and sends rows give the portal its counts.
  await plantSends(annaWorkspace, fresh, 'campaign', today, 3);
  await plantSends(annaWorkspace, ready, 'campaign', today, 2);
  await plantSends(annaWorkspace, ready, 'test', today, 1);
  await plantDay(annaWorkspace, fresh, today, { campaignSent: 3 });
  await plantDay(annaWorkspace, fresh, addDays(today, -1), { campaignSent: 4 });
  await plantDay(annaWorkspace, ready, today, { campaignSent: 2 });
  await plantDay(benWorkspace, bens, today, { campaignSent: 5 });
  await plantCampaignSend(annaWorkspace, ready, today, 0);
  await plantCampaignSend(annaWorkspace, ready, today, 1);
  await plantCampaignSend(benWorkspace, bens, today, 0);

  await plantStoppedLead(annaWorkspace, ready, 'replied');
  await plantStoppedLead(annaWorkspace, ready, 'bounced');
  await plantStoppedLead(annaWorkspace, ready, 'opted_out');
  // Stopped before the window: not counted in the last 30 days.
  await plantStoppedLead(annaWorkspace, ready, 'replied', new Date(`${addDays(today, -40)}T10:00:00Z`));
  await plantStoppedLead(benWorkspace, bens, 'replied');

  const campaign = await db().outboundEmailRecord.findFirst({
    where: { workspaceId: annaWorkspace, mailboxId: ready, purpose: 'campaign' },
  });
  await plantInbound(annaWorkspace, ready, 'reply', { outboundId: campaign?.id });
  await plantInbound(annaWorkspace, ready, 'bounce', { bounceCause: 'reputation_block', outboundId: campaign?.id });
  await plantInbound(benWorkspace, bens, 'bounce');
});

afterAll(async () => {
  await api?.app.close();
});

describe('GET /stats/overview', () => {
  it("counts campaign emails sent today, this week and this month in the workspace's timezone", async () => {
    const overview = (await anna.get('/stats/overview')).json;

    expect(overview.today).toBe(5);
    expect(overview.thisWeek).toBeGreaterThanOrEqual(5);
    expect(overview.thisMonth).toBeGreaterThanOrEqual(5);
    expect(overview.periods.today).toBe(today);
    expect((await ben.get('/stats/overview')).json.today).toBe(5);
    expect((await ben.get('/stats/overview', { 'x-workspace-id': String(annaWorkspace) })).status).toBe(404);
  });
});

describe('GET /stats/inboxes and /stats/export.csv', () => {
  it('gives every inbox its counts and the totals, never another workspace', async () => {
    const stats = (await anna.get('/stats/inboxes?days=30')).json;

    expect(stats.items.map((inbox: { address: string }) => inbox.address).sort()).toEqual([
      'fresh.stats@gmail.com',
      'ready.stats@gmail.com',
    ]);
    const freshRow = stats.items.find((inbox: { id: string }) => inbox.id === String(fresh));
    expect(freshRow).toMatchObject({
      cold: { sent: 0, followUps: 0, replies: 0, bounces: 0, optOuts: 0 },
      sentToday: 3,
      dailyLimit: 5,
    });
    const readyRow = stats.items.find((inbox: { id: string }) => inbox.id === String(ready));
    expect(readyRow).toMatchObject({
      cold: { sent: 1, followUps: 1, replies: 1, bounces: 1, optOuts: 1 },
      sentToday: 2,
      dailyLimit: COLD_DAILY_LIMIT,
    });
    expect(stats.totals).toEqual({ cold: { sent: 1, followUps: 1, replies: 1, bounces: 1, optOuts: 1 } });
    expect(stats).not.toHaveProperty('notTracked');
    expect(stats.items[0]).not.toHaveProperty('secretSealed');
    expect((await anna.get('/stats/inboxes?days=0')).json.code).toBe('VALIDATION_FAILED');
  });

  it('gives one email account on its own, and nothing for another workspace’s', async () => {
    const one = (await anna.get(`/stats/inboxes?days=30&mailboxId=${String(fresh)}`)).json;
    expect(one.items.map((inbox: { id: string }) => inbox.id)).toEqual([String(fresh)]);

    const theirs = (await ben.get(`/stats/inboxes?days=30&mailboxId=${String(fresh)}`)).json;
    expect(theirs.items).toEqual([]);
    expect((await anna.get('/stats/inboxes?mailboxId=nope')).json.code).toBe('VALIDATION_FAILED');
  });

  it('downloads the same numbers as a CSV', async () => {
    const reply = await anna.request('GET', '/stats/export.csv');

    expect(reply.status).toBe(200);
    const text = String(reply.json);
    expect(text.startsWith('Email account,Name,Status,Sent today,Daily limit,Emails sent')).toBe(true);
    expect(text).toContain('Follow-ups,Replies,Bounces,Opt-outs');
    expect(text).toContain('fresh.stats@gmail.com,,ready,3,5,0,');
    expect(text).toContain('ready.stats@gmail.com,,ready,2,30,1,');
    expect(text).toContain('Total (last 30 days),,,5,35,1,');
    expect((await ben.request('GET', '/stats/export.csv')).json).not.toContain('fresh.stats');
  });
});

describe('GET /mailboxes with usage', () => {
  it('gives what each inbox sent and may send today, with its last 7 days', async () => {
    const items = (await anna.get('/mailboxes')).json.items;

    expect(items.find((inbox: { id: string }) => inbox.id === String(fresh))).toMatchObject({
      sentToday: 3,
      dailyLimit: 5,
      sent7d: 7,
      bounces7d: 0,
      replies7d: 0,
    });
    expect(items.find((inbox: { id: string }) => inbox.id === String(ready))).toMatchObject({
      sentToday: 2,
      dailyLimit: COLD_DAILY_LIMIT,
      bounces7d: 0,
      replies7d: 1,
    });
  });
});

describe('GET /domains with health', () => {
  it('is green, amber or red from the records and recent reputation bounces, per workspace', async () => {
    const domains = db().domain;
    const passing = {
      state: 'passing' as const,
      spf: true,
      dkim: true,
      dmarc: true,
      dkimSelectors: [] as string[],
      mx: true,
      problems: [] as string[],
      checkedAt: new Date(),
    };
    const green = await domains.create({
      data: {
        workspaceId: annaWorkspace,
        name: 'green-stats.test',
        provider: 'google',
        dns: passing,
      },
    });
    const amber = await domains.create({
      data: {
        workspaceId: annaWorkspace,
        name: 'amber-stats.test',
        provider: 'google',
        dns: { ...passing, dkim: false },
      },
    });
    const red = await domains.create({
      data: {
        workspaceId: annaWorkspace,
        name: 'red-stats.test',
        provider: 'google',
        dns: { ...passing, state: 'failing', spf: false, problems: ['No SPF record.'] },
      },
    });
    // The ready inbox had a reputation bounce; on this otherwise green domain it turns it amber.
    const blocked = await domains.create({
      data: {
        workspaceId: annaWorkspace,
        name: 'blocked-stats.test',
        provider: 'google',
        dns: passing,
      },
    });
    await db().mailbox.updateMany({ where: { id: ready, workspaceId: annaWorkspace }, data: { domainId: blocked.id } });

    const list = (await anna.get('/domains')).json.items;
    const healthOf = (id: string) => list.find((d: { id: string }) => d.id === String(id))?.health;
    expect(healthOf(green.id)).toBe('green');
    expect(healthOf(amber.id)).toBe('amber');
    expect(healthOf(red.id)).toBe('red');
    expect(healthOf(blocked.id)).toBe('amber');
    expect((await ben.get('/domains')).json.items).toEqual([]);
  });
});

describe('GET /alerts', () => {
  it('says what needs a look in plain words with a next step, from this workspace only', async () => {
    await db().mailbox.updateMany({
      where: { id: fresh, workspaceId: annaWorkspace },
      data: { status: 'paused', health: { coldFactor: 0, band: 'quarantined', reason: 'bounces_high' } },
    });
    await db().healthEvent.create({
      data: { workspaceId: annaWorkspace, mailboxId: ready, type: 'recovered', band: 'healthy', at: new Date() },
    });
    await db().mailbox.updateMany({
      where: { address: 'ben.stats@gmail.com', workspaceId: benWorkspace },
      data: { status: 'reconnect' },
    });

    const { items } = (await anna.get('/alerts')).json;
    expect(items.map((alert: { level: string }) => alert.level)).toEqual(['red', 'red', 'amber', 'amber', 'info']);
    expect(items[0]).toMatchObject({
      level: 'red',
      title: 'Email records broken on red-stats.test',
      text: 'No SPF record.',
    });
    expect(items[1]).toMatchObject({
      level: 'red',
      title: 'Inbox paused: fresh.stats@gmail.com, bounces too high',
      mailboxId: String(fresh),
    });
    expect(items[1].nextStep).toContain('Check the addresses this inbox has been sending to');
    expect(items[4]).toMatchObject({ level: 'info', title: 'Sending back to normal for ready.stats@gmail.com' });
    expect(items.map((alert: { title: string }) => alert.title).join(' ')).not.toContain('ben.stats');

    const bens = (await ben.get('/alerts')).json.items;
    expect(bens).toEqual([
      expect.objectContaining({ level: 'red', title: expect.stringContaining('ben.stats@gmail.com') }),
    ]);
  });
});

describe('Weekly summary', () => {
  it('emails each owner and admin once per week, with last week in the subject', async () => {
    const summary = api.app.get(WeeklySummaryService);
    // Emails queued earlier in this file (the welcome at sign-up) go first, so only the reports are counted below.
    await deliverQueuedEmails(api.app, api.mailer);
    const sentBefore = api.mailer.sentTo('anna.stats@example.com').length;

    expect(await summary.run()).toBeGreaterThanOrEqual(2);
    // The reports are queued; the engine's email worker sends them.
    await deliverQueuedEmails(api.app, api.mailer);
    const email = api.mailer.sentTo('anna.stats@example.com').at(-1);
    expect(email?.subject).toMatch(/^Your week on Leadoko: \d+ people replied$/);
    expect(email?.text).toContain('people replied this week');
    expect(api.mailer.sentTo('anna.stats@example.com')).toHaveLength(sentBefore + 1);

    // Run again the same week: nobody is emailed twice.
    expect(await summary.run()).toBe(0);
    await deliverQueuedEmails(api.app, api.mailer);
    expect(api.mailer.sentTo('anna.stats@example.com')).toHaveLength(sentBefore + 1);
  });
});
