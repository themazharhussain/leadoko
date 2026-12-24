import '@leadoko/application-generic/config/load-env';
import 'reflect-metadata';
import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { acrossWorkspaces } from '@leadoko/application-generic/db/tenancy';
import { addSignature, signatureToAdd } from '@leadoko/application-generic/mailboxes/signatures/add-signature';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { QueuesModule } from '@leadoko/application-generic/queues/queues.module';
import { OutboundEmailsService } from '@leadoko/application-generic/sending/outbound-emails.service';
import { sendJobOptions } from '@leadoko/application-generic/sending/send-job';
import { SendingModule } from '@leadoko/application-generic/sending/sending.module';
import { testSendRefusal } from '@leadoko/application-generic/sending/test-send-guard';
import { DB, type Db, type Mailbox } from '@leadoko/dal/db';
import { getQueueToken } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Queue } from 'bullmq';

// Script: sends one ordinary-looking email to one of our own test inboxes. Usage: npm run script -- test-send <from mailbox> <to test inbox>
// Dev only: reserves one email from a connected mailbox to one of our own test inboxes and queues it for the engine's
// sender, so the whole real path runs. With --signed it carries what a campaign email would: the mailbox's full
// signature, with an HTML part.
//   npm run script -- test-send <from> <to> [--signed]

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

// --signed adds the campaign signature. The test messages end with a bare sign-off, so the signature lands where a
// person would put it.
function composeTestMessage(
  mailbox: Pick<Mailbox, 'address' | 'displayName' | 'signature'>,
  withSignature: boolean
): { subject: string; text: string; html?: string } {
  const { subject, text } = pickTestMessage();
  const signature = withSignature ? signatureToAdd(mailbox) : null;
  return signature ? { subject, ...addSignature({ text }, signature) } : { subject, text };
}

@Module({ imports: [ConfigModule, DbModule, QueuesModule, SendingModule] })
class TestSendModule {}

const signed = process.argv.includes('--signed');
const [from, to] = process.argv.slice(2).filter((arg) => !['--', '--signed'].includes(arg));
const print = (line: string) => process.stdout.write(`${line}\n`);
if (!from || !to) {
  print('Usage: npm run script -- test-send <from mailbox address> <to test inbox> [--signed]');
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(TestSendModule, { logger: ['error'] });
try {
  const config = app.get<AppConfig>(APP_CONFIG);
  const refusal = testSendRefusal(config, to);
  if (refusal) throw new Error(`Refused: ${refusal}`);

  const db = app.get<Db>(DB);
  const mailbox = await acrossWorkspaces('dev test send looks up the sending mailbox by address', () =>
    db.mailbox.findFirst({
      where: { address: from.toLowerCase() },
      select: { id: true, workspaceId: true, address: true, displayName: true, signature: true },
    })
  );
  if (!mailbox) throw new Error(`No connected mailbox ${from}`);

  const now = new Date();
  const key = `test:${Date.now()}:${from}:${to}`;
  const message = composeTestMessage(mailbox, signed);
  await app.get(OutboundEmailsService).reserve({
    workspaceId: mailbox.workspaceId,
    mailboxId: mailbox.id,
    key,
    purpose: 'test',
    day: now.toISOString().slice(0, 10),
    email: {
      to,
      ...(mailbox.displayName ? { fromName: mailbox.displayName } : {}),
      ...message,
    },
  });
  await app
    .get<Queue>(getQueueToken(QUEUES.MAILBOX_SEND))
    .add('send', { key, workspaceId: mailbox.workspaceId }, sendJobOptions(key));
  print(`Queued ${key}. An engine with the sender role sends it; SENDING_DISABLED must be false.`);
} finally {
  await app.close();
}
