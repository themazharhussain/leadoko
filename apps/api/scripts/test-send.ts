import '@leadoko/application-generic/config/load-env';
import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { acrossWorkspaces } from '@leadoko/application-generic/db/tenancy';
import { addSignature, signatureToAdd } from '@leadoko/application-generic/mailboxes/signatures/add-signature';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { QueuesModule } from '@leadoko/application-generic/queues/queues.module';
import { pollJobOptions } from '@leadoko/application-generic/reading/read-jobs';
import { OutboundEmailsService } from '@leadoko/application-generic/sending/outbound-emails.service';
import { sendJobOptions } from '@leadoko/application-generic/sending/send-job';
import { SendingModule } from '@leadoko/application-generic/sending/sending.module';
import { testSendRefusal } from '@leadoko/application-generic/sending/test-send-guard';
import { signWarmupTurn } from '@leadoko/application-generic/warmup/shared/sign-off';
import { DB, type Db, type Mailbox } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { getQueueToken } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Queue } from 'bullmq';

// Script: sends one ordinary-looking email to one of our own test inboxes. Usage: npm run script -- test-send <from mailbox> <to test inbox>
// Dev only: reserves one email from a connected mailbox to one of our own test inboxes and queues it for the engine's
// sender, so the whole real path runs. With --warmup it is a real warm-up email: a warm-up record, our hidden code,
// and a read of the receiving inbox ~90 seconds later, so the seed actions (rescue from spam, read, file) can be seen.
// With --signed it carries what a campaign email would: the mailbox's full signature, with an HTML part (a warm-up
// email is always signed with the sender's name only, docs/signature.md).
//   npm run script -- test-send <from> <to> [--warmup] [--signed]

// Even a test goes through real spam filters, which judge the mailbox by what it sends, so it reads like an ordinary
// email between colleagues: never "test", never a brand name, never "no reply needed".
const TEST_MESSAGES = [
  {
    subject: 'Thursday catch-up',
    text: 'Hi,\n\nAre we still on for Thursday at 2? Happy to move it to Friday morning if that suits you better.\n\nThanks',
  },
  {
    subject: 'Quote for the spring order',
    text: 'Hi,\n\nCould you send over the updated quote when you get a chance? We are hoping to confirm numbers by the end of the week.\n\nCheers',
  },
  {
    subject: 'Notes from this morning',
    text: 'Hi,\n\nThanks for the call earlier. I have written up the main points and will share them once I have tidied them up.\n\nBest',
  },
  {
    subject: 'Invoice question',
    text: 'Hi,\n\nQuick one: should the March invoice go to the same address as before, or to the new office?\n\nThanks a lot',
  },
  {
    subject: 'Next steps on the project',
    text: 'Hi,\n\nI have had a look at the plan and it all makes sense. Shall we agree the timings on Monday?\n\nSpeak soon',
  },
] as const;

function pickTestMessage(): { subject: string; text: string } {
  return TEST_MESSAGES[Math.floor(Math.random() * TEST_MESSAGES.length)] ?? TEST_MESSAGES[0];
}

// A warm-up email signs with the name; --signed adds the campaign signature. The test messages end with a bare
// sign-off, as the library does, so the name or signature lands where a person would put it.
function composeTestMessage(
  mailbox: Pick<Mailbox, 'address' | 'displayName' | 'signature'>,
  asWarmup: boolean,
  withSignature: boolean
): { subject: string; text: string; html?: string } {
  const { subject, text } = pickTestMessage();
  if (asWarmup) return { subject, text: signWarmupTurn(text, mailbox.displayName, mailbox.address) };
  const signature = withSignature ? signatureToAdd(mailbox) : null;
  return signature ? { subject, ...addSignature({ text }, signature) } : { subject, text };
}

@Module({ imports: [ConfigModule, DbModule, QueuesModule, SendingModule] })
class TestSendModule {}

const warmup = process.argv.includes('--warmup');
const signed = process.argv.includes('--signed');
const [from, to] = process.argv.slice(2).filter((arg) => !['--', '--warmup', '--signed'].includes(arg));
// Gives the sender time to deliver before the receiving inbox is read.
const READ_AFTER_MS = 90_000;
const print = (line: string) => process.stdout.write(`${line}\n`);
if (!from || !to) {
  print('Usage: npm run script -- test-send <from mailbox address> <to test inbox> [--warmup] [--signed]');
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(TestSendModule, { logger: ['error'] });
try {
  const config = app.get<AppConfig>(APP_CONFIG);
  const refusal = testSendRefusal(config, to);
  if (refusal) throw new Error(`Refused: ${refusal}`);

  const db = app.get<Db>(DB);
  const [mailbox, seed] = await acrossWorkspaces('dev test send looks up the two mailboxes by address', () =>
    Promise.all([
      db.mailbox.findFirst({
        where: { address: from.toLowerCase() },
        select: { id: true, workspaceId: true, address: true, displayName: true, signature: true },
      }),
      db.mailbox.findFirst({ where: { address: to.toLowerCase() }, select: { id: true, workspaceId: true } }),
    ])
  );
  if (!mailbox) throw new Error(`No connected mailbox ${from}`);
  if (warmup && !seed) throw new Error(`--warmup needs ${to} connected too, so it can be read`);

  const now = new Date();
  const token = randomBytes(16).toString('hex');
  const key = warmup ? `warmup-test:${token}` : `test:${Date.now()}:${from}:${to}`;
  const message = composeTestMessage(mailbox, warmup, signed);
  if (warmup && seed) {
    await db.warmupMessage.create({
      data: {
        workspaceId: mailbox.workspaceId,
        fromMailboxId: mailbox.id,
        seedMailboxId: seed.id,
        token,
        conversationId: newId(),
        turn: 0,
        sentAt: now,
      },
    });
  }
  await app.get(OutboundEmailsService).reserve({
    workspaceId: mailbox.workspaceId,
    mailboxId: mailbox.id,
    key,
    purpose: warmup ? 'warmup' : 'test',
    day: now.toISOString().slice(0, 10),
    email: {
      to,
      ...(mailbox.displayName ? { fromName: mailbox.displayName } : {}),
      ...message,
      ...(warmup ? { headers: { 'X-Ref-Code': token } } : {}),
    },
  });
  await app
    .get<Queue>(getQueueToken(QUEUES.MAILBOX_SEND))
    .add('send', { key, workspaceId: mailbox.workspaceId }, sendJobOptions(key));
  print(`Queued ${key}. An engine with the sender role sends it; SENDING_DISABLED must be false.`);

  if (warmup && seed) {
    const read = { workspaceId: seed.workspaceId, mailboxId: seed.id };
    const options = { ...pollJobOptions(read.mailboxId, now), jobId: `poll-test-${token}`, delay: READ_AFTER_MS };
    await app.get<Queue>(getQueueToken(QUEUES.MAILBOX_POLL)).add('poll', read, options);
    print(`Warm-up email: ${to} is read in about ${READ_AFTER_MS / 1000} seconds, then the seed actions start.`);
  }
} finally {
  await app.close();
}
