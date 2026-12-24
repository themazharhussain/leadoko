import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { CampaignStopsService } from '@leadoko/application-generic/campaigns/campaign-stops.service';
import { verifyOpenTicket } from '@leadoko/application-generic/campaigns/open-ticket';
import { outboundKey } from '@leadoko/application-generic/campaigns/outbound-key';
import { type AppConfig, loadConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { MX_LOOKUP } from '@leadoko/application-generic/mailboxes/domains/mail-provider-lookup.service';
import { QueuesModule } from '@leadoko/application-generic/queues/queues.module';
import { ValkeyModule } from '@leadoko/application-generic/queues/valkey.module';
import type { MailAdapter, MailAdapters } from '@leadoko/application-generic/sending/adapters/adapter';
import { CampaignPlannerService } from '@leadoko/application-generic/sending/campaign-planner.service';
import { CampaignSendService, TooEarlyError } from '@leadoko/application-generic/sending/campaign-send.service';
import { CampaignSendingModule } from '@leadoko/application-generic/sending/campaign-sending.module';
import type { OutboundEmail } from '@leadoko/application-generic/sending/outbound-email';
import { MAIL_ADAPTERS } from '@leadoko/application-generic/sending/send.service';
import { type Campaign, DB, type Db, Prisma } from '@leadoko/dal/db';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// docs/campaigns.md, Sending: the planner reserves due steps for a ready mailbox and the campaign.send job sends
// them through the shared mailbox.send flow, against the test database with the provider replaced. No email leaves.

/** Records every email the "provider" accepted. */
class RecordingAdapter implements MailAdapter {
  readonly sent: OutboundEmail[] = [];

  async send(_context: unknown, email: OutboundEmail, messageId: string) {
    this.sent.push(email);
    return { messageId, providerMessageId: `provider-${this.sent.length}`, threadId: 'thread-1' };
  }
}

const recording = new RecordingAdapter();
const adapters: MailAdapters = { graph: recording, gmailApi: recording, smtp: recording };
// Tuesday 3 November 2026, 09:00 in London.
const MORNING = new Date('2026-11-03T09:00:00Z');

let app: INestApplicationContext;
let planner: CampaignPlannerService;
let sender: CampaignSendService;
let stops: CampaignStopsService;
let db: Db;
let workspaceId: string;
let mailboxId: string;

beforeAll(async () => {
  const config: AppConfig = { ...loadConfig(process.env), SENDING_DISABLED: false };
  const moduleRef = await Test.createTestingModule({
    imports: [ConfigModule, DbModule, ValkeyModule, QueuesModule, CampaignSendingModule],
  })
    .overrideProvider(APP_CONFIG)
    .useValue(config)
    .overrideProvider(MAIL_ADAPTERS)
    .useValue(adapters)
    .overrideProvider(MX_LOOKUP)
    .useValue(async () => ({ hosts: ['aspmx.l.google.com'], transient: false }))
    .compile();
  app = await moduleRef.init();
  planner = app.get(CampaignPlannerService);
  sender = app.get(CampaignSendService);
  stops = app.get(CampaignStopsService);
  db = app.get<Db>(DB);

  const workspace = await db.workspace.create({
    data: { name: 'Sending Co', createdBy: 'user-1', timezone: 'Europe/London' },
  });
  workspaceId = workspace.id;
  const mailbox = await db.mailbox.create({
    data: {
      workspaceId,
      address: `${randomUUID()}@sending.co`,
      displayName: 'Sam Sender',
      kind: 'client',
      provider: 'google',
      auth: 'app_password',
      status: 'ready',
      warmup: { day: 0, target: 0, mode: 'normal', readyAt: new Date('2026-10-01') },
      health: { band: 'healthy', coldFactor: 1 },
    },
  });
  mailboxId = mailbox.id;
});

afterAll(async () => {
  await app?.close();
});

async function seedCampaign(
  leadRows: { email: string; companyDomain: string; firstName?: string }[],
  extra: {
    sendFrom?: 'all' | 'chosen';
    mailboxIds?: string[];
    openTracking?: boolean;
    steps?: Campaign['steps'];
    workspaceId?: string;
  } = {}
) {
  const campaign = await db.campaign.create({
    data: {
      name: 'Test',
      status: 'active',
      mailboxIds: [mailboxId],
      createdBy: 'user-1',
      openTracking: false,
      steps: [
        { subject: 'Quick one, {{firstName}}', body: 'Hi {{firstName}},\n\nWorth a chat?', offsetDays: 0 },
        { subject: 'Quick one, {{firstName}}', body: 'Floating this back up.', offsetDays: 3 },
      ],
      ...extra,
      workspaceId: extra.workspaceId ?? workspaceId,
    },
  });
  for (const row of leadRows) {
    await db.lead.create({
      data: {
        workspaceId: campaign.workspaceId,
        campaignId: campaign.id,
        verification: 'valid',
        source: 'csv',
        ...row,
      },
    });
  }
  return campaign;
}

const leadById = (id: string) => db.lead.findFirst({ where: { id, workspaceId } });

// One new person per company per day holds across the whole workspace, so each test uses companies of its own.
const domain = () => `${randomUUID().slice(0, 8)}.com`;

const jobFor = (campaignId: string, leadId: string, step: number) => ({
  workspaceId,
  campaignId,
  leadId,
  step,
  key: outboundKey({ campaignId, leadId, step }),
});

describe('planner', () => {
  it('reserves new people with one per company, spaced ten minutes apart, once', async () => {
    const campaign = await seedCampaign([
      { email: 'jane@acme.com', companyDomain: 'acme.com', firstName: 'Jane' },
      { email: 'joe@acme.com', companyDomain: 'acme.com', firstName: 'Joe' },
      { email: 'mia@bolt.co.uk', companyDomain: 'bolt.co.uk', firstName: 'Mia' },
    ]);

    expect(await planner.planCampaign(campaign, MORNING)).toBe(2);
    const rows = await db.campaignSend.findMany({
      where: { workspaceId, campaignId: campaign.id },
      orderBy: { dueAt: 'asc' },
    });
    expect(rows.map((row) => row.step)).toEqual([0, 0]);
    expect(rows[1] && rows[0] ? rows[1].dueAt.getTime() - rows[0].dueAt.getTime() : 0).toBeGreaterThanOrEqual(600_000);
    const started = await db.lead.findMany({ where: { workspaceId, campaignId: campaign.id, status: 'active' } });
    expect(started.map((lead) => lead.companyDomain).sort()).toEqual(['acme.com', 'bolt.co.uk']);
    expect(
      started.every((lead) => String(lead.mailboxId) === String(mailboxId) && lead.startedDay === '2026-11-03')
    ).toBe(true);
    const reservation = await db.outboundEmailRecord.findFirst({ where: { workspaceId, key: rows[0]?.outboundKey } });
    expect(reservation).toMatchObject({ purpose: 'campaign', state: 'reserved', day: '2026-11-03' });
    const email = reservation?.message as OutboundEmail;
    expect(email.subject).toMatch(/^Quick one, (Jane|Joe|Mia)$/);
    // A reply opts out, never a link to us: the line, and a mail-app Unsubscribe button that emails the sender.
    expect(email.text).toContain('Just reply and let me know');
    expect(email.text).not.toContain('http');
    expect(email.headers?.['List-Unsubscribe']).toMatch(/^<mailto:.+\?subject=unsubscribe>$/);

    // A second plan in the same tick reserves nothing more: every step is reserved exactly once.
    expect(await planner.planCampaign(campaign, MORNING)).toBe(0);
    expect(await db.campaignSend.count({ where: { workspaceId, campaignId: campaign.id } })).toBe(2);
  });

  it('adds the open pixel only when the campaign counts opens, naming the sends row', async () => {
    const plain = await seedCampaign([{ email: 'plain@acme.com', companyDomain: domain() }]);
    await planner.planCampaign(plain, MORNING);
    const plainRow = await db.campaignSend.findFirst({ where: { workspaceId, campaignId: plain.id } });
    const plainEmail = (await db.outboundEmailRecord.findFirst({ where: { workspaceId, key: plainRow?.outboundKey } }))
      ?.message as OutboundEmail;
    expect(plainEmail.html).not.toContain('/t/o/');

    const counted = await seedCampaign([{ email: 'pixel@acme.com', companyDomain: domain() }], { openTracking: true });
    await planner.planCampaign(counted, MORNING);
    const row = await db.campaignSend.findFirst({ where: { workspaceId, campaignId: counted.id } });
    const email = (await db.outboundEmailRecord.findFirst({ where: { workspaceId, key: row?.outboundKey } }))
      ?.message as OutboundEmail;
    const ticket = email.html?.match(/\/t\/o\/([A-Za-z0-9_-]+)\.gif/)?.[1];
    expect(ticket).toBeDefined();
    expect(verifyOpenTicket(ticket ?? '', loadConfig(process.env).LINK_SIGNING_SECRET)).toBe(String(row?.id));
    expect(email.text).not.toContain('/t/o/');
    // Both reservations are given back, so the mailbox's five new people a day stay for the tests below.
    await db.campaignSend.deleteMany({ where: { workspaceId, campaignId: { in: [plain.id, counted.id] } } });
  });

  it('shares new people evenly between email versions, writes each person their version, and keeps it', async () => {
    const campaign = await seedCampaign(
      [
        { email: 'ava@versions.com', companyDomain: domain(), firstName: 'Ava' },
        { email: 'ben@versions.com', companyDomain: domain(), firstName: 'Ben' },
      ],
      {
        steps: [
          {
            subject: 'Version A for {{firstName}}',
            body: 'Hi {{firstName}}, A.',
            offsetDays: 0,
            versions: [{ subject: 'Version B for {{firstName}}', body: 'Hi {{firstName}}, B.' }],
          },
          { subject: '', body: 'Reminder A.', offsetDays: 3, versions: [{ subject: '', body: 'Reminder B.' }] },
        ],
      }
    );

    expect(await planner.planCampaign(campaign, MORNING)).toBe(2);
    const rows = await db.campaignSend.findMany({ where: { workspaceId, campaignId: campaign.id } });
    expect(rows.map((row) => row.version).sort()).toEqual([0, 1]);
    for (const row of rows) {
      const lead = await leadById(row.leadId);
      expect(lead?.version).toBe(row.version);
      const email = (await db.outboundEmailRecord.findFirst({ where: { workspaceId, key: row.outboundKey } }))
        ?.message as OutboundEmail;
      const letter = row.version === 1 ? 'B' : 'A';
      expect(email.subject).toBe(`Version ${letter} for ${lead?.firstName}`);
      expect(email.text).toContain(`, ${letter}.`);
    }

    // Planning again changes nobody's version.
    expect(await planner.planCampaign(campaign, MORNING)).toBe(0);
    const again = await db.lead.findMany({ where: { workspaceId, campaignId: campaign.id } });
    expect(again.map((lead) => lead.version).sort()).toEqual([0, 1]);
    await db.campaignSend.deleteMany({ where: { workspaceId, campaignId: campaign.id } });
  });

  it('with sendFrom all, plans from every ready inbox in the workspace without any chosen', async () => {
    const campaign = await seedCampaign([{ email: 'all@acme.com', companyDomain: domain(), firstName: 'Al' }], {
      sendFrom: 'all',
      mailboxIds: [],
    });
    expect(await planner.planCampaign(campaign, MORNING)).toBe(1);
    const lead = await db.lead.findFirst({ where: { workspaceId, campaignId: campaign.id } });
    expect(String(lead?.mailboxId)).toBe(String(mailboxId));

    const none = await seedCampaign([{ email: 'nobody@acme.com', companyDomain: domain() }], { mailboxIds: [] });
    expect(await planner.planCampaign(none, MORNING)).toBe(0);
  });

  it('plans nothing on a weekend or from a mailbox that is not ready', async () => {
    const campaign = await seedCampaign([{ email: 'sat@acme.com', companyDomain: domain() }]);
    expect(await planner.planCampaign(campaign, new Date('2026-11-07T10:00:00Z'))).toBe(0);
    await db.mailbox.updateMany({ where: { id: mailboxId, workspaceId }, data: { status: 'warming' } });
    expect(await planner.planCampaign(campaign, MORNING)).toBe(0);
    await db.mailbox.updateMany({ where: { id: mailboxId, workspaceId }, data: { status: 'ready' } });
  });
});

describe('campaign.send', () => {
  it('never sends early, then sends, threads the follow-up and counts the day', async () => {
    const campaign = await seedCampaign([{ email: 'tim@acme.com', companyDomain: domain(), firstName: 'Tim' }]);
    await planner.planCampaign(campaign, MORNING);
    const lead = await db.lead.findFirst({ where: { workspaceId, campaignId: campaign.id } });
    if (!lead) throw new Error('No lead');
    const row = await db.campaignSend.findFirst({
      where: { workspaceId, campaignId: campaign.id, leadId: lead.id, step: 0 },
    });
    if (!row) throw new Error('No reservation');

    await expect(
      sender.process(jobFor(campaign.id, lead.id, 0), 'job', new Date(row.dueAt.getTime() - 1))
    ).rejects.toBeInstanceOf(TooEarlyError);
    expect(recording.sent).toHaveLength(0);

    expect(await sender.process(jobFor(campaign.id, lead.id, 0), 'job', row.dueAt)).toBe('sent');
    expect(recording.sent.at(-1)?.text).toContain('Hi Tim,');
    const afterIntro = await leadById(lead.id);
    expect(afterIntro).toMatchObject({ status: 'active', nextStep: 1, reservedStep: 0 });
    // The follow-up is due 3 days after the send; the send is stamped with the real clock, so only the order is fixed.
    expect(afterIntro?.nextDueAt?.getTime()).toBeGreaterThan(Date.now());
    expect(await sender.process(jobFor(campaign.id, lead.id, 0), 'job', row.dueAt)).toBe('already_resolved');
    expect(
      (await db.mailboxDay.findFirst({ where: { workspaceId, mailboxId, day: '2026-11-03' } }))?.campaignSent
    ).toBe(1);

    // The follow-up is due Friday; planning Friday morning reserves it in the same thread.
    const friday = new Date('2026-11-06T09:00:00Z');
    await db.lead.updateMany({ where: { id: lead.id, workspaceId }, data: { nextDueAt: friday } });
    expect(await planner.planCampaign(campaign, friday)).toBe(1);
    const followUp = await db.campaignSend.findFirst({
      where: { workspaceId, campaignId: campaign.id, leadId: lead.id, step: 1 },
    });
    const intro = await db.campaignSend.findFirst({
      where: { workspaceId, campaignId: campaign.id, leadId: lead.id, step: 0 },
    });
    if (!followUp) throw new Error('Follow-up was not reserved');
    const reservation = await db.outboundEmailRecord.findFirst({ where: { workspaceId, key: followUp.outboundKey } });
    expect((reservation?.message as OutboundEmail | undefined)?.replyTo?.parentMessageId).toBe(intro?.messageId);
    expect(await sender.process(jobFor(campaign.id, lead.id, 1), 'job', followUp.dueAt)).toBe('sent');
    expect(await leadById(lead.id)).toMatchObject({ status: 'finished', nextStep: 2 });
    expect(
      (await db.mailboxDay.findFirst({ where: { workspaceId, mailboxId, day: '2026-11-06' } }))?.campaignSent
    ).toBe(1);
    // The sends were stamped with the real clock; put them back on this file's clock, or the next plan for this
    // mailbox on 3 November would wait for a send that, to it, happened later.
    await db.$executeRaw`UPDATE "sends" SET "sentAt" = "dueAt" WHERE "workspaceId" = ${workspaceId}::uuid AND "leadId" = ${lead.id}::uuid`;
  });

  it('checks the do-not-email list right before sending', async () => {
    const blocked = domain();
    const campaign = await seedCampaign([{ email: `late@${blocked}`, companyDomain: blocked }]);
    await planner.planCampaign(campaign, MORNING);
    const lead = await db.lead.findFirst({ where: { workspaceId, campaignId: campaign.id } });
    if (!lead) throw new Error('No lead');
    await db.suppression.create({ data: { workspaceId, value: blocked, kind: 'domain', reason: 'manual' } });
    const before = recording.sent.length;

    expect(await sender.process(jobFor(campaign.id, lead.id, 0), 'job', new Date('2026-11-03T18:00:00Z'))).toBe(
      'skipped'
    );
    expect(recording.sent).toHaveLength(before);
    expect(await leadById(lead.id)).toMatchObject({ status: 'opted_out' });
    expect(await db.campaignSend.findFirst({ where: { workspaceId, leadId: lead.id } })).toMatchObject({
      state: 'skipped',
      reason: 'suppressed',
    });
    await db.suppression.deleteMany({ where: { workspaceId, value: blocked } });
  });

  it('gives a step back when the campaign was paused, so it is planned again later', async () => {
    const campaign = await seedCampaign([{ email: 'paused@bolt.co.uk', companyDomain: domain() }]);
    await planner.planCampaign(campaign, MORNING);
    const lead = await db.lead.findFirst({ where: { workspaceId, campaignId: campaign.id } });
    if (!lead) throw new Error('No lead');
    await db.campaign.updateMany({ where: { id: campaign.id, workspaceId }, data: { status: 'paused' } });

    expect(await sender.process(jobFor(campaign.id, lead.id, 0), 'job', new Date('2026-11-03T18:00:00Z'))).toBe(
      'released'
    );
    expect(await leadById(lead.id)).toMatchObject({ status: 'queued', reservedStep: -1 });
    expect(await db.campaignSend.count({ where: { workspaceId, leadId: lead.id } })).toBe(0);
  });

  it('a workspace paused by staff plans nothing, and a step planned before the pause is given back unsent', async () => {
    const planned = await seedCampaign([{ email: 'before.pause@bolt.co.uk', companyDomain: domain() }]);
    await planner.planCampaign(planned, MORNING);
    const lead = await db.lead.findFirst({ where: { workspaceId, campaignId: planned.id } });
    if (!lead) throw new Error('No lead');
    await db.workspace.update({
      where: { id: workspaceId },
      data: { pause: { at: MORNING, by: 'staff@example.com', reason: 'Spam complaints' } },
    });
    try {
      const later = await seedCampaign([{ email: 'after.pause@bolt.co.uk', companyDomain: domain() }]);
      await planner.planAll(MORNING);
      expect(await db.campaignSend.count({ where: { workspaceId, campaignId: later.id } })).toBe(0);

      // Queued before the pause: the sender refuses it, and the step goes back to be planned once started again.
      expect(await sender.process(jobFor(planned.id, lead.id, 0), 'job', new Date('2026-11-03T18:00:00Z'))).toBe(
        'released'
      );
      expect(await leadById(lead.id)).toMatchObject({ status: 'queued', reservedStep: -1 });
      expect(recording.sent.some((email) => email.to === 'before.pause@bolt.co.uk')).toBe(false);
    } finally {
      await db.workspace.update({ where: { id: workspaceId }, data: { pause: Prisma.DbNull } });
    }
  });
});

describe('monthly emails', () => {
  // Each test gets a workspace and a ready mailbox of its own, so its allowance starts full.
  async function ownWorkspace() {
    const workspace = await db.workspace.create({
      data: { name: 'Allowance Co', createdBy: 'user-1', timezone: 'Europe/London' },
    });
    const mailbox = await db.mailbox.create({
      data: {
        workspaceId: workspace.id,
        address: `${randomUUID()}@allowance.co`,
        kind: 'client',
        provider: 'google',
        auth: 'app_password',
        status: 'ready',
        warmup: { day: 0, target: 0, mode: 'normal', readyAt: new Date('2026-10-01') },
        health: { band: 'healthy', coldFactor: 1 },
      },
    });
    // A trial big enough for these tests and long enough for any day they plan.
    await db.billingAccount.create({
      data: { workspaceId: workspace.id, status: 'trial', trialEndsAt: new Date('2030-01-01'), trialEmails: 1000 },
    });
    return { id: workspace.id, mailboxId: mailbox.id };
  }
  const remaining = async (id: string) =>
    (await db.allowanceAccount.findFirst({ where: { workspaceId: id, month: 'trial' } }))?.remaining;
  const job = (id: string, campaignId: string, leadId: string, step: number) => ({
    ...jobFor(campaignId, leadId, step),
    workspaceId: id,
  });

  it('counts the first email and each follow-up, one each, when it is planned', async () => {
    const own = await ownWorkspace();
    const campaign = await seedCampaign([{ email: 'count@acme.com', companyDomain: domain() }], {
      workspaceId: own.id,
      mailboxIds: [own.mailboxId],
    });
    expect(await planner.planCampaign(campaign, MORNING)).toBe(1);
    expect(await remaining(own.id)).toBe(999);
    const lead = await db.lead.findFirst({ where: { workspaceId: own.id, campaignId: campaign.id } });
    if (!lead) throw new Error('No lead');
    const intro = await db.campaignSend.findFirst({ where: { workspaceId: own.id, leadId: lead.id, step: 0 } });
    expect(intro?.charged).toBe(true);
    expect(await sender.process(job(own.id, campaign.id, lead.id, 0), 'job', intro?.dueAt)).toBe('sent');
    expect(await remaining(own.id)).toBe(999);

    const friday = new Date('2026-11-06T09:00:00Z');
    await db.lead.updateMany({ where: { id: lead.id, workspaceId: own.id }, data: { nextDueAt: friday } });
    expect(await planner.planCampaign(campaign, friday)).toBe(1);
    expect(await remaining(own.id)).toBe(998);
  });

  it('gives the email back when the step never goes, once', async () => {
    const own = await ownWorkspace();
    const campaign = await seedCampaign([{ email: 'back@acme.com', companyDomain: domain() }], {
      workspaceId: own.id,
      mailboxIds: [own.mailboxId],
    });
    await planner.planCampaign(campaign, MORNING);
    expect(await remaining(own.id)).toBe(999);
    const lead = await db.lead.findFirst({ where: { workspaceId: own.id, campaignId: campaign.id } });
    if (!lead) throw new Error('No lead');
    await db.campaign.updateMany({ where: { id: campaign.id, workspaceId: own.id }, data: { status: 'paused' } });
    const late = new Date('2026-11-03T18:00:00Z');
    expect(await sender.process(job(own.id, campaign.id, lead.id, 0), 'job', late)).toBe('released');
    expect(await sender.process(job(own.id, campaign.id, lead.id, 0), 'job', late)).toBe('not_found');
    expect(await remaining(own.id)).toBe(1000);
  });

  it('plans nothing once the month is used up, follow-ups included, and stops at the last email', async () => {
    const own = await ownWorkspace();
    const campaign = await seedCampaign(
      [
        { email: 'one@acme.com', companyDomain: domain() },
        { email: 'two@acme.com', companyDomain: domain() },
      ],
      { workspaceId: own.id, mailboxIds: [own.mailboxId] }
    );
    await db.allowanceAccount.create({
      data: { workspaceId: own.id, month: 'trial', allowance: 1000, remaining: 1 },
    });
    expect(await planner.planCampaign(campaign, MORNING)).toBe(1);
    expect(await remaining(own.id)).toBe(0);
    expect(await db.campaignSend.count({ where: { workspaceId: own.id } })).toBe(1);

    const lead = await db.lead.findFirst({ where: { workspaceId: own.id, campaignId: campaign.id, status: 'active' } });
    if (!lead) throw new Error('No lead');
    const friday = new Date('2026-11-06T09:00:00Z');
    await db.lead.updateMany({ where: { id: lead.id, workspaceId: own.id }, data: { nextStep: 1, nextDueAt: friday } });
    expect(await planner.planCampaign(campaign, friday)).toBe(0);
    expect(await db.campaignSend.count({ where: { workspaceId: own.id } })).toBe(1);
  });
});

describe('stops', () => {
  it('a reply stops the sequence and releases a reserved follow-up; an automatic reply does not', async () => {
    const campaign = await seedCampaign([{ email: 'replier@acme.com', companyDomain: domain() }]);
    await planner.planCampaign(campaign, MORNING);
    const lead = await db.lead.findFirst({ where: { workspaceId, campaignId: campaign.id } });
    if (!lead) throw new Error('No lead');
    const message = (
      kind: 'reply' | 'auto_reply' | 'bounce',
      extra: Partial<Prisma.InboundMessageUncheckedCreateInput> = {}
    ) =>
      db.inboundMessage.create({
        data: {
          workspaceId,
          mailboxId,
          kind,
          providerMessageId: randomUUID(),
          placement: 'inbox',
          receivedAt: new Date(),
          outboundKey: outboundKey({ campaignId: campaign.id, leadId: lead.id, step: 0 }),
          ...extra,
        },
      });

    const away = await message('auto_reply');
    expect(await stops.received({ workspaceId, inboundId: away.id })).toBe('not_campaign');
    expect((await leadById(lead.id))?.status).toBe('active');

    const reply = await message('reply');
    expect(await stops.received({ workspaceId, inboundId: reply.id })).toBe('stopped');
    expect(await leadById(lead.id)).toMatchObject({ status: 'replied', stopReason: 'replied' });
    expect(await db.campaignSend.findFirst({ where: { workspaceId, leadId: lead.id, step: 0 } })).toMatchObject({
      state: 'skipped',
    });
    expect(await sender.process(jobFor(campaign.id, lead.id, 0), 'job', new Date('2026-11-03T18:00:00Z'))).toBe(
      'already_resolved'
    );
  });

  it('a bounce from a dead address stops the lead and blocks the address', async () => {
    const campaign = await seedCampaign([{ email: 'dead@bolt.co.uk', companyDomain: domain() }]);
    await planner.planCampaign(campaign, MORNING);
    const lead = await db.lead.findFirst({ where: { workspaceId, campaignId: campaign.id } });
    if (!lead) throw new Error('No lead');
    const bounce = await db.inboundMessage.create({
      data: {
        workspaceId,
        mailboxId,
        kind: 'bounce',
        bounceCause: 'recipient_invalid',
        providerMessageId: randomUUID(),
        placement: 'inbox',
        receivedAt: new Date(),
        outboundKey: outboundKey({ campaignId: campaign.id, leadId: lead.id, step: 0 }),
      },
    });

    expect(await stops.received({ workspaceId, inboundId: bounce.id })).toBe('stopped');
    expect((await leadById(lead.id))?.status).toBe('bounced');
    expect(await db.suppression.findFirst({ where: { workspaceId, value: 'dead@bolt.co.uk' } })).toMatchObject({
      reason: 'bounce',
    });
  });

  it('a reply that only says STOP opts the person out for good and ends them in every other campaign', async () => {
    const company = domain();
    const first = await seedCampaign([{ email: 'stopper@corvid.co.uk', companyDomain: company }]);
    const second = await seedCampaign([{ email: 'stopper@corvid.co.uk', companyDomain: company }]);
    await planner.planCampaign(first, MORNING);
    const lead = await db.lead.findFirst({ where: { workspaceId, campaignId: first.id } });
    const other = await db.lead.findFirst({ where: { workspaceId, campaignId: second.id } });
    if (!lead || !other) throw new Error('No lead');
    const reply = await db.inboundMessage.create({
      data: {
        workspaceId,
        mailboxId,
        kind: 'reply',
        excerpt: 'Please remove me from your list. Thanks, Sam',
        providerMessageId: randomUUID(),
        placement: 'inbox',
        receivedAt: new Date(),
        outboundKey: outboundKey({ campaignId: first.id, leadId: lead.id, step: 0 }),
      },
    });

    expect(await stops.received({ workspaceId, inboundId: reply.id })).toBe('stopped');
    expect(await leadById(lead.id)).toMatchObject({ status: 'opted_out', stopReason: 'opted_out' });
    // The other campaign ends them too, without counting a reply it never got.
    expect(await leadById(other.id)).toMatchObject({ status: 'finished', stopReason: 'opted_out' });
    expect(await db.suppression.findFirst({ where: { workspaceId, value: 'stopper@corvid.co.uk' } })).toMatchObject({
      reason: 'unsubscribe',
    });
  });

  it('an ordinary reply ends the person in other campaigns but never blocks them', async () => {
    const company = domain();
    const first = await seedCampaign([{ email: 'talker@corvid.co.uk', companyDomain: company }]);
    const second = await seedCampaign([{ email: 'talker@corvid.co.uk', companyDomain: company }]);
    await planner.planCampaign(first, MORNING);
    const lead = await db.lead.findFirst({ where: { workspaceId, campaignId: first.id } });
    const other = await db.lead.findFirst({ where: { workspaceId, campaignId: second.id } });
    if (!lead || !other) throw new Error('No lead');
    const reply = await db.inboundMessage.create({
      data: {
        workspaceId,
        mailboxId,
        kind: 'reply',
        excerpt: 'Stop by our office next week and we can chat',
        providerMessageId: randomUUID(),
        placement: 'inbox',
        receivedAt: new Date(),
        outboundKey: outboundKey({ campaignId: first.id, leadId: lead.id, step: 0 }),
      },
    });

    await stops.received({ workspaceId, inboundId: reply.id });
    expect(await leadById(lead.id)).toMatchObject({ status: 'replied' });
    expect(await leadById(other.id)).toMatchObject({ status: 'finished', stopReason: 'replied' });
    expect(await db.suppression.findFirst({ where: { workspaceId, value: 'talker@corvid.co.uk' } })).toBeNull();
  });
});
