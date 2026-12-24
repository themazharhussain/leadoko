import { SystemEmailSender } from '@leadoko/application-generic/notify/system-email-sender';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { EngineWorkers } from './engine-workers.js';

// Our own queued emails (alerts, the weekly report), sent by the worker role with retries; each key at most once.
const SEND_AT_ONCE = 3;

@Injectable()
export class EmailJobs implements OnApplicationBootstrap {
  constructor(
    private readonly sender: SystemEmailSender,
    private readonly workers: EngineWorkers
  ) {}

  onApplicationBootstrap(): void {
    if (!this.workers.has('worker')) return;
    this.workers.start(QUEUES.SYSTEM_EMAIL, (job) => this.sender.send(job.data), SEND_AT_ONCE);
  }
}
