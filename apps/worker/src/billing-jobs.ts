import { BillingEventsService } from '@leadoko/application-generic/billing/billing-events.service';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { EngineWorkers } from './engine-workers.js';

// Stripe's webhook events, acted on by the worker role (docs/billing.md, Webhooks): one at a time, so two events about
// one subscription never write over each other.
@Injectable()
export class BillingJobs implements OnApplicationBootstrap {
  constructor(
    private readonly events: BillingEventsService,
    private readonly workers: EngineWorkers
  ) {}

  onApplicationBootstrap(): void {
    if (!this.workers.has('worker')) return;
    this.workers.start(QUEUES.BILLING_EVENT, (job) => this.events.handle(job.data));
  }
}
