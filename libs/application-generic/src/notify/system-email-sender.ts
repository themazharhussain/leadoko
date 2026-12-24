import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { QUEUE_PREFIX } from '../queues/queue-names.js';
import { VALKEY } from '../queues/valkey.module.js';
import { emailContextFrom } from './email-links.js';
import type { EmailName, EmailValues } from './email-subjects.js';
import { SYSTEM_MAILER } from './notify.module.js';
import { renderEmail } from './render-email.js';
import { parseSystemEmailJob, systemEmailId } from './system-email-job.js';
import type { SystemMailer } from './system-mailer.js';

// Sends one queued email (system.email), at most once per key. The key is claimed in Valkey before sending, so a
// retried job or a second engine finds it taken and sends nothing. A send that fails is unclaimed and retried; an
// engine that dies mid-send leaves it claimed, because a repeated email costs more than a missed one.

const DAY_SECONDS = 86_400;
// How long a sent key is remembered; far longer than any retry, so a late duplicate job finds it.
const SENT_MARKER_SECONDS = 90 * DAY_SECONDS;

export type SystemEmailOutcome = 'sent' | 'already_sent' | 'dropped';

@Injectable()
export class SystemEmailSender {
  private readonly logger = new Logger(SystemEmailSender.name);

  constructor(
    @Inject(VALKEY) private readonly valkey: Redis,
    @Inject(SYSTEM_MAILER) private readonly mailer: SystemMailer,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  async send(payload: unknown): Promise<SystemEmailOutcome> {
    const job = parseSystemEmailJob(payload);
    if (!job) {
      this.logger.warn('A system.email job with an unreadable payload was dropped');
      return 'dropped';
    }
    const marker = `${QUEUE_PREFIX}:system-email:sent:${systemEmailId(job.key)}`;
    const claimed = await this.valkey.set(marker, new Date().toISOString(), 'EX', SENT_MARKER_SECONDS, 'NX');
    if (!claimed) {
      this.logger.log({ email: job.name }, 'Email already sent for this key; not sent again');
      return 'already_sent';
    }
    try {
      const values = job.values as EmailValues[EmailName];
      await this.mailer.send(renderEmail(job.name, job.to, values, emailContextFrom(this.config)));
    } catch (error) {
      // Nothing went out, so the key is free again and the job's retry may send it.
      await this.valkey.del(marker);
      throw error;
    }
    this.logger.log({ email: job.name }, 'Email sent');
    return 'sent';
  }
}
