import { DB, type Db, isUniqueViolation, type Pick } from '@leadoko/dal/db';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { AppError } from '../errors/error-codes.js';
import { type LeadAddJob, leadAddJobOptions } from '../leads/lead-add-job.js';
import { ProviderKeyStore } from '../provider-keys/provider-key-store.js';
import { LeadAiService } from '../providers/ai/lead-ai.service.js';
import type { SearchPlan } from '../providers/ai/lead-prompts.js';
import { HunterClient, type PersonDoc } from '../providers/hunter/hunter.client.js';
import { MillionVerifierClient } from '../providers/millionverifier/millionverifier.client.js';
import type { Verification } from '../providers/shared/person.schema.js';
import { QUEUES } from '../queues/queue-names.js';
import { isWorkspacePaused } from '../workspaces/workspace-pause.js';
import type { BriefDoc } from './brief-views.js';
import { applyRanking, rankPeople, shortlist } from './choose-person.js';
import { DailyNeedService } from './daily-need.service.js';
import { DAILY_SEARCH_CAP, MIN_FIT_SCORE, REVIEW_FIRST_ON } from './limits.js';
import {
  type CandidatePerson,
  type MorningTally,
  type PickDeps,
  runMorningPick,
  type WaitingCompany,
} from './morning-pick.js';

// Every working morning (outreach.md §6): the leads.morning job for one brief and one local day. The run log row is
// the claim (unique on brief + day), so a retry or a second engine never runs a day twice; what it then does is
// the pure loop in morning-pick.ts over the database and the providers.

@Injectable()
export class MorningService {
  private readonly logger = new Logger(MorningService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly hunter: HunterClient,
    private readonly verifier: MillionVerifierClient,
    private readonly ai: LeadAiService,
    private readonly keys: ProviderKeyStore,
    private readonly need: DailyNeedService,
    @InjectQueue(QUEUES.LEADS_ADD) private readonly leadsAdd: Queue
  ) {}

  async run(workspaceId: string, briefId: string, day: string, now = new Date()): Promise<MorningTally | null> {
    const brief = await this.db.brief.findFirst({ where: { id: briefId, workspaceId } });
    if (brief?.status !== 'on') return null;
    // Paused by staff: no paid lookups (Hunter, MillionVerifier) and nothing found while paused.
    if (await isWorkspacePaused(this.db, workspaceId)) return null;
    if (!(await this.claimDay(brief, day))) return null;

    // Finding people needs the workspace's own Hunter and MillionVerifier keys: without them the day ends here, with
    // the reason on the run log, and no paid call is attempted.
    if (!(await this.hasFindingKeys(workspaceId))) return this.stopForKeys(brief, day, now);

    const need = await this.need.readySlots(workspaceId, brief.campaignId, now);
    const searchesToday = await this.searchesToday(workspaceId, day);
    await this.db.brief.updateMany({
      where: { id: briefId, workspaceId },
      data: { dailyNeed: need, lastRunDay: day, lastRunAt: now },
    });

    const tally = await runMorningPick(this.deps(brief, day, now), {
      allowRisky: brief.allowRisky,
      need,
      maxSearches: Math.max(0, DAILY_SEARCH_CAP - searchesToday),
    });
    const stopped = need === 0 ? 'no_ready_inboxes' : tally.stoppedBecause;
    if (tally.stoppedBecause === 'provider_down' || tally.stoppedBecause?.startsWith('checker_')) {
      this.logger.error({ briefId, stopped: tally.stoppedBecause }, 'Morning pick stopped by a provider');
    }
    // This morning's claim is the only writer of its row, so the skipped counts are written whole.
    await this.db.runLog.updateMany({
      where: { briefId, workspaceId, day },
      data: {
        needed: need,
        taken: tally.taken,
        creditsUsed: tally.creditsUsed,
        checks: tally.checks,
        skipped: tally.skipped,
        stoppedBecause: stopped,
        finishedAt: new Date(),
      },
    });
    return tally;
  }

  /** The morning's pieces over the database and providers; each one small, so the loop stays readable. */
  private deps(brief: BriefDoc, day: string, now: Date): PickDeps {
    const { workspaceId, id: briefId } = brief;
    const who = { workspaceId, briefId };
    return {
      nextCompany: async () => {
        const entry = await this.db.waitlistEntry.findFirst({
          where: { workspaceId, briefId, status: 'waiting', score: { gte: MIN_FIT_SCORE } },
          orderBy: [{ score: 'desc' }, { id: 'asc' }],
        });
        return entry ? { id: entry.id, domain: entry.domain, score: entry.score } : null;
      },
      peopleFor: (company) =>
        this.peopleFor(brief, company).catch((error: unknown) => this.providerFailed(brief, error)),
      verify: (person) => this.verifier.verify(person.email, who, now),
      alreadyTaken: (person) => this.alreadyTaken(workspaceId, person),
      takeLead: (company, person, verification) => this.takeLead(brief, company, person, verification, day, now),
      skipCompany: async (company, reason) => {
        await this.db.waitlistEntry.updateMany({
          where: { id: company.id, workspaceId },
          data: { status: 'skipped', skipReason: reason, takenAt: now },
        });
      },
    };
  }

  // outreach.md §9: the code ranks, the AI breaks ties among the shortlist, by index.
  private async peopleFor(brief: BriefDoc, company: WaitingCompany): Promise<CandidatePerson[]> {
    const who = { workspaceId: brief.workspaceId, briefId: brief.id };
    const found = await this.hunter.findPeople(company.domain, who);
    const plan = brief.plan as SearchPlan;
    const checked = await this.checksFor(
      brief.workspaceId,
      found.people.map((person) => person.email)
    );
    const facts = found.people.map((person) => ({ ...person, verification: checked.get(person.email) }));
    const ranked = rankPeople(facts, plan.targetRoles);
    const listed = shortlist(ranked, plan.targetRoles);
    const candidates = listed.map((person, index) => ({
      index,
      ...(person.title ? { title: person.title } : {}),
      ...(person.department ? { department: person.department } : {}),
      ...(person.seniority ? { seniority: person.seniority } : {}),
    }));
    const order = await this.ai.rankPeople(plan.summary, plan.targetRoles, candidates, who);
    return applyRanking(ranked, listed, order).map((person) => ({ id: person.id, email: person.email }));
  }

  // outreach.md §10: Hunter down or out of credits stops new finding; the loop gives the search back and stops.
  private providerFailed(brief: BriefDoc, error: unknown): never {
    const code = error instanceof AppError ? error.code : 'UNEXPECTED';
    const reason = error instanceof Error ? error.message.slice(0, 200) : 'unknown';
    this.logger.error({ briefId: brief.id, code, reason }, 'Could not find people for a company');
    throw error;
  }

  private async alreadyTaken(workspaceId: string, person: CandidatePerson): Promise<boolean> {
    const lock = await this.db.contactLock.findUnique({ where: { email: person.email }, select: { until: true } });
    if (lock && lock.until > new Date()) return true;
    const pick = await this.db.pick.findFirst({ where: { workspaceId, personId: person.id }, select: { id: true } });
    if (pick) return true;
    const lead = await this.db.lead.findFirst({ where: { workspaceId, email: person.email }, select: { id: true } });
    return lead !== null;
  }

  // Stores the pick and, in automatic mode, hands it to the campaign straight away (review mode waits for the tick).
  private async takeLead(
    brief: BriefDoc,
    company: WaitingCompany,
    person: CandidatePerson,
    verification: Verification,
    day: string,
    now: Date
  ) {
    const { workspaceId, id: briefId } = brief;
    const who = { workspaceId, briefId };
    const entry = await this.db.waitlistEntry.findFirst({ where: { id: company.id, workspaceId } });
    const facts = await this.db.person.findUnique({ where: { id: person.id } });
    if (!entry || !facts) throw new AppError('INTERNAL', undefined, 'pick lost its waiting list entry or person');
    const lines = await this.ai.openingLines(
      brief.text,
      {
        ...(facts.firstName ? { firstName: facts.firstName } : {}),
        ...(facts.title ? { title: facts.title } : {}),
        ...(entry.name ? { companyName: entry.name } : {}),
        companyDomain: entry.domain,
        reason: entry.reason,
      },
      who
    );
    // An existing brief may still say review; while review-first is off it is handed over like every other.
    const waitsForTick = REVIEW_FIRST_ON && brief.mode === 'review';
    const pick = await this.db.pick.create({
      data: {
        workspaceId,
        briefId,
        campaignId: brief.campaignId,
        companyId: entry.companyId,
        personId: facts.id,
        email: facts.email,
        ...names(facts),
        ...(entry.name ? { companyName: entry.name } : {}),
        companyDomain: entry.domain,
        verification,
        openingLines: lines ?? [],
        score: entry.score,
        reason: entry.reason,
        status: waitsForTick ? 'review' : 'queued',
        day,
        ...(waitsForTick ? {} : { queuedAt: now }),
      },
    });
    await this.db.waitlistEntry.updateMany({
      where: { id: entry.id, workspaceId },
      data: { status: 'taken', takenAt: now },
    });
    if (!waitsForTick) await this.handOver(pick);
  }

  /** Queues the leads.add job for one pick. The job id is per campaign and address, so queueing twice adds nothing. */
  async handOver(pick: Pick): Promise<void> {
    if (pick.verification !== 'valid' && pick.verification !== 'risky') return;
    const job: LeadAddJob = {
      workspaceId: pick.workspaceId,
      campaignId: pick.campaignId,
      briefId: pick.briefId,
      email: pick.email,
      ...(pick.firstName ? { firstName: pick.firstName } : {}),
      ...(pick.lastName ? { lastName: pick.lastName } : {}),
      ...(pick.title ? { title: pick.title } : {}),
      ...(pick.companyName ? { companyName: pick.companyName } : {}),
      companyDomain: pick.companyDomain,
      verification: pick.verification,
      ...(pick.openingLines.length ? { openingLines: pick.openingLines.join('\n') } : {}),
      ...(pick.introVariant !== null ? { introVariant: String(pick.introVariant) } : {}),
      source: 'finder',
    };
    await this.leadsAdd.add('add', job, leadAddJobOptions(job));
  }

  private async claimDay(brief: BriefDoc, day: string): Promise<boolean> {
    try {
      await this.db.runLog.create({ data: { workspaceId: brief.workspaceId, briefId: brief.id, day } });
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  private async hasFindingKeys(workspaceId: string): Promise<boolean> {
    const [hunter, verifier] = await Promise.all([
      this.keys.has(workspaceId, 'hunter'),
      this.keys.has(workspaceId, 'millionverifier'),
    ]);
    return hunter && verifier;
  }

  private async stopForKeys(brief: BriefDoc, day: string, now: Date): Promise<null> {
    this.logger.warn(
      { workspaceId: brief.workspaceId, briefId: brief.id },
      'Morning pick stopped: provider key missing'
    );
    await this.db.runLog.updateMany({
      where: { briefId: brief.id, workspaceId: brief.workspaceId, day },
      data: { stoppedBecause: 'keys_missing', finishedAt: now },
    });
    return null;
  }

  // Company searches the workspace's other briefs already made today, against the daily search cap.
  private async searchesToday(workspaceId: string, day: string): Promise<number> {
    const done = await this.db.runLog.aggregate({ where: { workspaceId, day }, _sum: { creditsUsed: true } });
    return done._sum.creditsUsed ?? 0;
  }

  // The workspace's own earlier answers from its MillionVerifier key, so ranking prefers addresses already known valid.
  private async checksFor(workspaceId: string, emails: string[]): Promise<Map<string, Verification>> {
    const rows = await this.db.emailCheck.findMany({ where: { workspaceId, email: { in: emails } } });
    return new Map(rows.map((row) => [row.email, row.result as Verification]));
  }
}

function names(person: PersonDoc): { firstName?: string; lastName?: string; title?: string } {
  return {
    ...(person.firstName ? { firstName: person.firstName } : {}),
    ...(person.lastName ? { lastName: person.lastName } : {}),
    ...(person.title ? { title: person.title } : {}),
  };
}
