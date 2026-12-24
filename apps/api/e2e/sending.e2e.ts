import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type AppConfig, loadConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { secretKeyFromBase64 } from '@leadoko/application-generic/crypto/secrets';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { sealMailboxSecret } from '@leadoko/application-generic/mailboxes/mailbox-secret';
import { VALKEY } from '@leadoko/application-generic/queues/valkey.module';
import type { MailAdapter, MailAdapters } from '@leadoko/application-generic/sending/adapters/adapter';
import { createGraphTokens, valkeyTokenStore } from '@leadoko/application-generic/sending/adapters/graph-tokens';
import { createSmtpAdapter } from '@leadoko/application-generic/sending/adapters/smtp-adapter';
import { SENDING_STUCK_AFTER_MS } from '@leadoko/application-generic/sending/limits';
import type { OutboundEmail } from '@leadoko/application-generic/sending/outbound-email';
import { OutboundEmailsService } from '@leadoko/application-generic/sending/outbound-emails.service';
import { MAIL_ADAPTERS, RetryLaterError, SendService } from '@leadoko/application-generic/sending/send.service';
import { SendFailure, type SendFailureKind } from '@leadoko/application-generic/sending/send-errors';
import {
  LeaseUnavailableError,
  SenderMailboxesService,
} from '@leadoko/application-generic/sending/sender-mailboxes.service';
import { SendingModule } from '@leadoko/application-generic/sending/sending.module';
import { DB, type Db, type Prisma } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { json } from '@leadoko/testing/sending';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// docs/sending.md: reserve-then-send against the test database, with the provider replaced by a script. No email
// leaves this process.

/** Answers each send from a script: a failure kind, or success. Every call is counted. */
class ScriptedAdapter implements MailAdapter {
  calls = 0;
  readonly script: (SendFailureKind | 'ok')[] = [];

  async send(_context: unknown, _email: OutboundEmail, messageId: string) {
    this.calls += 1;
    const next = this.script.shift() ?? 'ok';
    if (next !== 'ok') throw new SendFailure(next, `scripted ${next}`, `server said ${next}`);
    return { messageId, providerMessageId: `provider-${this.calls}`, threadId: 'thread-1' };
  }
}

const scripted = new ScriptedAdapter();
const smtpSessions: { login?: [string, string]; raw?: string }[] = [];
const adapters: MailAdapters = {
  graph: scripted,
  gmailApi: scripted,
  // The real SMTP adapter over an in-memory server, so the sealed login is really opened.
  smtp: createSmtpAdapter({
    lookup: async () => [{ address: '203.0.113.10', family: 4 }],
    openSession: () => {
      const session: (typeof smtpSessions)[number] = {};
      smtpSessions.push(session);
      return {
        connect: async () => {},
        login: async (user, pass) => {
          session.login = [user, pass];
        },
        send: async (_envelope, message) => {
          session.raw = message.toString();
          return { response: '250 OK queued' };
        },
        close: () => {},
      };
    },
  }),
};

let app: INestApplicationContext;
let outbound: OutboundEmailsService;
let sender: SendService;
let db: Db;
let config: AppConfig;
const workspaceId = newId();
const email: OutboundEmail = { to: 'seed@example.com', subject: 'Lunch', text: 'Free Friday?' };

beforeAll(async () => {
  config = { ...loadConfig(process.env), SENDING_DISABLED: false };
  const moduleRef = await Test.createTestingModule({
    imports: [ConfigModule, DbModule, SendingModule],
  })
    .overrideProvider(APP_CONFIG)
    .useValue(config)
    .overrideProvider(MAIL_ADAPTERS)
    .useValue(adapters)
    .compile();
  app = await moduleRef.init();
  outbound = app.get(OutboundEmailsService);
  sender = app.get(SendService);
  db = app.get<Db>(DB);
});

afterAll(async () => {
  await app?.close();
});

async function seedMailbox(fields: Partial<Prisma.MailboxUncheckedCreateInput> = {}) {
  const created = await db.mailbox.create({
    data: {
      workspaceId,
      address: `${randomUUID()}@acme.com`,
      kind: 'client',
      provider: 'microsoft',
      auth: 'oauth',
      status: 'warming',
      ...fields,
    },
  });
  return created.id;
}

async function reserve(mailboxId: string, message: OutboundEmail = email) {
  const key = `test:${randomUUID()}`;
  const result = await outbound.reserve({
    workspaceId,
    mailboxId,
    key,
    purpose: 'warmup',
    day: '2026-11-02',
    email: message,
  });
  return { key, result };
}

const job = (key: string) => ({ key, workspaceId });
const recordFor = (key: string) => db.outboundEmailRecord.findFirst({ where: { key, workspaceId } });

describe('reserve then send', () => {
  it('sends once, and a duplicate key or a second job sends nothing', async () => {
    const mailboxId = await seedMailbox();
    const { key, result } = await reserve(mailboxId);
    const before = scripted.calls;

    expect(result).toBe('reserved');
    expect(await sender.process(job(key))).toBe('sent');
    expect(await outbound.reserve({ workspaceId, mailboxId, key, purpose: 'warmup', day: '2026-11-02', email })).toBe(
      'duplicate'
    );
    expect(await sender.process(job(key))).toBe('already_resolved');
    expect(scripted.calls - before).toBe(1);
    expect(await recordFor(key)).toMatchObject({ state: 'sent', attempts: 1, providerMessageId: 'provider-1' });
  });

  it('retries a failure proven not to have sent, then sends', async () => {
    const mailboxId = await seedMailbox();
    const { key } = await reserve(mailboxId);
    scripted.script.push('not_sent');

    await expect(sender.process(job(key))).rejects.toBeInstanceOf(RetryLaterError);
    expect(await recordFor(key)).toMatchObject({ state: 'failed_safe', canRetry: true, attempts: 1 });
    expect(await db.mailboxError.findFirst({ where: { workspaceId, mailboxId } })).toMatchObject({
      code: 'MAILBOX_SEND_DEFERRED',
      kind: 'not_sent',
      serverText: 'server said not_sent',
    });

    expect(await sender.process(job(key))).toBe('sent');
    expect(await recordFor(key)).toMatchObject({ state: 'sent', attempts: 2 });
  });

  it('counts a warm-up email in its mailbox day once, even after a retry', async () => {
    const mailboxId = await seedMailbox();
    const key = `warmup:${randomUUID()}`;
    await outbound.reserve({ workspaceId, mailboxId, key, purpose: 'warmup', day: '2026-11-02', email });
    const warmupSent = async () =>
      (await db.mailboxDay.findFirst({ where: { workspaceId, mailboxId, day: '2026-11-02' } }))?.warmupSent;
    scripted.script.push('not_sent');

    await expect(sender.process(job(key))).rejects.toBeInstanceOf(RetryLaterError);
    expect((await warmupSent()) ?? 0).toBe(0);
    expect(await sender.process(job(key))).toBe('sent');
    expect(await warmupSent()).toBe(1);
    expect(await sender.process(job(key))).toBe('already_resolved');
    expect(await warmupSent()).toBe(1);
  });

  it('never retries an ambiguous failure', async () => {
    const { key } = await reserve(await seedMailbox());
    scripted.script.push('ambiguous');
    const before = scripted.calls;

    expect(await sender.process(job(key))).toBe('ambiguous');
    expect(await sender.process(job(key))).toBe('already_resolved');
    expect(scripted.calls - before).toBe(1);
    expect(await recordFor(key)).toMatchObject({ state: 'ambiguous', canRetry: false });
  });

  it('refuses to send while another engine holds the mailbox lease', async () => {
    const mailboxId = await seedMailbox({ leaseNode: 'engine-other', leaseUntil: new Date(Date.now() + 60_000) });
    const { key } = await reserve(mailboxId);
    const before = scripted.calls;

    await expect(sender.process(job(key))).rejects.toBeInstanceOf(LeaseUnavailableError);
    expect(scripted.calls).toBe(before);
    expect(await recordFor(key)).toMatchObject({ state: 'reserved', attempts: 0 });
  });

  it('marks an inbox with its own login "reconnect" when the provider refuses it', async () => {
    const mailboxId = await seedMailbox();
    const { key } = await reserve(mailboxId);
    scripted.script.push('auth_failed');

    expect(await sender.process(job(key))).toBe('failed_safe');
    expect(await recordFor(key)).toMatchObject({ canRetry: false, lastErrorCode: 'MAILBOX_AUTH_FAILED' });
    const mailbox = await db.mailbox.findFirst({ where: { id: mailboxId, workspaceId } });
    expect(mailbox?.status).toBe('reconnect');
    expect(mailbox?.authFailingSince).toBeInstanceOf(Date);
  });

  it('pauses a company-grant inbox instead, for the grant check to resume', async () => {
    const mailboxId = await seedMailbox({ auth: 'delegation', grantId: newId() });
    const { key } = await reserve(mailboxId);
    scripted.script.push('auth_failed');

    await sender.process(job(key));

    expect((await db.mailbox.findFirst({ where: { id: mailboxId, workspaceId } }))?.status).toBe('paused');
  });

  it('skips a reservation whose mailbox must reconnect, without calling the provider', async () => {
    const { key } = await reserve(await seedMailbox({ status: 'reconnect' }));
    const before = scripted.calls;

    expect(await sender.process(job(key))).toBe('skipped');
    expect(scripted.calls).toBe(before);
  });

  it('opens the sealed login and threads a reply over SMTP', async () => {
    const secretKey = secretKeyFromBase64(config.MAILBOX_ENCRYPTION_KEY);
    const mailboxId = await seedMailbox({
      provider: 'google',
      auth: 'app_password',
      secretSealed: sealMailboxSecret({ kind: 'app_password', password: 'abcdabcdabcdabcd' }, secretKey),
    });
    const { key } = await reserve(mailboxId, {
      ...email,
      replyTo: { parentMessageId: '<p@example.com>', references: ['<root@example.com>'] },
    });

    expect(await sender.process(job(key))).toBe('sent');
    const session = smtpSessions.at(-1);
    expect(session?.login?.[1]).toBe('abcdabcdabcdabcd');
    expect(session?.raw).toContain('In-Reply-To: <p@example.com>');
    expect(session?.raw).toContain('References: <root@example.com> <p@example.com>');
    expect(session?.raw).toContain(`Message-ID: ${(await recordFor(key))?.messageId}`);
  });

  it('refuses to reserve from a mailbox in another workspace', async () => {
    const otherMailbox = await db.mailbox.create({
      data: {
        workspaceId: newId(),
        address: `${randomUUID()}@other.com`,
        kind: 'client',
        provider: 'google',
        auth: 'app_password',
      },
    });

    await expect(reserve(otherMailbox.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('counts every reservation that may have gone against the daily allowance', async () => {
    const mailboxId = await seedMailbox();
    await reserve(mailboxId);
    const { key } = await reserve(mailboxId);
    scripted.script.push('rejected');
    await sender.process(job(key));

    expect(await outbound.dailyCount(workspaceId, mailboxId, '2026-11-02')).toBe(1);
  });
});

describe('Microsoft sign-in renewal', () => {
  it('re-reads a login another job stored, and later opens the one it stored itself', async () => {
    const secretKey = secretKeyFromBase64(config.MAILBOX_ENCRYPTION_KEY);
    const sealed = (refreshToken: string) => sealMailboxSecret({ kind: 'microsoft_oauth', refreshToken }, secretKey);
    const mailboxId = await seedMailbox({ secretSealed: sealed('refresh-1') });
    const store = app.get(SenderMailboxesService);
    const leased = await store.lease({ workspaceId, mailboxId }, 'engine-e2e');
    if (!leased) throw new Error('Mailbox was not leased');

    await db.mailbox.updateMany({ where: { id: mailboxId, workspaceId }, data: { secretSealed: sealed('refresh-2') } });
    expect(store.openSecret(leased)).toEqual({ kind: 'microsoft_oauth', refreshToken: 'refresh-1' });
    expect(await store.reloadSecret(leased)).toEqual({ kind: 'microsoft_oauth', refreshToken: 'refresh-2' });

    await store.saveSecret(leased, { kind: 'microsoft_oauth', refreshToken: 'refresh-3' });
    expect(store.openSecret(leased)).toEqual({ kind: 'microsoft_oauth', refreshToken: 'refresh-3' });
  });

  it('renews once across jobs through the test Valkey, and stores the rotated token', async () => {
    const secretKey = secretKeyFromBase64(config.MAILBOX_ENCRYPTION_KEY);
    const mailboxId = await seedMailbox({
      secretSealed: sealMailboxSecret({ kind: 'microsoft_oauth', refreshToken: 'refresh-1' }, secretKey),
    });
    const store = app.get(SenderMailboxesService);
    let tokenCalls = 0;
    const tokens = createGraphTokens({
      app: { clientId: 'c', clientSecret: 's', tenant: 'common', redirectUri: 'https://x/cb' },
      store: valkeyTokenStore(app.get<Redis>(VALKEY)),
      key: secretKey,
      fetch: (async () => {
        tokenCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 50));
        return json(200, { access_token: 'access-1', refresh_token: 'refresh-2', expires_in: 3600 });
      }) as typeof fetch,
    });
    const jobs = await Promise.all(
      [1, 2, 3].map(async () => {
        const leased = await store.lease({ workspaceId, mailboxId }, 'engine-e2e');
        if (!leased) throw new Error('Mailbox was not leased');
        return {
          mailbox: leased,
          openSecret: () => store.openSecret(leased),
          saveSecret: (secret: Parameters<typeof store.saveSecret>[1]) => store.saveSecret(leased, secret),
          reloadSecret: () => store.reloadSecret(leased),
        };
      })
    );

    expect(await Promise.all(jobs.map((context) => tokens.mailbox(context)))).toEqual([
      'access-1',
      'access-1',
      'access-1',
    ]);
    expect(tokenCalls).toBe(1);
    const later = await store.lease({ workspaceId, mailboxId }, 'engine-e2e');
    expect(later && store.openSecret(later)).toEqual({ kind: 'microsoft_oauth', refreshToken: 'refresh-2' });
  });
});

describe('reclaimer', () => {
  it('calls a send stuck mid-call ambiguous and skips a reservation nobody ran', async () => {
    const mailboxId = await seedMailbox();
    const stuck = await reserve(mailboxId);
    const stale = await reserve(mailboxId);
    const longAgo = new Date(Date.now() - SENDING_STUCK_AFTER_MS - 60_000);
    await db.outboundEmailRecord.updateMany({
      where: { key: stuck.key, workspaceId },
      data: { state: 'sending', claimedAt: longAgo },
    });
    await db.outboundEmailRecord.updateMany({
      where: { key: stale.key, workspaceId },
      data: { createdAt: new Date('2026-01-01') },
    });

    await outbound.reclaim();

    expect(await recordFor(stuck.key)).toMatchObject({ state: 'ambiguous', canRetry: false });
    expect(await recordFor(stale.key)).toMatchObject({ state: 'skipped', skipReason: 'expired' });
  });
});
