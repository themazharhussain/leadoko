import { DB, type Db, isUniqueViolation, type Lead, type Prisma } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppError } from '../errors/error-codes.js';
import { containsText, type PageQuery, pageQuery, toPage } from '../http/paging.js';
import { MailProviderLookupService, NO_PROVIDER } from '../mailboxes/domains/mail-provider-lookup.service.js';
import type { MailProvider } from '../mailboxes/mail-provider.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { CONTACT_LOCK_DAYS } from './contact-lock.schema.js';
import { type CsvLead, cleanText, parseLeadsCsv } from './csv-import.js';
import { LEAD_STATUSES, type LeadStatus, type LeadStopReason } from './lead.schema.js';
import {
  LEAD_COMPANY_MAX,
  LEAD_NAME_MAX,
  LEAD_TITLE_MAX,
  type LeadAddJob,
  type LeadSource,
  type LeadVerification,
  parseLeadAddJob,
} from './lead-add-job.js';
import { SuppressionsService } from './suppressions.service.js';

// Adding people to a campaign, from a CSV or from lead finding (leads.add), with the same checks for both:
// the campaign is the workspace's, the address is not on the do-not-email list, nobody else holds its 90-day lock,
// and the person is not already in the campaign. Every write is one insert or one conditional update.

export type AddOutcome = 'added' | 'duplicate' | 'suppressed' | 'locked' | 'invalid';
export type ImportCounts = Record<AddOutcome, number> & { total: number };

export type LeadView = {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  title?: string;
  companyName?: string;
  companyDomain: string;
  mailProvider?: MailProvider;
  verification: LeadVerification;
  status: LeadStatus;
  stopReason?: LeadStopReason;
  source: LeadSource;
  nextStep: number;
  lastSentAt?: string;
  nextDueAt?: string;
  // The first time a person opened one of their emails; only set when the campaign counts opens.
  openedAt?: string;
  createdAt: string;
};

export type LeadFilter = { status?: LeadStatus; search?: string };

const DAY_MS = 86_400_000;
// MX lookups for an import run this many at a time: quick for a big list, gentle on the resolver.
const LOOKUPS_AT_ONCE = 25;

@Injectable()
export class LeadsService {
  private readonly logger = new Logger(LeadsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly suppressions: SuppressionsService,
    private readonly providers: MailProviderLookupService
  ) {}

  /** The leads.add consumer. A payload no release queued is dropped, not retried. */
  async addFromJob(payload: unknown, jobId?: string): Promise<AddOutcome> {
    const job = parseLeadAddJob(payload);
    if (!job) {
      this.logger.error({ jobId }, 'leads.add job is not usable; dropped');
      return 'invalid';
    }
    const { workspaceId, campaignId } = job;
    const campaign = await this.db.campaign.findFirst({
      where: { id: campaignId, workspaceId, deletedAt: null },
      select: { id: true },
    });
    if (!campaign) return 'invalid';
    const outcome = await this.add(workspaceId, campaignId, {
      ...job,
      firstName: cleanOptional(job.firstName, LEAD_NAME_MAX),
      lastName: cleanOptional(job.lastName, LEAD_NAME_MAX),
      title: cleanOptional(job.title, LEAD_TITLE_MAX),
      companyName: cleanOptional(job.companyName, LEAD_COMPANY_MAX),
    });
    this.logger.log({ jobId, workspaceId: job.workspaceId, campaignId: job.campaignId, outcome }, 'Lead added');
    return outcome;
  }

  /** A CSV of people into the campaign. Addresses are checked but never looked up anywhere paid. */
  async importCsv(workspace: ActiveWorkspace, campaignId: string, csv: string): Promise<ImportCounts> {
    await this.ownedCampaign(workspace, campaignId);
    const parsed = parseLeadsCsv(csv);
    const counts: ImportCounts = {
      added: 0,
      duplicate: 0,
      suppressed: 0,
      locked: 0,
      invalid: parsed.invalid,
      total: 0,
    };
    counts.total = parsed.leads.length + parsed.invalid;
    const { providers, noMail } = await this.providersFor(parsed.leads.map((lead) => lead.email));
    for (const lead of parsed.leads) {
      // DNS answered that this address's domain has no mail server: the email could only bounce.
      if (noMail.has(domainOf(lead.email))) {
        counts.invalid += 1;
        continue;
      }
      const outcome = await this.add(workspace.id, campaignId, {
        ...lead,
        verification: 'risky',
        source: 'csv',
        mailProvider: providers.get(domainOf(lead.email)),
      });
      counts[outcome] += 1;
    }
    return counts;
  }

  async list(workspace: ActiveWorkspace, campaignId: string, filter: LeadFilter, page: PageQuery) {
    await this.ownedCampaign(workspace, campaignId);
    const { where, orderBy, take } = pageQuery(page);
    const rows = await this.db.lead.findMany({
      where: {
        workspaceId: workspace.id,
        campaignId,
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.search ? { OR: leadSearchFilter(filter.search) } : {}),
        ...where,
      },
      orderBy,
      take,
    });
    return toPage(rows, page, toView);
  }

  /** Leads per status for one campaign, for the campaign's own counts. */
  async countsFor(workspaceId: string, campaignId: string): Promise<Record<LeadStatus, number>> {
    const rows = await this.db.lead.groupBy({
      by: ['status'],
      where: { workspaceId, campaignId },
      _count: { _all: true },
    });
    const counts = Object.fromEntries(LEAD_STATUSES.map((status) => [status, 0])) as Record<LeadStatus, number>;
    for (const row of rows) counts[row.status as LeadStatus] = row._count._all;
    return counts;
  }

  private async add(
    workspaceId: string,
    campaignId: string,
    input: CsvLead &
      Pick<LeadAddJob, 'verification' | 'source' | 'openingLines' | 'introVariant'> & {
        briefId?: string;
        mailProvider?: MailProvider;
      }
  ): Promise<AddOutcome> {
    const email = input.email.toLowerCase();
    if (await this.suppressions.blocks(workspaceId, email)) return 'suppressed';
    const existing = await this.db.lead.findFirst({ where: { workspaceId, campaignId, email }, select: { id: true } });
    if (existing) return 'duplicate';
    if (!(await this.takeLock(workspaceId, email))) return 'locked';
    const mailProvider = input.mailProvider ?? (await this.providers.providerOf(domainOf(email))) ?? undefined;
    try {
      await this.db.lead.create({
        data: {
          workspaceId,
          campaignId,
          briefId: input.briefId,
          email,
          firstName: input.firstName,
          lastName: input.lastName,
          title: input.title,
          companyName: input.companyName,
          companyDomain: input.companyDomain.toLowerCase(),
          mailProvider,
          verification: input.verification,
          source: input.source,
          openingLines: input.openingLines,
          introVariant: input.introVariant,
        },
      });
      return 'added';
    } catch (error) {
      if (isUniqueViolation(error)) return 'duplicate';
      throw error;
    }
  }

  /**
   * Removes a person from every campaign in the workspace, only while none of them has been emailed: once an email
   * went, their replies and bounces are history and they stay (do not contact is the way to stop them). Each entry is
   * deleted only if still untouched, so one the planner has just reserved stays. The workspace's hold on the address
   * goes once nothing of it is left, so another workspace may contact them again.
   */
  async removeNotEmailed(workspaceId: string, email: string): Promise<number> {
    const untouched = { status: 'queued', nextStep: 0, reservedStep: -1 } as const;
    const touched = await this.db.lead.findFirst({
      where: { workspaceId, email, NOT: untouched },
      select: { id: true },
    });
    if (touched) throw new AppError('CONTACT_ALREADY_EMAILED');
    const removed = await this.db.lead.deleteMany({ where: { workspaceId, email, ...untouched } });
    const left = await this.db.lead.findFirst({ where: { workspaceId, email }, select: { id: true } });
    if (!left) await this.db.contactLock.deleteMany({ where: { email, heldBy: workspaceId } });
    return removed.count;
  }

  /**
   * Takes or renews the 90-day lock on the address for this workspace, in one statement: the insert, or the update
   * of the existing row only when this workspace holds it or the hold has run out. A live lock of another workspace
   * changes no row, which is the "no" (CLAUDE.md, Sending Safety: contact_locks).
   */
  private async takeLock(workspaceId: string, email: string, now = new Date()): Promise<boolean> {
    const until = new Date(now.getTime() + CONTACT_LOCK_DAYS * DAY_MS);
    const changed = await this.db.$executeRaw`
      INSERT INTO "contact_locks" ("id", "email", "heldBy", "until", "createdAt", "updatedAt")
      VALUES (${newId()}::uuid, ${email}, ${workspaceId}::uuid, ${until}, ${now}, ${now})
      ON CONFLICT ("email") DO UPDATE
        SET "heldBy" = EXCLUDED."heldBy", "until" = EXCLUDED."until", "updatedAt" = EXCLUDED."updatedAt"
        WHERE "contact_locks"."heldBy" = ${workspaceId}::uuid OR "contact_locks"."until" <= ${now}`;
    return changed > 0;
  }

  // Each domain's provider, and the domains DNS says have no mail server at all (never a DNS hiccup).
  private async providersFor(emails: string[]) {
    const domains = [...new Set(emails.map(domainOf))];
    const providers = new Map<string, MailProvider>();
    const noMail = new Set<string>();
    for (let i = 0; i < domains.length; i += LOOKUPS_AT_ONCE) {
      const batch = domains.slice(i, i + LOOKUPS_AT_ONCE);
      const found = await Promise.all(batch.map((domain) => this.providers.mailOf(domain)));
      batch.forEach((domain, index) => {
        const mail = found[index];
        if (mail === NO_PROVIDER) noMail.add(domain);
        else if (mail) providers.set(domain, mail);
      });
    }
    return { providers, noMail };
  }

  private async ownedCampaign(workspace: ActiveWorkspace, campaignId: string): Promise<void> {
    const owned = await this.db.campaign.findFirst({
      where: { id: campaignId, workspaceId: workspace.id, deletedAt: null },
      select: { id: true },
    });
    if (!owned) throw new AppError('NOT_FOUND');
  }
}

function cleanOptional(value: string | undefined, max: number): string | undefined {
  return value === undefined ? undefined : cleanText(value, max);
}

function domainOf(email: string): string {
  return email.split('@')[1] ?? '';
}

/** The lead fields a free-text search looks in; Prisma escapes the text, so it can never be a pattern. */
export function leadSearchFilter(search: string): Prisma.LeadWhereInput[] {
  const text = containsText(search);
  return [{ email: text }, { firstName: text }, { lastName: text }, { companyName: text }, { companyDomain: text }];
}

export function toView(lead: Lead): LeadView {
  return {
    id: lead.id,
    email: lead.email,
    firstName: lead.firstName ?? undefined,
    lastName: lead.lastName ?? undefined,
    title: lead.title ?? undefined,
    companyName: lead.companyName ?? undefined,
    companyDomain: lead.companyDomain,
    mailProvider: (lead.mailProvider as MailProvider | null) ?? undefined,
    verification: lead.verification as LeadVerification,
    status: lead.status as LeadStatus,
    stopReason: (lead.stopReason as LeadStopReason | null) ?? undefined,
    source: lead.source as LeadSource,
    nextStep: lead.nextStep,
    lastSentAt: lead.lastSentAt?.toISOString(),
    nextDueAt: lead.nextDueAt?.toISOString(),
    openedAt: lead.openedAt?.toISOString(),
    createdAt: lead.createdAt.toISOString(),
  };
}
