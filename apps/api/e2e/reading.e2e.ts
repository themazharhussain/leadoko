import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { loadConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { QueuesModule } from '@leadoko/application-generic/queues/queues.module';
import { INBOUND_EVENTS } from '@leadoko/application-generic/reading/inbound-intake';
import { PollPlanner } from '@leadoko/application-generic/reading/poll-planner.service';
import { MAIL_READERS, ReadLaterError, ReadService } from '@leadoko/application-generic/reading/read.service';
import { createGmailReader } from '@leadoko/application-generic/reading/readers/gmail-reader';
import type { MailReaders } from '@leadoko/application-generic/reading/readers/reader';
import { ReadingModule } from '@leadoko/application-generic/reading/reading.module';
import { SendFailure } from '@leadoko/application-generic/sending/send-errors';
import { DB, type Db, type Prisma } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { fetchedFrom, RecordingEvents, ScriptedReader, scriptedPage } from '@leadoko/testing/reading';
import { json } from '@leadoko/testing/sending';
import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// docs/reading.md: reading new mail against the test database, with the provider replaced by scripted pages or a
// scripted Gmail API. No mailbox is contacted.

const scripted = new ScriptedReader();
const events = new RecordingEvents();
let gmailReplies: (Response | Error)[] = [];
const gmailRequests: string[] = [];
const readers: MailReaders = {
  imap: scripted,
  graph: scripted,
  gmailApi: createGmailReader({
    accessToken: async () => 'token-1',
    fetch: (async (url: string | URL | Request) => {
      gmailRequests.push(String(url));
      const reply = gmailReplies.shift();
      if (!reply || reply instanceof Error) throw reply ?? new Error(`Unexpected request to ${String(url)}`);
      return reply;
    }) as typeof fetch,
  }),
};

let app: INestApplicationContext;
let reads: ReadService;
let db: Db;
const workspaceId = newId();
const OURS = `<lk.${randomUUID()}@acme.com>`;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [ConfigModule, DbModule, QueuesModule, ReadingModule],
  })
    .overrideProvider(APP_CONFIG)
    .useValue(loadConfig(process.env))
    .overrideProvider(MAIL_READERS)
    .useValue(readers)
    .overrideProvider(INBOUND_EVENTS)
    .useValue(events)
    .compile();
  app = await moduleRef.init();
  reads = app.get(ReadService);
  db = app.get<Db>(DB);
  await db.outboundEmailRecord.create({
    data: {
      workspaceId,
      mailboxId: newId(),
      key: `campaign:${randomUUID()}`,
      purpose: 'campaign',
      day: '2026-11-02',
      message: { to: 'tom@prospect.com', subject: 'Hello', text: 'Hi Tom' },
      state: 'sent',
      messageId: OURS,
    },
  });
});

afterAll(async () => {
  await app?.close();
});

beforeEach(() => {
  scripted.runs.length = 0;
  gmailReplies = [];
});

async function seedMailbox(fields: Partial<Prisma.MailboxUncheckedCreateInput> = {}) {
  const created = await db.mailbox.create({
    data: {
      workspaceId,
      address: `${randomUUID()}@acme.com`,
      kind: 'client',
      provider: 'imap',
      auth: 'password',
      status: 'warming',
      ...fields,
    },
  });
  return created.id;
}

const job = (mailboxId: string) => ({ workspaceId, mailboxId });
const storedFor = (mailboxId: string) => db.inboundMessage.findMany({ where: { workspaceId, mailboxId } });
const syncOf = async (id: string) => (await db.mailbox.findFirst({ where: { id, workspaceId } }))?.sync;
const marker = (uidNext: number) => ({ imapInbox: { path: 'INBOX', uidValidity: '7', uidNext } });

describe('what is stored', () => {
  it('stores nothing at all for mail that is not ours, and still moves the marker', async () => {
    const mailboxId = await seedMailbox();
    scripted.runs.push([
      scriptedPage(
        [
          fetchedFrom('From: news@shop.example\nSubject: 20% off\nPrecedence: bulk'),
          fetchedFrom('From: friend@else.example\nIn-Reply-To: <not-ours@else.example>'),
          fetchedFrom(`From: x@y.example\nX-Ref-Code: nobody-sent-this`),
        ],
        marker(40)
      ),
    ]);

    expect(await reads.process(job(mailboxId))).toBe('read');
    expect(await storedFor(mailboxId)).toEqual([]);
    expect((await syncOf(mailboxId))?.imapInbox?.uidNext).toBe(40);
  });

  it('stores a reply to our email once, with an excerpt, even when it is read twice', async () => {
    const mailboxId = await seedMailbox();
    const reply = fetchedFrom(`From: Tom <tom@prospect.com>\nMessage-ID: <r1@prospect.com>\nIn-Reply-To: ${OURS}`, {
      threadId: 'thread-7',
    });
    const page = () => scriptedPage([reply], marker(12), { reply: 'Yes, Tuesday works.\n> Hi Tom' });
    scripted.runs.push([page()], [page()]);
    const before = events.announced.length;

    await reads.process(job(mailboxId));
    await reads.process(job(mailboxId));

    const stored = await storedFor(mailboxId);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      kind: 'reply',
      fromAddress: 'tom@prospect.com',
      messageId: '<r1@prospect.com>',
      matchedMessageId: OURS,
      threadId: 'thread-7',
      excerpt: 'Yes, Tuesday works.',
      placement: 'inbox',
    });
    expect(stored[0]?.outboundKey).toMatch(/^campaign:/);
    expect(events.announced.length - before).toBe(1);
  });

  it('stores a bounce that quotes our Message-ID in its body, with its cause and none of its text', async () => {
    const mailboxId = await seedMailbox();
    const bounce = fetchedFrom(
      'From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>\n' +
        'Content-Type: multipart/report; report-type=delivery-status; boundary="b"'
    );
    const report =
      'Content-Type: multipart/report\n\n' +
      '550 5.7.1 Service unavailable; Client host [203.0.113.7] blocked using zen.spamhaus.org\n' +
      `Content-Type: message/rfc822\n\nMessage-ID: ${OURS}`;
    scripted.runs.push([scriptedPage([bounce], marker(5), { bounce: report })]);

    await reads.process(job(mailboxId));

    const [stored] = await storedFor(mailboxId);
    expect(stored).toMatchObject({
      kind: 'bounce',
      matchedMessageId: OURS,
      fromAddress: 'mailer-daemon@googlemail.com',
      bounceCause: 'reputation_block',
      bounceCauseSource: 'rules',
    });
    expect(stored?.excerpt).toBeNull();
  });

  it('records where a warm-up email landed on the client workspace, found by its token', async () => {
    const seedId = await seedMailbox({ kind: 'seed' });
    const clientWorkspace = newId();
    const token = `tok-${randomUUID()}`;
    const fromMailboxId = newId();
    await db.warmupMessage.create({
      data: {
        workspaceId: clientWorkspace,
        fromMailboxId,
        seedMailboxId: seedId,
        token,
        conversationId: newId(),
        turn: 1,
        sentAt: new Date(),
      },
    });
    scripted.runs.push([
      scriptedPage([fetchedFrom(`From: sam@client.com\nX-Ref-Code: ${token}`, { placement: 'spam' })], {}),
    ]);

    await reads.process(job(seedId));

    expect((await db.warmupMessage.findFirst({ where: { token, workspaceId: clientWorkspace } }))?.placement).toBe(
      'spam'
    );
    const [stored] = await storedFor(seedId);
    expect(stored).toMatchObject({ kind: 'warmup_received', warmupToken: token, placement: 'spam' });
    expect(stored?.expiresAt).toBeInstanceOf(Date);
    // The sender's day row counts the landing under the provider that received it (an IMAP seed: other).
    const day = await db.mailboxDay.findFirst({ where: { workspaceId: clientWorkspace, mailboxId: fromMailboxId } });
    expect(day?.byProvider.other).toMatchObject({ spam: 1 });
    expect(day?.byProvider.other?.inbox ?? 0).toBe(0);
    expect(day?.warmupSpam).toBe(1);
  });

  it('keeps the marker when storing fails, then stores and announces on the next read', async () => {
    const mailboxId = await seedMailbox({ sync: marker(3) });
    const reply = fetchedFrom(`From: tom@prospect.com\nIn-Reply-To: ${OURS}`);
    scripted.runs.push([scriptedPage([reply], marker(9))], [scriptedPage([reply], marker(9))]);
    events.failNext = true;

    await expect(reads.process(job(mailboxId))).rejects.toBeInstanceOf(ReadLaterError);
    expect((await syncOf(mailboxId))?.imapInbox?.uidNext).toBe(3);

    expect(await reads.process(job(mailboxId))).toBe('read');
    const stored = await storedFor(mailboxId);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.announcedAt).toBeInstanceOf(Date);
    expect((await syncOf(mailboxId))?.imapInbox?.uidNext).toBe(9);
  });
});

describe('markers (Gmail API, scripted)', () => {
  it('starts from the current historyId when nothing arrived since the mailbox was connected', async () => {
    const mailboxId = await seedMailbox({ provider: 'google', auth: 'delegation' });
    gmailReplies = [json(200, { historyId: '7700' }), json(200, { resultSizeEstimate: 0 })];
    const before = gmailRequests.length;

    await reads.process(job(mailboxId));

    expect((await syncOf(mailboxId))?.gmailHistoryId).toBe('7700');
    expect(gmailRequests.length - before).toBe(2);
    expect(await storedFor(mailboxId)).toEqual([]);
  });

  it('reads mail that arrived before the first read, once, then continues from the historyId taken first', async () => {
    const mailboxId = await seedMailbox({ provider: 'google', auth: 'delegation' });
    const stored = await db.mailbox.findFirst({ where: { id: mailboxId, workspaceId } });
    const connectedAt = stored?.createdAt ?? new Date();
    const reply = {
      id: 'early-1',
      threadId: 'thread-9',
      labelIds: ['INBOX'],
      internalDate: String(connectedAt.getTime() + 1000),
      payload: {
        headers: [
          { name: 'From', value: 'tom@prospect.com' },
          { name: 'In-Reply-To', value: OURS },
        ],
      },
    };
    const text = { payload: { mimeType: 'text/plain', body: { data: Buffer.from('Sure.').toString('base64url') } } };
    gmailReplies = [
      json(200, { historyId: '8800' }),
      json(200, { messages: [{ id: 'early-1', threadId: 'thread-9' }] }),
      json(200, reply),
      json(200, text),
      // The next run's history repeats the message: it is read again but not stored or announced again.
      json(200, { history: [{ id: '8801', messagesAdded: [{ message: { id: 'early-1' } }] }], historyId: '8801' }),
      json(200, reply),
    ];
    const before = { requests: gmailRequests.length, announced: events.announced.length };

    await reads.process(job(mailboxId));
    expect((await syncOf(mailboxId))?.gmailHistoryId).toBe('8800');
    await reads.process(job(mailboxId));

    const list = new URL(gmailRequests[before.requests + 1] ?? '');
    expect(list.searchParams.get('q')).toBe(`after:${Math.floor(connectedAt.getTime() / 1000)} {in:inbox in:spam}`);
    expect(await storedFor(mailboxId)).toEqual([expect.objectContaining({ kind: 'reply', excerpt: 'Sure.' })]);
    expect(events.announced.length - before.announced).toBe(1);
    expect((await syncOf(mailboxId))?.gmailHistoryId).toBe('8801');
  });

  it('starts again from now when Gmail has dropped the stored history', async () => {
    const mailboxId = await seedMailbox({ provider: 'google', auth: 'delegation', sync: { gmailHistoryId: '12' } });
    gmailReplies = [
      json(404, { error: { message: 'Requested entity was not found.' } }),
      json(200, { historyId: '9900' }),
    ];

    expect(await reads.process(job(mailboxId))).toBe('read');
    expect((await syncOf(mailboxId))?.gmailHistoryId).toBe('9900');
  });
});

describe('failures', () => {
  it('marks the inbox "reconnect" when the provider refuses the login, with its words kept', async () => {
    const mailboxId = await seedMailbox();
    scripted.runs.push(new SendFailure('auth_failed', 'IMAP login refused', 'NO [AUTHENTICATIONFAILED] Invalid'));

    expect(await reads.process(job(mailboxId))).toBe('auth_failed');
    expect((await db.mailbox.findFirst({ where: { id: mailboxId, workspaceId } }))?.status).toBe('reconnect');
    expect(await db.mailboxError.findFirst({ where: { workspaceId, mailboxId } })).toMatchObject({
      operation: 'read',
      code: 'MAILBOX_AUTH_FAILED',
      serverText: 'NO [AUTHENTICATIONFAILED] Invalid',
    });
  });

  it('retries any other failure later and leaves the marker alone', async () => {
    const mailboxId = await seedMailbox({ sync: marker(3) });
    scripted.runs.push(new SendFailure('not_sent', 'IMAP read failed', 'BYE server shutting down'));

    await expect(reads.process(job(mailboxId))).rejects.toBeInstanceOf(ReadLaterError);
    expect((await syncOf(mailboxId))?.imapInbox?.uidNext).toBe(3);
    expect(await db.mailboxError.findFirst({ where: { workspaceId, mailboxId } })).toMatchObject({
      code: 'MAILBOX_READ_FAILED',
    });
  });

  it('does not read a paused or reconnect inbox', async () => {
    const mailboxId = await seedMailbox({ status: 'paused' });
    scripted.runs.push(new Error('must not be called'));

    expect(await reads.process(job(mailboxId))).toBe('skipped');
  });
});

describe('poll planner', () => {
  it('queues one check per readable mailbox per slot, however often it plans', async () => {
    const queue = app.get<Queue>(getQueueToken(QUEUES.MAILBOX_POLL));
    const planner = app.get(PollPlanner);
    const readable = await seedMailbox();
    const paused = await seedMailbox({ status: 'reconnect' });
    const at = new Date('2026-11-02T09:01:00Z');

    await planner.planAll(at);
    const counts = await queue.getJobCounts();
    await planner.planAll(at);

    expect(await queue.getJobCounts()).toEqual(counts);
    const ids = (await queue.getJobs(['delayed', 'waiting'])).map((queued) => queued.data.mailboxId);
    expect(ids).toContain(String(readable));
    expect(ids).not.toContain(String(paused));
    await queue.obliterate({ force: true });
  });
});
