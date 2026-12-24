import { createHash } from 'node:crypto';
import { DB, type Db, jsonText, mergeJson, Prisma } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { acrossWorkspaces } from '../../db/tenancy.js';
import { HealthStateService } from '../../health/health-state.service.js';
import { MailboxNewsService } from '../../health/mailbox-news.service.js';
import type { MailboxStatus } from '../../mailboxes/mailbox.schema.js';
import { pausedWorkspaceIds } from '../../workspaces/workspace-pause.js';
import { atLocal, localDay } from '../shared/local-time.js';
import { ownStartsFor } from './caps.js';
import { type DayPlan, planDay } from './day-plan.js';
import { IncomingPlannerService } from './incoming-planner.service.js';
import { placementTestComplete, placementVerdict } from './placement-test.js';
import { nextStatus } from './readiness.js';
import { type ClientInbox, type SeedInbox, WarmupFactsService } from './warmup-facts.service.js';
import { WarmupQueueService } from './warmup-queue.service.js';
import { WarmupStartService } from './warmup-start.service.js';

// The daily warm-up planner (docs/warmup-patterns.md): once a local day per warming client inbox, decides today's
// warm-up emails (day-plan.ts), stores each, reserves it through the normal sending path and queues it for its time.
// Every email's token comes from the inbox, the day and the seed, so planning twice can never send twice. An inbox on
// its placement test (placement-test.ts) is planned the same way, judged once its days are sent, and then warms; a
// warming inbox that earns it becomes ready (readiness.ts).

// Plans are made from this local time on, before anyone's working day starts.
const PLAN_FROM_MINUTE = 5 * 60;

export type PlanOutcome = {
  mailboxId: string;
  dayKey: string;
  result: DayPlan['status'];
  reason?: string;
  sends: number;
};

@Injectable()
export class WarmupPlannerService {
  private readonly logger = new Logger(WarmupPlannerService.name);

  constructor(
    private readonly facts: WarmupFactsService,
    private readonly queue: WarmupQueueService,
    private readonly incoming: IncomingPlannerService,
    private readonly health: HealthStateService,
    private readonly news: MailboxNewsService,
    private readonly starter: WarmupStartService,
    @Inject(DB) private readonly db: Db
  ) {}

  /**
   * Starts warm-up on newly connected inboxes, then plans every testing, warming or ready client inbox whose local
   * day has started and is not planned yet.
   */
  async planDue(now = new Date()): Promise<PlanOutcome[]> {
    await this.starter.startConnected(now);
    const inboxes = await acrossWorkspaces('the daily warm-up plan covers every client inbox', () =>
      this.db.mailbox.findMany({
        where: { kind: 'client', status: { in: ['testing', 'warming', 'ready'] } },
        select: {
          id: true,
          workspaceId: true,
          address: true,
          displayName: true,
          domainId: true,
          status: true,
          warmup: true,
          health: true,
        },
      })
    );
    // A paused workspace's inboxes plan no warm-up day; they pick up again once staff start it.
    const paused = await pausedWorkspaceIds(this.db);
    const outcomes: PlanOutcome[] = [];
    for (const inbox of inboxes) {
      if (paused.has(inbox.workspaceId)) continue;
      const outcome = await this.planInbox(inbox, now).catch((error: unknown) => {
        this.logger.error({ err: error, mailboxId: inbox.id }, 'Warm-up day could not be planned');
        return null;
      });
      if (outcome) outcomes.push(outcome);
    }
    return outcomes;
  }

  async planInbox(claimedInbox: ClientInbox, now: Date): Promise<PlanOutcome | null> {
    const timeZone = await this.facts.timeZoneOf(claimedInbox.workspaceId);
    const day = localDay(now, timeZone);
    if (claimedInbox.warmup?.plannedDay === day.key || now < atLocal(day.key, PLAN_FROM_MINUTE, timeZone)) return null;
    // One engine claims the day; another planning at the same moment finds it taken and does nothing.
    const claimed = await mergeJson(this.db, {
      table: 'mailboxes',
      column: 'warmup',
      set: { plannedDay: day.key },
      where: Prisma.sql`"id" = ${claimedInbox.id}::uuid AND "workspaceId" = ${claimedInbox.workspaceId}::uuid
        AND ${jsonText('warmup', 'plannedDay')} IS DISTINCT FROM ${day.key}`,
    });
    if (!claimed) return null;
    // A finished placement test is judged first; the inbox then plans its first warm-up day straight away.
    const inbox =
      claimedInbox.status === 'testing' && placementTestComplete(claimedInbox.warmup?.test?.daysPlanned ?? 0)
        ? await this.finishPlacementTest(claimedInbox, now)
        : claimedInbox;
    const testing = inbox.status === 'testing';
    // A day that already has first emails is never planned again: a second plan would pick other seeds and double it.
    // Replies booked for the day do not count here; they take their share of the target below.
    const today = { workspaceId: inbox.workspaceId, fromMailboxId: inbox.id, dayKey: day.key };
    if (await this.db.warmupMessage.findFirst({ where: { ...today, turn: 1 }, select: { id: true } })) return null;
    const repliesToday = await this.db.warmupMessage.count({ where: { ...today, turn: { gt: 1 } } });

    const facts = await this.facts.factsFor(inbox, now);
    // Two passes: the seeds do not depend on the threads, so the first finds the day's seeds and the second picks
    // threads none of them saw in the repeat window (docs/warmup-patterns.md, Conversation library).
    const draft = planDay({ ...facts, now });
    const seedIds = draft.status === 'planned' ? draft.sends.map((send) => send.seedId) : [];
    const seenBySeed = seedIds.length ? await this.facts.seenBy(seedIds, now) : new Map();
    const plan = seedIds.length ? planDay({ ...facts, seenBySeed, now }) : draft;
    // What the customer sees, what the next evaluation starts from, and an alert on any change. A placement test
    // is judged at its end, not braked day by day.
    if (plan.brakes && !testing) await this.health.apply(inbox, plan.brakes, now);
    if (plan.status === 'skipped') {
      if (!testing) await this.settleReadiness(inbox, plan, now);
      this.logger.log({ mailboxId: inbox.id, dayKey: plan.dayKey, reason: plan.reason }, 'Warm-up day skipped');
      return { mailboxId: inbox.id, dayKey: plan.dayKey, result: 'skipped', reason: plan.reason, sends: 0 };
    }
    // Answers count towards the day's warm-up (docs/warmup-patterns.md): part of the target is kept for them. A
    // placement test sends its whole burst: the verdict needs every one of them.
    const sends = testing ? plan.sends : plan.sends.slice(0, ownStartsFor(inbox.id, plan.target, repliesToday));
    for (const send of sends) {
      const seed = facts.seedInboxes.get(send.seedId);
      if (seed) await this.queueOne(inbox, seed, send, plan.dayKey, now);
    }
    // Two-way: seeds also start some of today's conversations with this inbox (docs/warmup-patterns.md).
    if (!testing) {
      await this.incoming.planIncoming({
        inbox,
        dayKey: plan.dayKey,
        target: plan.target,
        seeds: facts.seeds,
        seedInboxes: facts.seedInboxes,
        conversations: facts.conversations,
        providerMix: facts.providerMix,
        seenByInbox: facts.seenBySender,
        usedToday: new Set(sends.map((send) => send.conversationId)),
        outgoingSeedIds: new Set(sends.map((send) => send.seedId)),
        now,
      });
    }
    // A test day counts towards the test; a warm-up day counts towards the ramp unless the brakes froze it.
    // One statement: the target and the day counter change together, and the counter is incremented in place.
    const target = JSON.stringify({ target: plan.target });
    const counted = testing
      ? Prisma.sql`jsonb_set(("warmup" || ${target}::jsonb), '{test,daysPlanned}', to_jsonb(COALESCE(("warmup"#>>'{test,daysPlanned}')::int, 0) + 1))`
      : plan.rampGrows
        ? Prisma.sql`("warmup" || ${target}::jsonb) || jsonb_build_object('day', COALESCE(("warmup"->>'day')::int, 0) + 1)`
        : Prisma.sql`("warmup" || ${target}::jsonb)`;
    await this.db.$executeRaw`UPDATE "mailboxes" SET "warmup" = ${counted}, "updatedAt" = now()
      WHERE "id" = ${inbox.id}::uuid AND "workspaceId" = ${inbox.workspaceId}::uuid`;
    if (!testing) await this.settleReadiness(inbox, plan, now);
    this.logger.log(
      { mailboxId: inbox.id, dayKey: plan.dayKey, target: plan.target, sends: sends.length, repliesToday },
      'Warm-up day planned'
    );
    return { mailboxId: inbox.id, dayKey: plan.dayKey, result: 'planned', sends: sends.length };
  }

  /**
   * Ready once its domain's records pass, its inbox rate is fine and its band is in good standing; back to warming when that no longer holds
   * (readiness.ts). The day just planned counts, so the rate and the band are the ones the customer sees today.
   */
  private async settleReadiness(inbox: ClientInbox, plan: DayPlan, now: Date): Promise<void> {
    if (!plan.brakes) return;
    const status = nextStatus({
      status: inbox.status as MailboxStatus,
      inboxRate7d: plan.brakes.inboxRate,
      band: plan.brakes.band,
      dnsPassing: await this.facts.dnsPassing(inbox),
      warmupDay: inbox.warmup?.day ?? 0,
    });
    if (!status) return;
    // Only the status the decision was made from moves, so two planners cannot bounce an inbox back and forth.
    const readyAt = status === 'ready' ? JSON.stringify({ readyAt: now }) : '{}';
    const moved = await this.db.$executeRaw`UPDATE "mailboxes"
      SET "status" = ${status}, "warmup" = COALESCE("warmup", '{}'::jsonb) || ${readyAt}::jsonb, "updatedAt" = now()
      WHERE "id" = ${inbox.id}::uuid AND "workspaceId" = ${inbox.workspaceId}::uuid AND "status" = ${inbox.status}`;
    if (!moved) return;
    this.logger.log(
      { mailboxId: inbox.id, status, inboxRate: plan.brakes.inboxRate, band: plan.brakes.band },
      status === 'ready' ? 'Mailbox ready for cold email' : 'Mailbox back to warming'
    );
    // Told once, the first time: an inbox that dips back to warming and recovers does not get "ready" again.
    // Only when there is a measured inbox rate to show: a null rate (too little mail to judge yet) would render as
    // 0/0 and read as a contradiction ("ready" next to Health 0/100, Inbox rate 0%).
    if (status === 'ready' && !inbox.warmup?.readyAt && plan.brakes.inboxRate !== null)
      await this.news.ready(inbox, plan.brakes.inboxRate);
  }

  /** Judges a finished placement test and starts warm-up from its result; returns the inbox as it now is. */
  private async finishPlacementTest(inbox: ClientInbox, now: Date): Promise<ClientInbox> {
    const startedAt = inbox.warmup?.test?.startedAt ?? now;
    const result = placementVerdict(await this.facts.landingsSince(inbox, startedAt), now);
    const warmup = {
      ...inbox.warmup,
      startedAt: now,
      day: result.startDay,
      mode: result.recoveryUntil ? ('recovery' as const) : ('normal' as const),
      recoveryUntil: result.recoveryUntil,
      test: {
        startedAt,
        daysPlanned: inbox.warmup?.test?.daysPlanned ?? 0,
        finishedAt: now,
        verdict: result.verdict,
        ...(result.inboxRate === null ? {} : { inboxRate: result.inboxRate }),
      },
    };
    const set = JSON.stringify({
      startedAt: warmup.startedAt,
      day: warmup.day,
      mode: warmup.mode,
      test: warmup.test,
      ...(result.recoveryUntil ? { recoveryUntil: result.recoveryUntil } : {}),
    });
    const unset = result.recoveryUntil ? Prisma.empty : Prisma.sql` - 'recoveryUntil'`;
    await this.db.$executeRaw`UPDATE "mailboxes"
      SET "status" = 'warming', "warmup" = (COALESCE("warmup", '{}'::jsonb) || ${set}::jsonb)${unset}, "updatedAt" = now()
      WHERE "id" = ${inbox.id}::uuid AND "workspaceId" = ${inbox.workspaceId}::uuid AND "status" = 'testing'`;
    this.logger.log(
      { mailboxId: inbox.id, verdict: result.verdict, inboxRate: result.inboxRate, startDay: result.startDay },
      'Placement test finished'
    );
    return { ...inbox, status: 'warming', warmup: warmup as ClientInbox['warmup'] };
  }

  private async queueOne(
    inbox: ClientInbox,
    seed: SeedInbox,
    send: { seedId: string; conversationId: string; at: Date },
    dayKey: string,
    now: Date
  ): Promise<void> {
    const token = createHash('sha256').update(`${inbox.id}:${dayKey}:${seed.id}`).digest('hex').slice(0, 32);
    await this.queue.queueFirstEmail({
      from: inbox,
      to: seed,
      conversationId: send.conversationId,
      at: send.at,
      dayKey,
      token,
      now,
    });
  }
}
