import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG } from '@leadoko/application-generic/config/config.module';
import { SystemEmailSender } from '@leadoko/application-generic/notify/system-email-sender';
import type { SystemMailer } from '@leadoko/application-generic/notify/system-mailer';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { VALKEY } from '@leadoko/application-generic/queues/valkey.module';
import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplicationContext } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';

/**
 * Does what the engine's email worker does for the queued system emails (libs/application-generic/src/notify/email-outbox.ts): each waiting
 * job goes through the real once-only sender into the test mailer. Returns how many were sent.
 */
export async function deliverQueuedEmails(app: INestApplicationContext, mailer: SystemMailer): Promise<number> {
  const queue = app.get<Queue>(getQueueToken(QUEUES.SYSTEM_EMAIL));
  const sender = new SystemEmailSender(app.get<Redis>(VALKEY), mailer, app.get<AppConfig>(APP_CONFIG));
  let sent = 0;
  for (const job of await queue.getJobs(['waiting', 'delayed', 'prioritized'])) {
    if ((await sender.send(job.data)) === 'sent') sent += 1;
    await job.remove();
  }
  return sent;
}
