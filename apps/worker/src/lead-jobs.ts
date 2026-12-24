import {
  fillJobOptions,
  morningJobOptions,
  parseFillJob,
  parseMorningJob,
} from '@leadoko/application-generic/briefs/brief-jobs';
import { LEAD_SCHEDULE_EVERY_MS, MORNING_HOUR } from '@leadoko/application-generic/briefs/limits';
import { MorningService } from '@leadoko/application-generic/briefs/morning.service';
import { WaitlistService } from '@leadoko/application-generic/briefs/waitlist.service';
import { needsFilling } from '@leadoko/application-generic/briefs/waitlist-rules';
import { acrossWorkspaces } from '@leadoko/application-generic/db/tenancy';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { isBankHoliday } from '@leadoko/application-generic/warmup/shared/bank-holidays';
import { localDay } from '@leadoko/application-generic/warmup/shared/local-time';
import { DB, type Db } from '@leadoko/dal/db';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { EngineWorkers } from './engine-workers.js';

// Lead finding (outreach.md §5, §6): the scheduler looks every 15 minutes for briefs whose waiting list is short
// (leads.fill) and briefs whose working morning has started in their workspace's timezone (leads.morning). Job ids
// make each decision once per slot or per day, so many engines queue each job once; the worker runs them.

const SATURDAY = 6;
const SUNDAY = 0;

@Injectable()
export class LeadJobs implements OnApplicationBootstrap {
  private readonly logger = new Logger(LeadJobs.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly waitlistService: WaitlistService,
    private readonly morning: MorningService,
    private readonly workers: EngineWorkers,
    @InjectQueue(QUEUES.LEADS_FILL) private readonly fillQueue: Queue,
    @InjectQueue(QUEUES.LEADS_MORNING) private readonly morningQueue: Queue,
    @InjectQueue(QUEUES.LEADS_PLAN) private readonly planQueue: Queue
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.workers.has('scheduler')) {
      await this.planQueue.upsertJobScheduler('leads-plan', { every: LEAD_SCHEDULE_EVERY_MS }, { name: 'plan' });
      this.workers.start(QUEUES.LEADS_PLAN, () => this.plan());
    }
    if (!this.workers.has('worker')) return;
    this.workers.start(QUEUES.LEADS_FILL, async (job) => {
      const fill = parseFillJob(job.data);
      if (!fill) return;
      const outcome = await this.waitlistService.fill(fill.workspaceId, fill.briefId);
      this.logger.log({ jobId: job.id, briefId: fill.briefId, ...outcome }, 'Waiting list filled');
    });
    this.workers.start(QUEUES.LEADS_MORNING, async (job) => {
      const morning = parseMorningJob(job.data);
      if (!morning) return;
      const tally = await this.morning.run(morning.workspaceId, morning.briefId, morning.day);
      if (tally)
        this.logger.log({ jobId: job.id, briefId: morning.briefId, day: morning.day, ...tally }, 'Morning pick ran');
    });
  }

  // Every 15 minutes: which briefs need filling, and whose morning has come.
  private async plan(now = new Date()): Promise<void> {
    const briefs = await acrossWorkspaces("the scheduler plans every workspace's lead finding", () =>
      this.db.brief.findMany({
        where: { status: 'on' },
        select: { id: true, workspaceId: true, campaignId: true, dailyNeed: true, lastRunDay: true },
      })
    );
    if (briefs.length === 0) return;
    const timezones = await this.timezonesFor(briefs.map((brief) => brief.workspaceId));
    const waiting = await this.waitingCounts(briefs.map((brief) => brief.id));
    const slot = Math.floor(now.getTime() / LEAD_SCHEDULE_EVERY_MS);
    for (const brief of briefs) {
      const briefId = brief.id;
      const payload = { workspaceId: brief.workspaceId, briefId };
      if (needsFilling(waiting.get(briefId) ?? 0, brief.dailyNeed)) {
        await this.fillQueue.add('fill', payload, fillJobOptions(briefId, slot));
      }
      const timezone = timezones.get(brief.workspaceId) ?? 'Europe/London';
      const day = localDay(now, timezone);
      if (morningDue(day, now, brief.lastRunDay ?? undefined, timezone)) {
        await this.morningQueue.add('morning', { ...payload, day: day.key }, morningJobOptions(briefId, day.key));
      }
    }
  }

  private async timezonesFor(workspaceIds: string[]): Promise<Map<string, string>> {
    const rows = await this.db.workspace.findMany({
      where: { id: { in: workspaceIds } },
      select: { id: true, timezone: true },
    });
    return new Map(rows.map((row) => [row.id, row.timezone]));
  }

  private async waitingCounts(briefIds: string[]): Promise<Map<string, number>> {
    const rows = await acrossWorkspaces("the scheduler counts every brief's waiting list", () =>
      this.db.waitlistEntry.groupBy({
        by: ['briefId'],
        where: { briefId: { in: briefIds }, status: 'waiting' },
        _count: { _all: true },
      })
    );
    return new Map(rows.map((row) => [row.briefId, row._count._all]));
  }
}

/** outreach.md §6: 08:00 on a working day in the workspace's timezone, once per day. */
export function morningDue(
  day: { key: string; weekday: number },
  now: Date,
  lastRunDay: string | undefined,
  timeZone: string
): boolean {
  if (lastRunDay === day.key) return false;
  if (day.weekday === SATURDAY || day.weekday === SUNDAY || isBankHoliday(day.key, timeZone)) return false;
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(now));
  return hour >= MORNING_HOUR;
}
