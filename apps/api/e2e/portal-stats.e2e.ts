import type { LeadStatus } from '@leadoko/application-generic/leads/lead.schema';
import type { InboundKind } from '@leadoko/application-generic/reading/relevance';
import { COLD_DAILY_LIMIT } from '@leadoko/application-generic/sending/limits';
import type { OutboundPurpose } from '@leadoko/application-generic/sending/outbound-email.schema';
import { todayIn } from '@leadoko/application-generic/stats/periods';
import { WeeklySummaryService } from '@leadoko/application-generic/stats/weekly-summary.service';
import { addDays } from '@leadoko/application-generic/warmup/shared/local-time';
import { type Prisma } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { deliverQueuedEmails } from './system-emails.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/portal.md: the numbers, alerts, domain health, daily limits and the CSV. Every reply is scoped to the
// workspace's own client inboxes: Ben's data and the seed inbox planted in Anna's workspace never appear.

let api: TestApi;
let anna: Client;
let ben: Client;
let annaWorkspace: string;
let benWorkspace: string;
let warming: string;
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
      status: 'warming',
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
async function plantDay(
  workspaceId: string,
  mailboxId: string,
  day: string,
  counts: { warmupSent?: number; campaignSent?: number }
) {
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

  warming = await plantMailbox(annaWorkspace, {
    address: 'warming.stats@gmail.com',
    warmup: { day: 5, target: 7, mode: 'normal', health: 'normal' },
  });
  ready = await plantMailbox(annaWorkspace, {
    address: 'ready.stats@gmail.com',
    status: 'ready',
    // Ready for a month, so its campaign emails have climbed from 5 a day to the full limit.
    warmup: { day: 25, target: 12, mode: 'normal', readyAt: new Date(Date.now() - 30 * 86_400_000), health: 'normal' },
  });
  // A seed planted in Anna's own workspace, and Ben's inbox: neither may ever show in Anna's numbers.
  // A Yahoo seed, so the admin seed-load test's Google and Microsoft pools (same database) stay its own.
  const seed = await plantMailbox(annaWorkspace, {
    address: 'seed.stats@yahoo.com',
    kind: 'seed',
    provider: 'imap',
    status: 'ready',
  });
  const bens = await plantMailbox(benWorkspace, { address: 'ben.stats@gmail.com' });

  // Reservations give each inbox its `sentToday`; the day rows and sends rows give the portal its counts.
  await plantSends(annaWorkspace, warming, 'warmup', today, 3);
  await plantSends(annaWorkspace, ready, 'campaign', today, 2);
  await plantSends(annaWorkspace, ready, 'test', today, 1);
  await plantDay(annaWorkspace, warming, today, { warmupSent: 3 });
  await plantDay(annaWorkspace, warming, addDays(today, -1), { warmupSent: 4 });
  await plantDay(annaWorkspace, ready, today, { campaignSent: 2 });
  await plantDay(annaWorkspace, seed, today, { warmupSent: 9 });
  await plantDay(benWorkspace, bens, today, { warmupSent: 9, campaignSent: 5 });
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
  const warmupEmail = await db().outboundEmailRecord.findFirst({
    where: { workspaceId: annaWorkspace, mailboxId: warming, purpose: 'warmup' },
  });
  // A reply to a campaign email is a lead's reply (counted above), never warm-up mail received.
  await plantInbound(annaWorkspace, ready, 'reply', { outboundId: campaign?.id });
  await plantInbound(annaWorkspace, warming, 'reply', { outboundId: warmupEmail?.id });
  await plantInbound(annaWorkspace, warming, 'warmup_received');
  await plantInbound(annaWorkspace, ready, 'bounce', { bounceCause: 'reputation_block', outboundId: campaign?.id });
  await plantInbound(benWorkspace, bens, 'bounce');
  await plantInbound(annaWorkspace, seed, 'warmup_received');
});

afterAll(async () => {
  await api?.app.close();
});

describe('GET /stats/overview', () => {
  it("counts warm-up and cold sends today, this week and this month in the workspace's timezone", async () => {
    const overview = (await anna.get('/stats/overview')).json;

    expect(overview.today).toEqual({ warmup: 3, cold: 2 });
    expect(overview.thisMonth.warmup).toBeGreaterThanOrEqual(3);
    expect(overview.thisMonth.cold).toBe(2);
    expect(overview.periods.today).toBe(today);
    expect((await ben.get('/stats/overview')).json.today).toEqual({ warmup: 9, cold: 5 });
    expect((await ben.get('/stats/overview', { 'x-workspace-id': String(annaWorkspace) })).status).toBe(404);
  });
});

describe('GET /stats/inboxes and /stats/export.csv', () => {
  it('gives every client inbox its counts and the totals, never a seed or another workspace', async () => {
    const stats = (await anna.get('/stats/inboxes?days=30')).json;

    expect(stats.items.map((inbox: { address: string }) => inbox.address).sort()).toEqual([
      'ready.stats@gmail.com',
      'warming.stats@gmail.com',
    ]);
    const warmingRow = stats.items.find((inbox: { id: string }) => inbox.id === String(warming));
    expect(warmingRow).toMatchObject({
      warmup: { sent: 7, received: 2 },
      cold: { sent: 0, followUps: 0, replies: 0, bounces: 0, optOuts: 0 },
      sentToday: 3,
      dailyLimit: 7,
      warmupDay: 5,
    });
    expect(warmingRow.fullVolumeOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const readyRow = stats.items.find((inbox: { id: string }) => inbox.id === String(ready));
    expect(readyRow).toMatchObject({
      warmup: { sent: 0, received: 0 },
      cold: { sent: 1, followUps: 1, replies: 1, bounces: 1, optOuts: 1 },
      sentToday: 2,
      dailyLimit: 12 + COLD_DAILY_LIMIT,
    });
    expect(readyRow.fullVolumeOn).toBeUndefined();
    expect(stats.totals).toEqual({
      warmup: { sent: 7, received: 2 },
      cold: { sent: 1, followUps: 1, replies: 1, bounces: 1, optOuts: 1 },
    });
    expect(stats).not.toHaveProperty('notTracked');
    expect(stats.items[0]).not.toHaveProperty('secretSealed');
    expect((await anna.get('/stats/inboxes?days=0')).json.code).toBe('VALIDATION_FAILED');
  });

  it('gives one email account on its own, and nothing for another workspace’s', async () => {
    const one = (await anna.get(`/stats/inboxes?days=30&mailboxId=${String(warming)}`)).json;
    expect(one.items.map((inbox: { id: string }) => inbox.id)).toEqual([String(warming)]);
    expect(one.items[0].warmup).toEqual({ sent: 7, received: 2 });

    const theirs = (await ben.get(`/stats/inboxes?days=30&mailboxId=${String(warming)}`)).json;
    expect(theirs.items).toEqual([]);
    expect((await anna.get('/stats/inboxes?mailboxId=nope')).json.code).toBe('VALIDATION_FAILED');
  });

  it('downloads the same numbers as a CSV', async () => {
    const reply = await anna.request('GET', '/stats/export.csv');

    expect(reply.status).toBe(200);
    const text = String(reply.json);
    expect(text.startsWith('Email account,Name,Status,Warm-up day')).toBe(true);
    expect(text).toContain('warming.stats@gmail.com,,warming,5,,3,7,');
    expect(text).not.toContain('seed.stats');
    expect(text).toContain('Follow-ups,Replies,Bounces,Opt-outs');
    expect(text).toContain('ready.stats@gmail.com,,ready,25,,2,');
    expect(text).toContain('Total (last 30 days),,,,,5,');
    expect((await ben.request('GET', '/stats/export.csv')).json).not.toContain('warming.stats');
  });
});

describe('GET /mailboxes with usage', () => {
  it('sends what each inbox sent today, its limit and its full-volume day', async () => {
    const items = (await anna.get('/mailboxes')).json.items;

    expect(items.find((inbox: { id: string }) => inbox.id === String(warming))).toMatchObject({
      sentToday: 3,
      dailyLimit: 7,
      fullVolumeOn: expect.any(String),
    });
    expect(items.map((inbox: { address: string }) => inbox.address)).not.toContain('seed.stats@yahoo.com');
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
    const warmingRow = await db().mailbox.findFirstOrThrow({ where: { id: warming, workspaceId: annaWorkspace } });
    await db().mailbox.updateMany({
      where: { id: warming, workspaceId: annaWorkspace },
      data: {
        warmup: { ...warmingRow.warmup, health: 'paused' },
        health: { coldFactor: 1, ...warmingRow.health, band: 'quarantined', reason: 'bounces_high' },
      },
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
      title: 'Inbox paused: warming.stats@gmail.com, bounces too high',
      mailboxId: String(warming),
    });
    expect(items[1].nextStep).toContain('Check the addresses this inbox has been sending to');
    expect(items[4]).toMatchObject({ level: 'info', title: 'Warm-up back to normal for ready.stats@gmail.com' });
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
    expect(email?.text).toContain('emails used this month');
    expect(api.mailer.sentTo('anna.stats@example.com')).toHaveLength(sentBefore + 1);

    // Run again the same week: nobody is emailed twice.
    expect(await summary.run()).toBe(0);
    await deliverQueuedEmails(api.app, api.mailer);
    expect(api.mailer.sentTo('anna.stats@example.com')).toHaveLength(sentBefore + 1);
  });
});
