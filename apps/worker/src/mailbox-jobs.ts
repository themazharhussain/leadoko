import { HealthEvaluatorService } from '@leadoko/application-generic/health/health-evaluator.service';
import { type DomainCheckJob, DomainsService } from '@leadoko/application-generic/mailboxes/domains/domains.service';
import { GrantsService } from '@leadoko/application-generic/mailboxes/grants/grants.service';
import { type ImportJob, ImportsService } from '@leadoko/application-generic/mailboxes/imports/imports.service';
import { LoginChecksService } from '@leadoko/application-generic/mailboxes/login-checks.service';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { EngineWorkers } from './engine-workers.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const NIGHTLY_HEALTH_AT = { pattern: '30 2 * * *', tz: 'UTC' };

/**
 * Background mailbox work: bulk imports, the hourly company-grant check, domain record checks (on connect and
 * daily), the nightly health check and the 6-hourly login check that marks inboxes "reconnect". The scheduler role keeps the schedules; the worker role runs the jobs.
 */
@Injectable()
export class MailboxJobs implements OnApplicationBootstrap {
  constructor(
    private readonly imports: ImportsService,
    private readonly grants: GrantsService,
    private readonly domains: DomainsService,
    private readonly logins: LoginChecksService,
    private readonly healthChecks: HealthEvaluatorService,
    private readonly workers: EngineWorkers,
    @InjectQueue(QUEUES.GRANTS_CHECK) private readonly grantsQueue: Queue,
    @InjectQueue(QUEUES.DOMAIN_CHECK) private readonly domainsQueue: Queue,
    @InjectQueue(QUEUES.LOGINS_CHECK) private readonly loginsQueue: Queue,
    @InjectQueue(QUEUES.HEALTH_NIGHTLY) private readonly healthQueue: Queue
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.workers.has('scheduler')) {
      // One schedule, stored in Valkey and keyed by id, so any number of engines keep exactly one hourly check.
      await this.grantsQueue.upsertJobScheduler('grants-hourly', { every: HOUR_MS }, { name: 'check-all' });
      await this.domainsQueue.upsertJobScheduler('domains-daily', { every: DAY_MS }, { name: 'check-all' });
      await this.loginsQueue.upsertJobScheduler('logins-6-hourly', { every: 6 * HOUR_MS }, { name: 'check-all' });
      // Bounces and domain records go through the health brakes once a night (docs/outreach.md, Health).
      await this.healthQueue.upsertJobScheduler('health-nightly', NIGHTLY_HEALTH_AT, { name: 'check-all' });
    }
    if (!this.workers.has('worker')) return;

    this.workers.start<ImportJob>(QUEUES.MAILBOX_IMPORT, (job) => this.imports.run(job.data));
    this.workers.start(QUEUES.GRANTS_CHECK, () => this.grants.checkAll());
    // One queue, two jobs: the daily sweep ("check-all") and the first check of a newly connected domain.
    this.workers.start<DomainCheckJob>(QUEUES.DOMAIN_CHECK, (job) =>
      job.name === 'check-all' ? this.domains.checkAll() : this.domains.checkOne(job.data)
    );
    this.workers.start(QUEUES.LOGINS_CHECK, () => this.logins.checkAll());
    this.workers.start(QUEUES.HEALTH_NIGHTLY, () => this.healthChecks.evaluateAll());
  }
}
