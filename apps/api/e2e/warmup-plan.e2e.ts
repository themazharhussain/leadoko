import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { EmailOutboxModule } from '@leadoko/application-generic/notify/email-outbox.module';
import { SYSTEM_MAILER } from '@leadoko/application-generic/notify/notify.module';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { QueuesModule } from '@leadoko/application-generic/queues/queues.module';
import { ValkeyModule } from '@leadoko/application-generic/queues/valkey.module';
import { ColdLimitsService } from '@leadoko/application-generic/sending/cold-limits.service';
import type { OutboundEmail } from '@leadoko/application-generic/sending/outbound-email';
import { TOPIC_FOLDER_WORDS } from '@leadoko/application-generic/warmup/library/topics';
import { ownStartsFor } from '@leadoko/application-generic/warmup/plan/caps';
import { DeliveryCheckService } from '@leadoko/application-generic/warmup/plan/delivery-check.service';
import { mailboxProfile } from '@leadoko/application-generic/warmup/plan/profile';
import { planReply } from '@leadoko/application-generic/warmup/plan/reply-plan';
import type { ClientInbox } from '@leadoko/application-generic/warmup/plan/warmup-facts.service';
import type { PlanOutcome } from '@leadoko/application-generic/warmup/plan/warmup-planner.service';
import { WarmupPlannerService } from '@leadoko/application-generic/warmup/plan/warmup-planner.service';
import { WarmupSelfCheckService } from '@leadoko/application-generic/warmup/plan/warmup-self-check.service';
import { WarmupStartService } from '@leadoko/application-generic/warmup/plan/warmup-start.service';
import { SeedPlannerService } from '@leadoko/application-generic/warmup/seed/seed-planner.service';
import { SeedActionsModule } from '@leadoko/application-generic/warmup/seed-actions.module';
import { localDay } from '@leadoko/application-generic/warmup/shared/local-time';
import { DB, type Db, type Prisma, type WarmupMessage } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { deliverQueuedEmails } from './system-emails.js';
import { CapturingMailer } from './test-api.js';

// docs/warmup-patterns.md: the daily warm-up plan against the test database and test Valkey. A client inbox, a pool of
// seeds and a small library; the planner stores each email, reserves it for sending and queues it for its time. No
// email is sent: nothing here runs the sender.

let app: INestApplicationContext;
let planner: WarmupPlannerService;
let sendQueue: Queue;
let db: Db;
let seedPlanner: SeedPlannerService;
let selfCheck: WarmupSelfCheckService;
let seedActQueue: Queue;
const mailer = new CapturingMailer();

const warm = (over: Partial<PrismaJson.WarmupState>): PrismaJson.WarmupState => ({
  day: 0,
  target: 0,
  mode: 'normal',
  ...over,
});

const clientWorkspace = newId();
const seedWorkspace = newId();
// Tuesday 03 Nov 2026, 06:30 in London (UTC in winter): after planning opens, before anyone's working day.
const MORNING = new Date('2026-11-03T06:30:00Z');
const DAY = 86_400_000;
const TOPICS = ['finance', 'recruiting', 'marketing', 'logistics'] as const;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [ConfigModule, DbModule, ValkeyModule, QueuesModule, EmailOutboxModule, SeedActionsModule],
  })
    .overrideProvider(APP_CONFIG)
    .useValue(loadConfig(process.env))
    .overrideProvider(SYSTEM_MAILER)
    .useValue(mailer)
    .compile();
  app = await moduleRef.init();
  planner = app.get(WarmupPlannerService);
  db = app.get<Db>(DB);
  sendQueue = app.get<Queue>(getQueueToken(QUEUES.MAILBOX_SEND));
  seedPlanner = app.get(SeedPlannerService);
  selfCheck = app.get(WarmupSelfCheckService);
  seedActQueue = app.get<Queue>(getQueueToken(QUEUES.SEED_ACT));

  await db.warmupConversation.createMany({
    data: Array.from({ length: 80 }, (_, i) => ({
      topic: TOPICS[i % TOPICS.length] as string,
      checked: true,
      usedCount: 0,
      turns: [
        {
          subject: `Plans for week ${i}`,
          body: `Morning, quick one about week ${i}: shall we keep Thursday as it is?`,
        },
        { subject: `Plans for week ${i}`, body: 'Thursday is fine by me, thanks for checking.' },
      ],
    })),
  });
  await db.mailbox.createMany({
    data: Array.from({ length: 40 }, (_, i) => ({
      workspaceId: seedWorkspace,
      address: `seed-${i}-${randomUUID()}@seeds.example`,
      kind: 'seed',
      provider: i % 3 === 0 ? 'microsoft' : 'google',
      auth: 'delegation',
      status: 'ready',
      warmup: warm({ startedAt: new Date(MORNING.getTime() - 60 * DAY) }),
    })),
  });
});

afterEach(async () => {
  await sendQueue.obliterate({ force: true });
  await seedActQueue.obliterate({ force: true });
});

afterAll(async () => {
  await app?.close();
});

/** A warming client inbox; its id is chosen so its profile works on Tuesday 03 Nov (tested days off live elsewhere). */
async function clientInbox(over: Partial<Prisma.MailboxUncheckedCreateInput> = {}): Promise<ClientInbox> {
  for (let tries = 0; tries < 30; tries += 1) {
    const created = await db.mailbox.create({
      data: {
        workspaceId: clientWorkspace,
        address: `client-${randomUUID()}@client.example`,
        kind: 'client',
        provider: 'google',
        auth: 'delegation',
        status: 'warming',
        displayName: 'Sam Carter',
        warmup: warm({ startedAt: new Date(MORNING.getTime() - 9 * DAY), day: 8 }),
        ...over,
      },
    });
    const inbox = created;
    const outcome = await planner.planInbox(inbox, MORNING);
    if (outcome?.result === 'planned' || outcome?.reason !== 'day_off') return inbox;
    await db.mailbox.deleteMany({ where: { id: created.id, workspaceId: clientWorkspace } });
  }
  throw new Error('no client inbox with a working Tuesday in 30 tries');
}

/** A warming client inbox record, not yet planned. */
async function clientInboxRecord(over: { status?: string; warmup: PrismaJson.WarmupState; domainId?: string }) {
  const created = await db.mailbox.create({
    data: {
      workspaceId: clientWorkspace,
      address: `client-${randomUUID()}@client.example`,
      ...(over.domainId ? { domainId: over.domainId } : {}),
      kind: 'client',
      provider: 'google',
      auth: 'delegation',
      displayName: 'Sam Carter',
      status: over.status ?? 'warming',
      warmup: over.warmup,
    },
  });
  return created;
}

/** Makes and plans inboxes until one whose profile works that day is found; days off plan nothing and judge nothing. */
async function planOnWorkingDay(
  make: () => Promise<ClientInbox>,
  at: Date
): Promise<{ inbox: ClientInbox; outcome: PlanOutcome | null }> {
  for (let tries = 0; tries < 30; tries += 1) {
    const inbox = await make();
    const outcome = await planner.planInbox(inbox, at);
    if (outcome?.reason !== 'day_off') return { inbox, outcome };
    await db.mailbox.deleteMany({ where: { id: inbox.id, workspaceId: clientWorkspace } });
  }
  throw new Error('no inbox with a working day in 30 tries');
}

/** Warm-up emails this inbox sent lately, with where each landed, so the brakes and verdicts have something to judge. */
async function landed(inbox: ClientInbox, placements: ('inbox' | 'spam')[], since: Date): Promise<void> {
  const anySeed = await db.mailbox.findFirstOrThrow({ where: { workspaceId: seedWorkspace, kind: 'seed' } });
  await db.warmupMessage.createMany({
    data: placements.map((placement, i) => ({
      workspaceId: clientWorkspace,
      fromMailboxId: inbox.id,
      seedMailboxId: anySeed.id,
      token: `landed-${randomUUID()}`,
      conversationId: newId(),
      turn: 1,
      sentAt: new Date(since.getTime() + (i % 3) * DAY + 3_600_000),
      placement,
    })),
  });
}

const placements = (inbox: number, spam: number): ('inbox' | 'spam')[] => [
  ...Array<'inbox'>(inbox).fill('inbox'),
  ...Array<'spam'>(spam).fill('spam'),
];

describe('daily warm-up plan', () => {
  it('stores, reserves and queues each email: one per seed, its own conversation, its topic folder', async () => {
    const inbox = await clientInbox();
    const planned = await db.warmupMessage.findMany({
      where: { workspaceId: clientWorkspace, fromMailboxId: inbox.id },
    });
    const stored = await db.mailbox.findFirst({ where: { id: inbox.id, workspaceId: clientWorkspace } });
    expect(planned.length).toBeGreaterThan(0);
    // Part of the target is kept for answering, so the inbox starts the rest itself.
    expect(planned.length).toBe(ownStartsFor(inbox.id, stored?.warmup.target ?? 0, 0));
    expect(stored?.warmup.plannedDay).toBe('2026-11-03');
    expect(stored?.warmup.day).toBe(9);
    expect(new Set(planned.map((m) => m.seedMailboxId)).size).toBe(planned.length);
    expect(new Set(planned.map((m) => m.conversationId)).size).toBe(planned.length);

    for (const message of planned) {
      expect(message.dayKey).toBe('2026-11-03');
      expect(message.sentAt > MORNING).toBe(true);
      const words = TOPIC_FOLDER_WORDS[message.topic as (typeof TOPICS)[number]];
      expect(words).toContain(message.folderName);
      const days = ((message.deleteAt?.getTime() ?? 0) - message.sentAt.getTime()) / DAY;
      expect(days).toBeGreaterThan(19);
      expect(days).toBeLessThan(31);
    }

    const reserved = await db.outboundEmailRecord.findMany({
      where: { workspaceId: clientWorkspace, mailboxId: inbox.id, purpose: 'warmup' },
    });
    expect(reserved).toHaveLength(planned.length);
    for (const record of reserved) {
      const token = record.key.replace('warmup:', '');
      const message = planned.find((m) => m.token === token);
      expect(message).toBeDefined();
      const email = record.message as OutboundEmail;
      expect(email.headers?.['X-Ref-Code']).toBe(token);
      expect(email.fromName).toBe('Sam Carter');
      expect(email.subject).toMatch(/^Plans for week \d+$/);
      // Signed with the sender's name only (docs/signature.md, Warm-up emails).
      expect(email.text).toMatch(
        /^Morning, quick one about week \d+: shall we keep Thursday as it is\?\n\nSam Carter$/
      );
    }

    const jobs = await sendQueue.getDelayed();
    const mine = jobs.filter((job) => reserved.some((r) => r.key === job.data.key));
    expect(mine).toHaveLength(planned.length);
    for (const job of mine) {
      const message = planned.find((m) => `warmup:${m.token}` === job.data.key);
      expect(Math.abs((job.opts.delay ?? 0) - ((message?.sentAt.getTime() ?? 0) - MORNING.getTime()))).toBeLessThan(5);
    }
  });

  it('seeds also start some conversations with the inbox: never a seed it writes to today, in the seed’s own hours', async () => {
    const inbox = await clientInbox();
    const outgoing = await db.warmupMessage.findMany({
      where: { workspaceId: clientWorkspace, fromMailboxId: inbox.id, turn: 1 },
    });
    const incoming = await db.warmupMessage.findMany({
      where: { workspaceId: seedWorkspace, seedMailboxId: inbox.id, turn: 1 },
    });
    const target =
      (await db.mailbox.findFirst({ where: { id: inbox.id, workspaceId: clientWorkspace } }))?.warmup.target ?? 0;
    // 20% to 40% of the inbox's day starts with a seed.
    expect(incoming.length).toBeGreaterThanOrEqual(Math.round(target * 0.2));
    expect(incoming.length).toBeLessThanOrEqual(Math.round(target * 0.4));
    expect(incoming.length).toBeGreaterThan(0);
    const writtenTo = new Set(outgoing.map((m) => m.seedMailboxId));
    const conversationsToday = new Set(outgoing.map((m) => m.conversationId));
    for (const message of incoming) {
      expect(writtenTo.has(message.fromMailboxId)).toBe(false);
      expect(conversationsToday.has(message.conversationId)).toBe(false);
      expect(message.sentAt.getTime()).toBeGreaterThan(MORNING.getTime());
      const profile = mailboxProfile(message.fromMailboxId);
      const minute = message.sentAt.getUTCHours() * 60 + message.sentAt.getUTCMinutes();
      expect(minute).toBeGreaterThanOrEqual(profile.startMinute);
      // The seed's own reservation, addressed to the inbox, signed by the seed.
      const record = await db.outboundEmailRecord.findFirst({
        where: { workspaceId: seedWorkspace, key: `warmup:${message.token}` },
      });
      const email = record?.message as OutboundEmail | undefined;
      expect(email?.to).toBe(inbox.address);
      expect(String(record?.mailboxId)).toBe(message.fromMailboxId);
      expect(email?.headers?.['X-Ref-Code']).toBe(message.token);
    }
  });

  it('plans a day once: planning again sends nothing new', async () => {
    const inbox = await clientInbox();
    const before = await db.warmupMessage.count({ where: { workspaceId: clientWorkspace, fromMailboxId: inbox.id } });
    expect(await planner.planInbox(inbox, new Date(MORNING.getTime() + 60_000))).toBeNull();
    // Even a second engine that missed the claim cannot double up: tokens and reservations are keyed by the day.
    const planned = await db.mailbox.findFirstOrThrow({ where: { id: inbox.id, workspaceId: clientWorkspace } });
    const { plannedDay: _planned, ...warmup } = planned.warmup;
    await db.mailbox.updateMany({ where: { id: inbox.id, workspaceId: clientWorkspace }, data: { warmup } });
    await planner.planInbox(inbox, MORNING);
    expect(await db.warmupMessage.count({ where: { workspaceId: clientWorkspace, fromMailboxId: inbox.id } })).toBe(
      before
    );
    expect(await db.outboundEmailRecord.count({ where: { workspaceId: clientWorkspace, mailboxId: inbox.id } })).toBe(
      before
    );
  });

  it('plans nothing before the local day opens', async () => {
    const created = await db.mailbox.create({
      data: {
        workspaceId: clientWorkspace,
        address: `early-${randomUUID()}@client.example`,
        kind: 'client',
        provider: 'google',
        auth: 'delegation',
        status: 'warming',
      },
    });
    const inbox = created;
    expect(await planner.planInbox(inbox, new Date('2026-11-03T03:00:00Z'))).toBeNull();
    expect(await db.warmupMessage.count({ where: { workspaceId: clientWorkspace, fromMailboxId: inbox.id } })).toBe(0);
  });

  it('throttles an inbox whose warm-up mail mostly lands in spam: half volume, seeds in recovery, owner told', async () => {
    const anySeed = await db.mailbox.findFirstOrThrow({ where: { workspaceId: seedWorkspace, kind: 'seed' } });
    const owner = await db.user.upsert({
      where: { email: 'owner@client.example' },
      create: { id: randomUUID(), email: 'owner@client.example', name: 'Sam' },
      update: {},
    });
    await db.member.create({ data: { workspaceId: clientWorkspace, userId: owner.id, role: 'owner' } });
    const struggling = async (): Promise<ClientInbox> => {
      const created = await db.mailbox.create({
        data: {
          workspaceId: clientWorkspace,
          address: `struggling-${randomUUID()}@client.example`,
          kind: 'client',
          provider: 'google',
          auth: 'delegation',
          status: 'warming',
          displayName: 'Sam Carter',
          warmup: warm({ startedAt: new Date(MORNING.getTime() - 13 * DAY), day: 12 }),
        },
      });
      await db.warmupMessage.createMany({
        data: Array.from({ length: 30 }, (_, i) => ({
          workspaceId: clientWorkspace,
          fromMailboxId: created.id,
          seedMailboxId: anySeed.id,
          token: `old-${randomUUID()}`,
          conversationId: newId(),
          turn: 1,
          sentAt: new Date(MORNING.getTime() - (i % 6) * DAY - 3_600_000),
          placement: i < 12 ? 'inbox' : 'spam',
        })),
      });
      return created;
    };
    // Its profile may give it Tuesday off; a day off plans nothing and judges nothing.
    let inbox = await struggling();
    let outcome = await planner.planInbox(inbox, MORNING);
    for (let tries = 0; outcome?.reason === 'day_off' && tries < 30; tries += 1) {
      inbox = await struggling();
      outcome = await planner.planInbox(inbox, MORNING);
    }
    expect(outcome?.result).toBe('planned');
    const stored = await db.mailbox.findFirst({ where: { id: inbox.id, workspaceId: clientWorkspace } });
    expect(stored?.warmup).toMatchObject({ health: 'slow', healthReason: 'spam_landing', mode: 'recovery' });
    expect(stored?.health).toMatchObject({ band: 'throttled', key: 'throttled:slow', coldFactor: 0.5 });
    expect(stored?.health?.spamRate7d).toBeCloseTo(0.6);
    // The ramp does not grow while throttled.
    expect(stored?.warmup.day).toBe(12);
    const events = await db.healthEvent.findMany({ where: { workspaceId: clientWorkspace, mailboxId: inbox.id } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'slowed', reason: 'spam_landing' });
    expect(events[0]?.notifiedAt).toBeInstanceOf(Date);
    // The alert is queued; the engine's email worker sends it.
    expect(await deliverQueuedEmails(app, mailer)).toBe(1);
    const email = mailer.sentTo('owner@client.example').at(-1);
    expect(email?.subject).toBe(`Warm-up slowed for ${inbox.address}`);
    expect(email?.text).toContain('Sam Carter');
    expect(email?.text).toContain('slowed to half volume');
    expect(email?.text).not.toContain('\u2014');
  });

  it('quarantines an inbox whose sends keep bouncing: nothing is queued, the owner is told once', async () => {
    const created = await db.mailbox.create({
      data: {
        workspaceId: clientWorkspace,
        address: `bouncing-${randomUUID()}@client.example`,
        kind: 'client',
        provider: 'google',
        auth: 'delegation',
        status: 'warming',
        warmup: warm({ day: 12 }),
      },
    });
    const sentAt = new Date(MORNING.getTime() - 2 * DAY);
    await db.outboundEmailRecord.createMany({
      data: Array.from({ length: 120 }, (_, i) => ({
        workspaceId: clientWorkspace,
        mailboxId: created.id,
        key: `bounce-test:${randomUUID()}-${i}`,
        purpose: 'warmup',
        day: '2026-11-01',
        message: { to: 'x@seeds.example', subject: 'x', text: 'x' },
        state: 'sent',
        messageId: `<${randomUUID()}@client.example>`,
        sentAt,
      })),
    });
    await db.inboundMessage.createMany({
      data: Array.from({ length: 8 }, () => ({
        workspaceId: clientWorkspace,
        mailboxId: created.id,
        kind: 'bounce',
        providerMessageId: `b-${randomUUID()}`,
        placement: 'inbox',
        receivedAt: sentAt,
      })),
    });
    const inbox = created;
    const before = mailer.sent.length;
    const outcome = await planner.planInbox(inbox, MORNING);
    expect(outcome === null || outcome.result === 'skipped').toBe(true);
    expect(
      await db.outboundEmailRecord.count({
        where: { workspaceId: clientWorkspace, mailboxId: created.id, day: { not: '2026-11-01' } },
      })
    ).toBe(0);
    if (outcome?.reason === 'day_off') return;
    const stored = await db.mailbox.findFirst({ where: { id: created.id, workspaceId: clientWorkspace } });
    expect(stored?.warmup).toMatchObject({ health: 'paused', healthReason: 'bounces_high' });
    expect(stored?.health).toMatchObject({ band: 'quarantined', coldFactor: 0 });
    expect(stored?.health?.heldUntil?.getTime()).toBe(MORNING.getTime() + 7 * DAY);
    expect(stored?.health?.bounceRate30d).toBeCloseTo(8 / 120);
    expect(await db.healthEvent.count({ where: { workspaceId: clientWorkspace, mailboxId: created.id } })).toBe(1);
    await deliverQueuedEmails(app, mailer);
    expect(mailer.sent.length - before).toBe(1);
    // The same verdict the next day (or a retry) records nothing more and sends nothing more.
    const again = (await db.mailbox.findFirst({ where: { id: created.id, workspaceId: clientWorkspace } })) as unknown;
    await planner.planInbox(again as ClientInbox, new Date(MORNING.getTime() + DAY));
    expect(await db.healthEvent.count({ where: { workspaceId: clientWorkspace, mailboxId: created.id } })).toBe(1);
    await deliverQueuedEmails(app, mailer);
    expect(mailer.sent.length - before).toBe(1);
  });

  it('plans every due inbox in one pass, as the engine does every 15 minutes', async () => {
    const outcomes = await planner.planDue(MORNING);
    for (const outcome of outcomes) expect(['planned', 'skipped']).toContain(outcome.result);
    expect(await planner.planDue(MORNING)).toEqual([]);
  });

  it('saves the health the app shows: going normally, nothing slowed, and no alert for that', async () => {
    const inbox = await clientInbox();
    const stored = await db.mailbox.findFirst({ where: { id: inbox.id, workspaceId: clientWorkspace } });
    expect(stored?.warmup.health).toBe('normal');
    expect(stored?.warmup.healthReason).toBeUndefined();
    expect(stored?.warmup.mode).toBe('normal');
    expect(stored?.health).toMatchObject({ band: 'healthy', key: 'healthy:normal', coldFactor: 1 });
    expect(await db.healthEvent.count({ where: { workspaceId: clientWorkspace, mailboxId: inbox.id } })).toBe(0);
  });

  it('a seed that receives a planned email bins it on its date, and answers in the same thread when it should', async () => {
    const inbox = await clientInbox();
    const planned = await db.warmupMessage.findMany({
      where: { workspaceId: clientWorkspace, fromMailboxId: inbox.id },
    });
    const conversation = await db.warmupConversation.findFirst({
      where: { id: planned[0]?.conversationId ?? newId() },
    });
    const receivedAt = new Date(MORNING.getTime() + 3 * 3_600_000);
    // The reply decision is fixed by the token: take one this mailbox's dice say it answers.
    const answered = planned.find((m) =>
      planReply({
        token: m.token,
        turn: 1,
        turns: conversation?.turns.length ?? 2,
        recovery: false,
        seedId: m.seedMailboxId,
        seedProfile: mailboxProfile(m.seedMailboxId),
        seedTimeZone: 'Europe/London',
        receivedAt,
      })
    );
    expect(answered).toBeDefined();
    if (!answered) return;
    const received = await db.inboundMessage.create({
      data: {
        workspaceId: seedWorkspace,
        mailboxId: answered.seedMailboxId,
        kind: 'warmup_received',
        providerMessageId: `gm-${randomUUID()}`,
        messageId: `<${randomUUID()}@client.example>`,
        threadId: 'thread-1',
        placement: 'inbox',
        receivedAt,
        warmupToken: answered.token,
      },
    });
    await seedPlanner.received({ workspaceId: seedWorkspace, inboundId: received.id }, 'job-1', receivedAt);

    const bin = (await seedActQueue.getDelayed()).find((job) => job.data.action === 'bin');
    expect(bin?.data.inboundId).toBe(received.id);
    const binDue = receivedAt.getTime() + (bin?.opts.delay ?? 0);
    expect(Math.abs(binDue - (answered.deleteAt?.getTime() ?? 0))).toBeLessThan(5);

    const reply = await db.warmupMessage.findFirst({
      where: { workspaceId: seedWorkspace, fromMailboxId: answered.seedMailboxId, seedMailboxId: inbox.id, turn: 2 },
    });
    expect(reply).toMatchObject({ turn: 2, conversationId: answered.conversationId });
    const record = await db.outboundEmailRecord.findFirst({
      where: { workspaceId: seedWorkspace, key: `warmup:${reply?.token}` },
    });
    const email = record?.message as OutboundEmail | undefined;
    expect(email?.to).toBe(inbox.address);
    expect(email?.subject).toMatch(/^Re: Plans for week/);
    // A seed with no "send from" name signs with its address.
    expect(email?.text).toMatch(/^Thursday is fine by me, thanks for checking\.\n\nseed-\d+-[\w-]+@seeds\.example$/);
    expect(email?.replyTo?.parentMessageId).toBe(received.messageId);
    expect(email?.headers?.['X-Ref-Code']).toBe(reply?.token);
    expect(record?.sendBy).not.toBeNull();

    // Announced again (a re-read): no second answer, no second bin job.
    await seedPlanner.received({ workspaceId: seedWorkspace, inboundId: received.id }, 'job-2', receivedAt);
    expect(
      await db.warmupMessage.count({ where: { workspaceId: seedWorkspace, seedMailboxId: inbox.id, turn: { gt: 1 } } })
    ).toBe(1);
  });

  it('the nightly self-check retires a conversation used too often across the network', async () => {
    const overused = await db.warmupConversation.create({
      data: {
        topic: 'recruiting',
        checked: true,
        usedCount: 9,
        turns: [
          {
            subject: 'Room bookings',
            body: 'Morning, could we move the Friday room booking to the afternoon slot instead?',
          },
          { subject: 'Room bookings', body: 'Yes that works, I will change it on the board now.' },
        ],
      },
    });
    const seed = await db.mailbox.findFirstOrThrow({ where: { workspaceId: seedWorkspace, kind: 'seed' } });
    await db.warmupMessage.createMany({
      data: Array.from({ length: 5 }, (_, i) => ({
        workspaceId: clientWorkspace,
        fromMailboxId: newId(),
        seedMailboxId: seed.id,
        token: `reuse-${i}-${randomUUID()}`,
        conversationId: overused.id,
        turn: 1,
        sentAt: new Date(MORNING.getTime() - i * DAY),
      })),
    });
    const findings = await selfCheck.run(MORNING);
    expect(findings).toContainEqual({ kind: 'conversation_reuse', conversationId: overused.id, uses: 5 });
    expect((await db.warmupConversation.findFirst({ where: { id: overused.id } }))?.checked).toBe(false);
  });

  it('a reply is not sent when the receiving inbox already has its day’s share of warm-up mail', async () => {
    const receivedAt = new Date(MORNING.getTime() + 3 * 3_600_000);
    // A seed answers about 3 in 10, so a few inboxes may be needed before one of their emails would be answered.
    let inbox: ClientInbox | undefined;
    let answered: WarmupMessage | undefined;
    for (let tries = 0; tries < 10 && !answered; tries += 1) {
      inbox = await clientInbox();
      const planned = await db.warmupMessage.findMany({
        where: { workspaceId: clientWorkspace, fromMailboxId: inbox.id },
      });
      const conversation = await db.warmupConversation.findFirst({
        where: { id: planned[0]?.conversationId ?? newId() },
      });
      answered = planned.find((m) =>
        planReply({
          token: m.token,
          turn: 1,
          turns: conversation?.turns.length ?? 2,
          recovery: false,
          seedId: m.seedMailboxId,
          seedProfile: mailboxProfile(m.seedMailboxId),
          seedTimeZone: 'Europe/London',
          receivedAt,
        })
      );
    }
    if (!inbox || !answered) throw new Error('expected one of the planned emails to be answered');
    // The client inbox already receives 60 warm-up emails around that time: the most any mailbox may.
    await db.warmupMessage.createMany({
      data: Array.from({ length: 60 }, (_, i) => ({
        workspaceId: seedWorkspace,
        fromMailboxId: newId(),
        seedMailboxId: inbox.id,
        token: `full-${i}-${randomUUID()}`,
        conversationId: newId(),
        turn: 2,
        sentAt: receivedAt,
      })),
    });
    const received = await db.inboundMessage.create({
      data: {
        workspaceId: seedWorkspace,
        mailboxId: answered.seedMailboxId,
        kind: 'warmup_received',
        providerMessageId: `gm-${randomUUID()}`,
        messageId: `<${randomUUID()}@client.example>`,
        threadId: 'thread-full',
        placement: 'inbox',
        receivedAt,
        warmupToken: answered.token,
      },
    });
    await seedPlanner.received({ workspaceId: seedWorkspace, inboundId: received.id }, 'job-full', receivedAt);
    const reply = await db.warmupMessage.findFirst({
      where: {
        workspaceId: seedWorkspace,
        fromMailboxId: answered.seedMailboxId,
        seedMailboxId: inbox.id,
        conversationId: answered.conversationId,
      },
    });
    expect(reply).toBeNull();
  });

  it('replies booked for the day take their share of the target, and never stop the day being planned', async () => {
    const dayKey = localDay(MORNING, 'Europe/London').key;
    for (let tries = 0; tries < 30; tries += 1) {
      const created = await db.mailbox.create({
        data: {
          workspaceId: clientWorkspace,
          address: `replied-${randomUUID()}@client.example`,
          kind: 'client',
          provider: 'google',
          auth: 'delegation',
          status: 'warming',
          displayName: 'Sam Carter',
          warmup: warm({ startedAt: new Date(MORNING.getTime() - 9 * DAY), day: 8 }),
        },
      });
      // Two replies this inbox already booked for today (answering seeds' replies from yesterday).
      await db.warmupMessage.createMany({
        data: [2, 4].map((turn) => ({
          workspaceId: clientWorkspace,
          fromMailboxId: created.id,
          seedMailboxId: newId(),
          token: `booked-${turn}-${randomUUID()}`,
          conversationId: newId(),
          turn,
          sentAt: new Date(MORNING.getTime() + 4 * 3_600_000),
          dayKey,
        })),
      });
      const outcome = await planner.planInbox(created, MORNING);
      if (outcome?.reason === 'day_off') continue;
      expect(outcome?.result).toBe('planned');
      const target = (await db.mailbox.findFirst({ where: { id: created.id, workspaceId: clientWorkspace } }))?.warmup
        .target;
      const firsts = await db.warmupMessage.count({
        where: {
          workspaceId: clientWorkspace,
          fromMailboxId: created.id,
          turn: 1,
        },
      });
      expect(target).toBeGreaterThan(2);
      expect(firsts).toBe(ownStartsFor(created.id, target ?? 0, 2));
      return;
    }
    throw new Error('no client inbox with a working Tuesday in 30 tries');
  });

  it('marks a sent warm-up email unseen after 90 minutes as not delivered, and only that one, never a bounced one', async () => {
    const delivery = app.get(DeliveryCheckService);
    const now = new Date('2026-11-03T15:00:00Z');
    const sender = newId();
    const rows = [
      { token: `late-${randomUUID()}`, sentAt: new Date(now.getTime() - 2 * 3_600_000), key: 'warmup:' },
      { token: `fresh-${randomUUID()}`, sentAt: new Date(now.getTime() - 30 * 60_000), key: 'warmup:' },
      { token: `devtest-${randomUUID()}`, sentAt: new Date(now.getTime() - 2 * 3_600_000), key: 'warmup-test:' },
      { token: `bounced-${randomUUID()}`, sentAt: new Date(now.getTime() - 2 * 3_600_000), key: 'warmup:' },
    ];
    for (const row of rows) {
      await db.warmupMessage.create({
        data: {
          workspaceId: clientWorkspace,
          fromMailboxId: sender,
          seedMailboxId: newId(),
          token: row.token,
          conversationId: newId(),
          turn: 1,
          sentAt: row.sentAt,
        },
      });
      await db.outboundEmailRecord.create({
        data: {
          workspaceId: clientWorkspace,
          mailboxId: sender,
          key: `${row.key}${row.token}`,
          purpose: 'warmup',
          day: '2026-11-03',
          message: { to: 'seed@seeds.example', subject: 'x', text: 'x' },
          state: 'sent',
          messageId: `<${row.token}@client.example>`,
          sentAt: row.sentAt,
        },
      });
    }
    // The fourth bounced: the bounce counts against the sender already, so it is not also missing.
    await db.inboundMessage.create({
      data: {
        workspaceId: clientWorkspace,
        mailboxId: sender,
        kind: 'bounce',
        providerMessageId: `gm-${randomUUID()}`,
        messageId: `<dsn-${randomUUID()}@seeds.example>`,
        matchedMessageId: `<${rows[3]?.token}@client.example>`,
        placement: 'inbox',
        receivedAt: new Date(now.getTime() - 100 * 60_000),
      },
    });
    expect(await delivery.markMissing(now)).toBe(1);
    const placements = await db.warmupMessage.findMany({
      where: { workspaceId: clientWorkspace, fromMailboxId: sender },
      select: { token: true, placement: true },
    });
    expect(placements.find((m) => m.token === rows[0]?.token)?.placement).toBe('missing');
    expect(placements.find((m) => m.token === rows[1]?.token)?.placement).toBeNull();
    expect(placements.find((m) => m.token === rows[2]?.token)?.placement).toBeNull();
    expect(placements.find((m) => m.token === rows[3]?.token)?.placement).toBeNull();
    // The sender's day row counts the one that never arrived, once.
    const missingCount = async () =>
      (await db.mailboxDay.findFirst({ where: { workspaceId: clientWorkspace, mailboxId: sender } }))?.byProvider.other
        ?.missing;
    expect(await missingCount()).toBe(1);
    // Running again changes nothing.
    expect(await delivery.markMissing(now)).toBe(0);
    expect(await missingCount()).toBe(1);
  });
});

describe('placement test and readiness', () => {
  it('starts warm-up by itself: a connected inbox begins its placement test once, a failing login waits', async () => {
    const starter = app.get(WarmupStartService);
    const connected = await db.mailbox.create({
      data: {
        workspaceId: clientWorkspace,
        address: `connected-${randomUUID()}@client.example`,
        kind: 'client',
        provider: 'google',
        auth: 'delegation',
        status: 'connected',
      },
    });
    const failing = await db.mailbox.create({
      data: {
        workspaceId: clientWorkspace,
        address: `failing-${randomUUID()}@client.example`,
        kind: 'client',
        provider: 'google',
        auth: 'delegation',
        status: 'connected',
        authFailingSince: MORNING,
      },
    });

    expect(await starter.startConnected(MORNING)).toBeGreaterThanOrEqual(1);
    const started = await db.mailbox.findFirst({ where: { id: connected.id, workspaceId: clientWorkspace } });
    expect(started?.status).toBe('testing');
    expect(started?.warmup?.test).toMatchObject({ startedAt: MORNING, daysPlanned: 0 });
    expect((await db.mailbox.findFirst({ where: { id: failing.id, workspaceId: clientWorkspace } }))?.status).toBe(
      'connected'
    );

    // A second run starts nothing twice.
    await starter.startConnected(new Date(MORNING.getTime() + 60_000));
    const again = await db.mailbox.findFirst({ where: { id: connected.id, workspaceId: clientWorkspace } });
    expect(again?.warmup?.test?.startedAt).toEqual(MORNING);
  });

  const testing = (startedAt: Date, daysPlanned: number) => async (): Promise<ClientInbox> => {
    const created = await db.mailbox.create({
      data: {
        workspaceId: clientWorkspace,
        address: `testing-${randomUUID()}@client.example`,
        kind: 'client',
        provider: 'google',
        auth: 'delegation',
        status: 'testing',
        displayName: 'Sam Carter',
        warmup: warm({ test: { startedAt, daysPlanned } }),
      },
    });
    return created;
  };

  it('sends a burst of 10 a day during the test, counts the day, and applies no brakes', async () => {
    const { inbox, outcome } = await planOnWorkingDay(testing(MORNING, 0), MORNING);
    expect(outcome?.result).toBe('planned');
    expect(outcome?.sends).toBe(10);
    const stored = await db.mailbox.findFirst({ where: { id: inbox.id, workspaceId: clientWorkspace } });
    expect(stored?.status).toBe('testing');
    expect(stored?.warmup.test?.daysPlanned).toBe(1);
    expect(stored?.warmup.day).toBe(0);
    expect(stored?.health).toBeNull();
    expect(await db.healthEvent.count({ where: { workspaceId: clientWorkspace, mailboxId: inbox.id } })).toBe(0);
  });

  it('a healthy result skips warm-up to day 14 and plans the first warm-up day at once', async () => {
    const startedAt = new Date(MORNING.getTime() - 3 * DAY);
    const { inbox, outcome } = await planOnWorkingDay(async () => {
      const made = await testing(startedAt, 3)();
      // Under the 10% spam line too, so the first warm-up day is planned in normal mode.
      await landed(made, placements(28, 2), startedAt);
      return made;
    }, MORNING);
    expect(outcome?.result).toBe('planned');
    const stored = await db.mailbox.findFirst({ where: { id: inbox.id, workspaceId: clientWorkspace } });
    expect(stored?.status).toBe('warming');
    expect(stored?.warmup.test).toMatchObject({ daysPlanned: 3, verdict: 'healthy' });
    expect(stored?.warmup.test?.inboxRate).toBeCloseTo(28 / 30);
    expect(stored?.warmup.test?.finishedAt).toEqual(MORNING);
    expect(stored?.warmup.mode).toBe('normal');
    expect(stored?.warmup.recoveryUntil).toBeUndefined();
    // Day 14 from the verdict, and the first warm-up day just planned.
    expect(stored?.warmup.day).toBe(15);
    expect(stored?.warmup.startedAt).toEqual(MORNING);
  });

  it('a damaged result starts at day 0 in recovery mode for 7 days', async () => {
    const startedAt = new Date(MORNING.getTime() - 3 * DAY);
    const { inbox } = await planOnWorkingDay(async () => {
      const made = await testing(startedAt, 3)();
      await landed(made, placements(12, 18), startedAt);
      return made;
    }, MORNING);
    const stored = await db.mailbox.findFirst({ where: { id: inbox.id, workspaceId: clientWorkspace } });
    expect(stored?.status).toBe('warming');
    expect(stored?.warmup.test).toMatchObject({ verdict: 'damaged', inboxRate: 0.4 });
    expect(stored?.warmup.mode).toBe('recovery');
    expect(stored?.warmup.recoveryUntil).toEqual(new Date(MORNING.getTime() + 7 * DAY));
    expect(stored?.warmup.day).toBeLessThanOrEqual(1);
  });

  it('marks an inbox ready from its first days once its records pass, and campaigns start at 5 a day', async () => {
    const passing = await db.domain.create({
      data: {
        workspaceId: clientWorkspace,
        name: `${randomUUID().slice(0, 8)}.example`,
        provider: 'google',
        dns: {
          state: 'passing',
          spf: true,
          dkim: false,
          dkimSelectors: [],
          dmarc: true,
          mx: true,
          problems: [],
          checkedAt: MORNING,
        },
      },
    });
    const { inbox } = await planOnWorkingDay(async () => {
      const made = await clientInboxRecord({
        warmup: warm({ startedAt: new Date(MORNING.getTime() - 2 * DAY), day: 1 }),
        domainId: passing.id,
      });
      await landed(made, placements(28, 2), new Date(MORNING.getTime() - DAY));
      return made;
    }, MORNING);
    const stored = await db.mailbox.findFirst({ where: { id: inbox.id, workspaceId: clientWorkspace } });
    expect(stored?.status).toBe('ready');
    expect(stored?.warmup.readyAt).toEqual(MORNING);

    const limits = await app.get(ColdLimitsService).limitsFor(clientWorkspace, inbox.id, 3, MORNING);
    // 5 on the first ready day: 5 ÷ (1 + 3 follow-ups) leaves room for one new person.
    expect(limits).toEqual({ mature: false, dailyLimit: 5, newContacts: 1 });
  });

  it('keeps an inbox getting ready while its domain has not been checked', async () => {
    const { inbox } = await planOnWorkingDay(
      () => clientInboxRecord({ warmup: warm({ startedAt: new Date(MORNING.getTime() - 2 * DAY), day: 1 }) }),
      MORNING
    );
    const stored = await db.mailbox.findFirst({ where: { id: inbox.id, workspaceId: clientWorkspace } });
    expect(stored?.status).toBe('warming');
  });

  it('sends a ready inbox back to warming when its mail starts landing in spam, and cold sending stops', async () => {
    const { inbox } = await planOnWorkingDay(async () => {
      const made = await clientInboxRecord({
        status: 'ready',
        warmup: warm({
          startedAt: new Date(MORNING.getTime() - 40 * DAY),
          day: 39,
          readyAt: new Date(MORNING.getTime() - 19 * DAY),
        }),
      });
      await landed(made, placements(20, 10), new Date(MORNING.getTime() - 4 * DAY));
      return made;
    }, MORNING);
    const stored = await db.mailbox.findFirst({ where: { id: inbox.id, workspaceId: clientWorkspace } });
    expect(stored?.status).toBe('warming');
    expect(stored?.health?.band).toBe('throttled');

    const limits = await app.get(ColdLimitsService).limitsFor(clientWorkspace, inbox.id, 3, MORNING);
    expect(limits).toEqual({ refusal: 'not_ready', mature: false, dailyLimit: 0, newContacts: 0 });
    expect(await app.get(ColdLimitsService).limitsFor(seedWorkspace, inbox.id, 3, MORNING)).toBeNull();
  });
});
