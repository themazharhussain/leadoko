import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { EmailOutboxModule } from '@leadoko/application-generic/notify/email-outbox.module';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { QueuesModule } from '@leadoko/application-generic/queues/queues.module';
import { createGmailActions } from '@leadoko/application-generic/reading/actions/gmail-actions';
import type { MailActionSets, MailActions } from '@leadoko/application-generic/reading/actions/mail-actions';
import {
  MAIL_ACTIONS,
  SeedActionService,
  SeedActLaterError,
} from '@leadoko/application-generic/warmup/seed/seed-action.service';
import type { SeedAction } from '@leadoko/application-generic/warmup/seed/seed-plan';
import { SeedPlannerService } from '@leadoko/application-generic/warmup/seed/seed-planner.service';
import { SeedActionsModule } from '@leadoko/application-generic/warmup/seed-actions.module';
import { SEED_DWELL_MIN_MS, SEED_FILE_AFTER_RESCUE_MS } from '@leadoko/application-generic/warmup/shared/limits';
import { DB, type Db } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { json } from '@leadoko/testing/sending';
import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

// docs/reading.md, Seed actions: planning and running a seed's actions against the test database and test Valkey,
// with Gmail replaced by an in-memory mailbox behind the real Gmail action code. No mailbox is contacted.

const DAYTIME = new Date('2026-11-02T10:00:00Z');

/** One Gmail mailbox in memory: message labels and our header, every change recorded, failures on demand. */
class FakeGmail {
  readonly messages = new Map<string, { labels: Set<string>; refCode: string }>();
  readonly changes: string[] = [];
  readonly failures: Response[] = [];
  private labelIds = new Map<string, string>();

  readonly fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const failure = this.failures.shift();
    if (failure) return failure;
    const url = new URL(String(input));
    const path = url.pathname.replace('/gmail/v1/users/me', '');
    if (path === '/labels') return this.labels(init);
    const [, , id = '', verb] = path.split('/');
    const message = this.messages.get(decodeURIComponent(id));
    if (!message) return json(404, { error: { code: 404, message: 'Requested entity was not found.' } });
    if (verb !== 'modify') {
      return json(200, {
        id,
        labelIds: [...message.labels],
        payload: { headers: [{ name: 'X-Ref-Code', value: message.refCode }] },
      });
    }
    const change = JSON.parse(String(init?.body)) as { addLabelIds?: string[]; removeLabelIds?: string[] };
    for (const label of change.removeLabelIds ?? []) message.labels.delete(label);
    for (const label of change.addLabelIds ?? []) message.labels.add(label);
    this.changes.push(`${id}: +${(change.addLabelIds ?? []).join(',')} -${(change.removeLabelIds ?? []).join(',')}`);
    return json(200, { id });
  }) as typeof fetch;

  private labels(init?: RequestInit): Response {
    if (init?.method === 'POST') {
      const { name } = JSON.parse(String(init.body)) as { name: string };
      this.labelIds.set(name, `Label_${this.labelIds.size + 1}`);
      return json(200, { id: this.labelIds.get(name), name });
    }
    return json(200, { labels: [...this.labelIds].map(([name, id]) => ({ id, name })) });
  }
}

const gmail = new FakeGmail();
const unused = new Proxy({} as MailActions, {
  get: () => () => Promise.reject(new Error('Only the Gmail actions are used here')),
});
const actionSets: MailActionSets = {
  imap: unused,
  graph: unused,
  gmailApi: createGmailActions({ accessToken: async () => 'token-1', fetch: gmail.fetch }),
};

let app: INestApplicationContext;
let planner: SeedPlannerService;
let actions: SeedActionService;
let queue: Queue;
let db: Db;
const seedWorkspace = newId();
const clientWorkspace = newId();

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [ConfigModule, DbModule, QueuesModule, EmailOutboxModule, SeedActionsModule],
  })
    .overrideProvider(APP_CONFIG)
    .useValue(loadConfig(process.env))
    .overrideProvider(MAIL_ACTIONS)
    .useValue(actionSets)
    .compile();
  app = await moduleRef.init();
  planner = app.get(SeedPlannerService);
  actions = app.get(SeedActionService);
  queue = app.get<Queue>(getQueueToken(QUEUES.SEED_ACT));
  db = app.get<Db>(DB);
});

afterEach(async () => {
  gmail.failures.length = 0;
  await queue.obliterate({ force: true });
});

afterAll(async () => {
  await app?.close();
});

/** A seed with one warm-up email from a client inbox, stored by reading as it landed, and Gmail holding it. */
async function receivedWarmup(placement: 'spam' | 'inbox') {
  const seed = await db.mailbox.create({
    data: {
      workspaceId: seedWorkspace,
      address: `${randomUUID()}@seeds.example`,
      kind: 'seed',
      provider: 'google',
      auth: 'delegation',
      status: 'warming',
    },
  });
  const token = `tok-${randomUUID()}`;
  await db.warmupMessage.create({
    data: {
      workspaceId: clientWorkspace,
      fromMailboxId: newId(),
      seedMailboxId: seed.id,
      token,
      conversationId: newId(),
      turn: 1,
      sentAt: DAYTIME,
      placement,
    },
  });
  const gmailId = `g-${randomUUID()}`;
  gmail.messages.set(gmailId, { labels: new Set([placement === 'spam' ? 'SPAM' : 'INBOX', 'UNREAD']), refCode: token });
  const stored = await db.inboundMessage.create({
    data: {
      workspaceId: seedWorkspace,
      mailboxId: seed.id,
      kind: 'warmup_received',
      providerMessageId: gmailId,
      messageId: `<${randomUUID()}@client.example>`,
      placement,
      receivedAt: DAYTIME,
      warmupToken: token,
    },
  });
  const job = { workspaceId: seedWorkspace, inboundId: stored.id };
  return { seed, token, gmailId, inboundId: stored.id, job };
}

const run = (job: { workspaceId: string; inboundId: string }, action: SeedAction, attempt = 1) =>
  actions.process({ ...job, action }, { jobId: `test-${action}`, attempt, maxAttempts: 4 });
const queuedJobs = async (inboundId: string) =>
  (await queue.getJobs(['delayed', 'waiting'])).filter((queued) => queued.data.inboundId === inboundId);
const queuedActions = async (inboundId: string) => (await queuedJobs(inboundId)).map((queued) => queued.id).sort();
const delays = async (inboundId: string) =>
  Object.fromEntries((await queuedJobs(inboundId)).map((queued) => [queued.data.action, queued.opts.delay ?? 0]));
const jobIds = (inboundId: string, names: SeedAction[]) =>
  names.map((action) => `seed-act-${inboundId}-${action}`).sort();
const recordOf = (id: string) => db.inboundMessage.findFirst({ where: { id, workspaceId: seedWorkspace } });
const warmupOf = (token: string) => db.warmupMessage.findFirst({ where: { token, workspaceId: clientWorkspace } });

/** Dice in the planner's order: rescue, neglect, read, important, star, wait; then 0.5 for ever. */
const dice =
  (...values: number[]) =>
  () =>
    values.shift() ?? 0.5;
const EVERYTHING = () => dice(0, 0.99, 0, 0, 0, 0.5);
const NEGLECTED = () => dice(0, 0, 0, 0, 0, 0.5);

describe('a warm-up email in spam', () => {
  it('is planned once: rescue and file straight away, read, important and star after a wait', async () => {
    const { inboundId, job } = await receivedWarmup('spam');

    expect(await planner.received(job, 'j1', DAYTIME, EVERYTHING())).toBe('planned');
    const first = await queuedActions(inboundId);
    expect(await planner.received(job, 'j2', new Date(DAYTIME.getTime() + 60_000), () => 0.99)).toBe('planned');

    expect(first).toEqual(jobIds(inboundId, ['rescue', 'file', 'read', 'important', 'star']));
    expect(await queuedActions(inboundId)).toEqual(first);
    const waits = await delays(inboundId);
    expect(waits.rescue).toBe(0);
    expect(waits.file).toBe(SEED_FILE_AFTER_RESCUE_MS);
    expect(waits.read).toBeGreaterThanOrEqual(SEED_DWELL_MIN_MS);
    expect(waits.important).toBeGreaterThan(waits.read);
    expect(waits.star).toBeGreaterThan(waits.important);
    const stored = await recordOf(inboundId);
    expect(stored?.seedPlan?.neglected).toBe(false);
    expect(stored?.seedPlan?.actions.map((planned) => planned.action)).toEqual([
      'rescue',
      'file',
      'read',
      'important',
      'star',
    ]);
  });

  it('is rescued, filed, read, marked important and starred exactly once, even when every job runs twice', async () => {
    const { token, gmailId, inboundId, job } = await receivedWarmup('spam');
    await planner.received(job, 'j1', DAYTIME, EVERYTHING());

    for (const action of ['rescue', 'file', 'read', 'important', 'star'] as const) {
      expect(await run(job, action)).toBe('done');
      expect(await run(job, action)).toBe('already_recorded');
    }

    expect(gmail.changes.filter((change) => change.startsWith(gmailId))).toEqual([
      `${gmailId}: +INBOX -SPAM`,
      `${gmailId}: +Label_1 -INBOX`,
      `${gmailId}: + -UNREAD`,
      `${gmailId}: +IMPORTANT -`,
      `${gmailId}: +STARRED -`,
    ]);
    const sent = await warmupOf(token);
    expect(sent).toMatchObject({ rescued: true, placement: 'spam' });
    expect(sent?.rescuedAt).toBeInstanceOf(Date);
    expect(sent?.openedAt).toBeInstanceOf(Date);
    const stored = await recordOf(inboundId);
    for (const action of ['rescue', 'file', 'read', 'important', 'star'] as const)
      expect(stored?.seedActions?.[action]?.result).toBe('done');
  });

  it('files only after the rescue: a file job that comes first tries again later, changing nothing', async () => {
    const { gmailId, inboundId, job } = await receivedWarmup('spam');
    await planner.received(job, 'j1', DAYTIME, EVERYTHING());

    await expect(run(job, 'file', 1)).rejects.toBeInstanceOf(SeedActLaterError);
    expect(gmail.changes.filter((change) => change.startsWith(gmailId))).toEqual([]);
    expect((await recordOf(inboundId))?.seedActions).toBeNull();

    expect(await run(job, 'rescue')).toBe('done');
    expect(await run(job, 'file', 2)).toBe('done');
    expect(gmail.changes.filter((change) => change.startsWith(gmailId))).toEqual([
      `${gmailId}: +INBOX -SPAM`,
      `${gmailId}: +Label_1 -INBOX`,
    ]);
  });

  it('when neglected, is still rescued and filed straight away, but left unread', async () => {
    const { token, gmailId, inboundId, job } = await receivedWarmup('spam');

    await planner.received(job, 'j1', DAYTIME, NEGLECTED());
    expect(await queuedActions(inboundId)).toEqual(jobIds(inboundId, ['rescue', 'file']));
    expect(await run(job, 'rescue')).toBe('done');
    expect(await run(job, 'file')).toBe('done');

    expect(gmail.messages.get(gmailId)?.labels).toEqual(new Set(['UNREAD', 'Label_1']));
    const stored = await recordOf(inboundId);
    expect(stored?.seedPlan?.neglected).toBe(true);
    expect(stored?.seedActions?.rescue?.result).toBe('done');
    expect(stored?.seedActions?.file?.result).toBe('done');
    const sent = await warmupOf(token);
    expect(sent?.rescued).toBe(true);
    expect(sent?.openedAt).toBeNull();
  });

  it('runs a plan an older release stored (rescue, read, file and "ignored") as it was planned', async () => {
    const { inboundId, job } = await receivedWarmup('spam');
    const at = (minutes: number) => new Date(DAYTIME.getTime() + minutes * 60_000);
    await db.inboundMessage.updateMany({
      where: { id: inboundId, workspaceId: seedWorkspace },
      data: {
        seedPlan: {
          ignored: false,
          actions: [
            { action: 'rescue', at: at(0) },
            { action: 'read', at: at(5) },
            { action: 'file', at: at(9) },
          ],
          plannedAt: DAYTIME,
        },
      },
    });

    expect(await planner.received(job, 'j1', DAYTIME, EVERYTHING())).toBe('planned');
    expect(await queuedActions(inboundId)).toEqual(jobIds(inboundId, ['rescue', 'read', 'file']));
    expect(await delays(inboundId)).toEqual({ rescue: 0, read: 5 * 60_000, file: 9 * 60_000 });
  });

  it('records a message the person already deleted as not found, with no error', async () => {
    const { seed, gmailId, inboundId, job } = await receivedWarmup('spam');
    gmail.messages.delete(gmailId);

    expect(await run(job, 'rescue')).toBe('not_found');
    expect((await recordOf(inboundId))?.seedActions?.rescue?.result).toBe('not_found');
    expect(await db.mailboxError.count({ where: { workspaceId: seedWorkspace, mailboxId: seed.id } })).toBe(0);
  });
});

describe('a warm-up email in the inbox', () => {
  it('is filed straight away and read later, never moved out of spam', async () => {
    const { token, gmailId, inboundId, job } = await receivedWarmup('inbox');

    await planner.received(job, 'j1', DAYTIME, dice(0, 0.99, 0, 0.99, 0.99, 0.5));
    expect(await queuedActions(inboundId)).toEqual(jobIds(inboundId, ['file', 'read']));
    expect((await delays(inboundId)).file).toBe(0);
    expect(await run(job, 'read')).toBe('done');

    expect(gmail.changes.filter((change) => change.startsWith(gmailId))).toEqual([`${gmailId}: + -UNREAD`]);
    const sent = await warmupOf(token);
    expect(sent?.rescued).toBe(false);
    expect(sent?.openedAt).toBeInstanceOf(Date);
  });
});

describe('messages that are not warm-up emails', () => {
  it('plan nothing, and a seed action aimed at one touches nothing', async () => {
    const { seed } = await receivedWarmup('inbox');
    const reply = await db.inboundMessage.create({
      data: {
        workspaceId: seedWorkspace,
        mailboxId: seed.id,
        kind: 'reply',
        providerMessageId: `g-${randomUUID()}`,
        placement: 'spam',
        receivedAt: DAYTIME,
      },
    });
    const job = { workspaceId: seedWorkspace, inboundId: reply.id };
    const changesBefore = gmail.changes.length;

    expect(await planner.received(job, 'j1', DAYTIME, () => 0.5)).toBe('not_warmup');
    expect(await queuedActions(reply.id)).toEqual([]);
    expect(await run(job, 'rescue')).toBe('not_found');
    expect(gmail.changes.length).toBe(changesBefore);
    expect((await recordOf(reply.id))?.seedActions).toBeNull();
  });

  it('cannot reach another workspace’s message', async () => {
    const { inboundId } = await receivedWarmup('spam');
    const job = { workspaceId: newId(), inboundId };

    expect(await planner.received(job, 'j1', DAYTIME, () => 0.5)).toBe('not_found');
    expect(await run(job, 'rescue')).toBe('not_found');
  });
});

describe('failures', () => {
  it('marks the seed "reconnect" when Google refuses the token, keeping its words', async () => {
    const { seed, inboundId, job } = await receivedWarmup('spam');
    gmail.failures.push(json(401, { error: { message: 'Invalid Credentials' } }));

    expect(await run(job, 'rescue')).toBe('auth_failed');
    expect((await db.mailbox.findFirst({ where: { id: seed.id, workspaceId: seedWorkspace } }))?.status).toBe(
      'reconnect'
    );
    expect(
      await db.mailboxError.findFirst({ where: { workspaceId: seedWorkspace, mailboxId: seed.id } })
    ).toMatchObject({
      operation: 'warmup_action',
      code: 'MAILBOX_AUTH_FAILED',
      serverText: '401 Invalid Credentials',
    });
    expect((await recordOf(inboundId))?.seedActions?.rescue?.result).toBe('failed');
  });

  it('retries an outage, then gives up on the last attempt and records it as failed', async () => {
    const { seed, token, inboundId, job } = await receivedWarmup('spam');
    gmail.failures.push(json(503, { error: { message: 'Backend Error' } }));
    gmail.failures.push(json(503, { error: { message: 'Backend Error' } }));

    await expect(run(job, 'rescue', 1)).rejects.toBeInstanceOf(SeedActLaterError);
    expect((await recordOf(inboundId))?.seedActions).toBeNull();
    expect(await run(job, 'rescue', 4)).toBe('failed');

    const kept = await db.mailboxError.findMany({
      where: { workspaceId: seedWorkspace, mailboxId: seed.id },
      orderBy: { id: 'asc' },
    });
    expect(kept.map((error) => error.code)).toEqual(['WARMUP_ACTION_FAILED', 'WARMUP_ACTION_FAILED']);
    expect((await recordOf(inboundId))?.seedActions?.rescue?.result).toBe('failed');
    expect((await warmupOf(token))?.rescued).toBe(false);
  });
});
