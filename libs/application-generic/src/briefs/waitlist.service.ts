import { DB, type Db, isUniqueViolation, jsonMerged, Prisma, type Slice } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AppError } from '../errors/error-codes.js';
import { appLink, emailContextFrom } from '../notify/email-links.js';
import { EmailOutbox } from '../notify/email-outbox.js';
import { ProviderKeyStore } from '../provider-keys/provider-key-store.js';
import { LeadAiService } from '../providers/ai/lead-ai.service.js';
import type { SearchPlan } from '../providers/ai/lead-prompts.js';
import { HunterClient } from '../providers/hunter/hunter.client.js';
import type { DiscoveredCompany, DiscoverFilters } from '../providers/hunter/hunter-api.js';
import { websiteUsable } from '../providers/website/website-check.js';
import { WebsiteCheckService } from '../providers/website/website-check.service.js';
import { isWorkspacePaused } from '../workspaces/workspace-pause.js';
import { newSliceDrafts } from './brief-plan.js';
import type { BriefDoc } from './brief-views.js';
import { FILL_PAGES_PER_RUN, MIN_FIT_SCORE, UNSCORED_REASON, UNSCORED_SCORE } from './limits.js';
import { needsFilling, nextOffset, type SkipContext, shouldSendWidenNotice, skipReason } from './waitlist-rules.js';

// Filling the waiting list (outreach.md §5): free Discover pages, one slice at a time from its bookmark, each company
// scored once by the AI. Runs as the leads.fill job; a retry starts where the bookmark says, never from page 1.

type SliceDoc = Slice;
const WIDEN_NOTE = 'Every search is used up. Add nearby regions, related industries and wider size bands.';

export type FillOutcome = { added: number; pagesRead: number; stopped?: string };

// The start of the brief quoted in the "widen your brief?" email.
const BRIEF_SHOWN_IN_EMAIL = 160;

@Injectable()
export class WaitlistService {
  private readonly logger = new Logger(WaitlistService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly hunter: HunterClient,
    private readonly keys: ProviderKeyStore,
    private readonly ai: LeadAiService,
    private readonly websites: WebsiteCheckService,
    private readonly lookups: AdminLookups,
    private readonly outbox: EmailOutbox,
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'WEB_URL' | 'CUSTOMER_URL'>
  ) {}

  /** Tops up one brief's waiting list, a few pages at a time. Safe to run again: the slice bookmark moves first. */
  async fill(workspaceId: string, briefId: string, now = new Date()): Promise<FillOutcome> {
    const brief = await this.db.brief.findFirst({ where: { id: briefId, workspaceId } });
    if (brief?.status !== 'on') return { added: 0, pagesRead: 0, stopped: 'brief_off' };
    // Paused by staff: no paid lookups (Hunter, MillionVerifier) and nothing found while paused.
    if (await isWorkspacePaused(this.db, workspaceId)) return { added: 0, pagesRead: 0, stopped: 'workspace_paused' };
    // Without the workspace's own Hunter key there is nothing to read: the job ends now, and the next slot looks again.
    if (!(await this.keys.has(workspaceId, 'hunter'))) return { added: 0, pagesRead: 0, stopped: 'keys_missing' };
    // Only good fits count: a list full of low scores is never emailed, so it is not full.
    const waiting = await this.db.waitlistEntry.count({
      where: { workspaceId, briefId, status: 'waiting', score: { gte: MIN_FIT_SCORE } },
    });
    if (!needsFilling(waiting, brief.dailyNeed)) return { added: 0, pagesRead: 0, stopped: 'full_enough' };

    let added = 0;
    let pagesRead = 0;
    while (pagesRead < FILL_PAGES_PER_RUN && needsFilling(waiting + added, brief.dailyNeed)) {
      const slice = await this.nextOpenSlice(brief, now);
      if (!slice) break;
      added += await this.readPage(brief, slice, now);
      pagesRead += 1;
    }
    await this.db.brief.updateMany({ where: { id: briefId, workspaceId }, data: { lastFillAt: now } });
    if (added === 0) await this.noticeIfRunningDry(brief, now);
    return { added, pagesRead };
  }

  // The next slice with pages left; when all are done, the AI adds a round of new ones (outreach.md §5).
  private async nextOpenSlice(brief: BriefDoc, now: Date): Promise<SliceDoc | null> {
    const open = await this.db.slice.findFirst({
      where: { workspaceId: brief.workspaceId, briefId: brief.id, status: 'open' },
      orderBy: [{ round: 'asc' }, { id: 'asc' }],
    });
    if (open) return open;
    const widened = await this.widenedPlan(brief);
    if (!widened) return null;
    const labels = await this.db.slice.findMany({
      where: { workspaceId: brief.workspaceId, briefId: brief.id },
      select: { label: true },
    });
    const existing = new Set(labels.map((slice) => slice.label));
    const drafts = newSliceDrafts(widened, existing);
    if (drafts.length === 0) return null;
    const round = brief.sliceRounds + 1;
    await this.db.slice.createMany({
      data: drafts.map((draft) => ({
        ...draft,
        filters: draft.filters as Prisma.InputJsonValue,
        workspaceId: brief.workspaceId,
        briefId: brief.id,
        round,
      })),
    });
    // Only the three slice axes change, so a plan the customer edits meanwhile keeps its other keys.
    const axes = {
      sliceIndustries: widened.sliceIndustries,
      sliceRegions: widened.sliceRegions,
      sliceHeadcounts: widened.sliceHeadcounts,
    };
    await this.db.$executeRaw`UPDATE "briefs"
      SET ${jsonMerged('plan', axes)}, "sliceRounds" = ${round}, "updatedAt" = now()
      WHERE "id" = ${brief.id}::uuid AND "workspaceId" = ${brief.workspaceId}::uuid`;
    this.logger.log({ briefId: brief.id, round, slices: drafts.length }, 'Brief widened with new slices');
    brief.sliceRounds = round;
    return this.nextOpenSlice(brief, now);
  }

  // Planning needs the workspace's own Anthropic key; without a working one the list is simply not widened.
  private async widenedPlan(brief: BriefDoc): Promise<SearchPlan | null> {
    try {
      return await this.ai.planBrief(
        brief.text,
        { workspaceId: brief.workspaceId, briefId: brief.id },
        brief.plan as SearchPlan,
        WIDEN_NOTE
      );
    } catch (error) {
      if (
        error instanceof AppError &&
        (error.code === 'ANTHROPIC_KEY_MISSING' || error.code === 'PROVIDER_KEY_INVALID')
      ) {
        return null;
      }
      throw error;
    }
  }

  // One Discover page for a slice, returning the good fits added. The bookmark moves first, so a crash never re-reads it.
  private async readPage(brief: BriefDoc, slice: SliceDoc, now: Date): Promise<number> {
    const who = { workspaceId: brief.workspaceId, briefId: brief.id };
    const page = await this.hunter.discover(slice.filters as DiscoverFilters, slice.offset, who);
    const after = nextOffset(slice.offset, page.companies.length);
    await this.db.slice.updateMany({
      where: { id: slice.id, workspaceId: brief.workspaceId },
      data: after === null ? { status: 'done', offset: slice.offset + page.companies.length } : { offset: after },
    });
    const context = await this.skipContext(
      brief.workspaceId,
      page.companies.map((company) => company.domain)
    );
    let added = 0;
    for (const company of page.companies) {
      if (skipReason(company, context)) continue;
      if (await this.addCompany(brief, slice, company)) added += 1;
    }
    if (added) {
      await this.db.slice.updateMany({
        where: { id: slice.id, workspaceId: brief.workspaceId },
        data: { found: { increment: added } },
      });
      await this.db.brief.updateMany({
        where: { id: brief.id, workspaceId: brief.workspaceId },
        data: { lastNewCompanyAt: now },
      });
    }
    return added;
  }

  private async addCompany(brief: BriefDoc, slice: SliceDoc, found: DiscoveredCompany): Promise<boolean> {
    const company = await this.db.company.findUnique({
      where: { domain: found.domain },
      select: { id: true, industry: true, country: true, headcount: true },
    });
    if (!company) return false;
    // A site that does not load or is parked is not a working business to email; nothing is spent on it.
    const website = await this.websites.check(found.domain).catch(() => null);
    if (website && !websiteUsable(website)) return false;
    const facts = {
      domain: found.domain,
      ...(found.name ? { name: found.name } : {}),
      ...(company.industry ? { industry: company.industry } : {}),
      ...(company.country ? { country: company.country } : {}),
      ...(company.headcount ? { headcount: company.headcount } : {}),
      ...(website?.title ? { websiteTitle: website.title } : {}),
      ...(website?.description ? { websiteDescription: website.description } : {}),
    };
    const score = await this.ai.scoreCompany(brief.text, (brief.plan as SearchPlan).summary, facts, {
      workspaceId: brief.workspaceId,
      briefId: brief.id,
    });
    try {
      await this.db.waitlistEntry.create({
        data: {
          workspaceId: brief.workspaceId,
          briefId: brief.id,
          companyId: company.id,
          domain: found.domain,
          ...(found.name ? { name: found.name } : {}),
          score: score?.score ?? UNSCORED_SCORE,
          reason: score?.reason ?? UNSCORED_REASON,
          scored: Boolean(score),
          source: 'hunter_discover',
          sliceId: slice.id,
          status: 'waiting',
        },
      });
      // Kept even when low, so it is never scored again; only a good fit counts as found.
      return (score?.score ?? UNSCORED_SCORE) >= MIN_FIT_SCORE;
    } catch (error) {
      // Already on one of this customer's lists (unique on workspaceId + companyId).
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  private async skipContext(workspaceId: string, domains: string[]): Promise<SkipContext> {
    const [listed, contacted, blocked, empty] = await Promise.all([
      this.db.waitlistEntry.findMany({ where: { workspaceId, domain: { in: domains } }, select: { domain: true } }),
      this.db.lead.findMany({
        where: { workspaceId, companyDomain: { in: domains } },
        select: { companyDomain: true },
      }),
      this.db.suppression.findMany({
        where: { workspaceId, kind: 'domain', value: { in: domains } },
        select: { value: true },
      }),
      this.db.domainSearch.findMany({
        where: { workspaceId, domain: { in: domains }, noEmails: true },
        select: { domain: true },
      }),
    ]);
    return {
      listedDomains: new Set(listed.map((row) => row.domain)),
      contactedDomains: new Set(contacted.map((row) => row.companyDomain)),
      blockedDomains: new Set(blocked.map((row) => row.value)),
      emptyDomains: new Set(empty.map((row) => row.domain)),
    };
  }

  // outreach.md §5: nothing new for 3 days → tell the owners once; nothing left at all → the brief is dry.
  private async noticeIfRunningDry(brief: BriefDoc, now: Date): Promise<void> {
    if (
      !shouldSendWidenNotice({
        lastNewCompanyAt: brief.lastNewCompanyAt ?? undefined,
        createdAt: brief.createdAt,
        widenNoticeSentAt: brief.widenNoticeSentAt ?? undefined,
        now,
      })
    )
      return;
    const left = await this.db.waitlistEntry.count({
      where: { workspaceId: brief.workspaceId, briefId: brief.id, status: 'waiting' },
    });
    // The unchanged widenNoticeSentAt is the claim: of two fills reaching here, one updates the row.
    const claimed = await this.db.brief.updateMany({
      where: { id: brief.id, workspaceId: brief.workspaceId, widenNoticeSentAt: brief.widenNoticeSentAt },
      data: { widenNoticeSentAt: now, ...(left === 0 ? { status: 'dry' } : {}) },
    });
    if (claimed.count === 0) return;
    const owners = await this.db.member.findMany({
      where: { workspaceId: brief.workspaceId, role: 'owner' },
      select: { userId: true },
    });
    const users = await this.lookups.usersById(owners.map((owner) => owner.userId));
    const context = emailContextFrom(this.config);
    const values = {
      brief_text: brief.text.slice(0, BRIEF_SHOWN_IN_EMAIL),
      companies_left: left === 1 ? '1 company' : `${left} companies`,
      brief_url: appLink(context, `/briefs/${brief.id}`),
      reason: 'You received this because you own the Leadoko workspace this brief belongs to.',
    };
    // The notice time is part of the key: each notice goes to each owner once, and a later notice is a new email.
    for (const [userId, user] of users) {
      await this.outbox.queueEmail('updates/widen-brief', user.email, values, [brief.id, now.toISOString(), userId]);
    }
  }
}
