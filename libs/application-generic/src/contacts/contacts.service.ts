import { DB, type Db, type Lead, Prisma } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../errors/error-codes.js';
import { type PageQuery, pageQuery, toPage } from '../http/paging.js';
import { DoNotContactService } from '../leads/do-not-contact.service.js';
import type { LeadStatus } from '../leads/lead.schema.js';
import { LeadsService } from '../leads/leads.service.js';
import { SuppressionsService } from '../leads/suppressions.service.js';
import { AuditService } from '../workspaces/audit.service.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { type ContactState, contactName, contactState, emptyStateCounts, leadStatusesFor } from './contact-state.js';
import type { ContactsQuery, ContactView, ImportBody, ImportReply } from './contacts-dto.js';
import { CONTACT_EXPORT_MAX_ROWS } from './limits.js';

// Contacts are the workspace's people across its campaigns (docs/contacts.md): the leads, one row per address,
// each shown as its newest lead. Every read is pinned to the caller's workspace before anything is grouped.

type Filter = Pick<ContactsQuery, 'status' | 'campaign' | 'search'>;
type StoredLead = Lead;
type StateCounts = Record<ContactState | 'all', number>;

@Injectable()
export class ContactsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly leadImports: LeadsService,
    private readonly suppressions: SuppressionsService,
    private readonly doNotContact: DoNotContactService,
    private readonly audit: AuditService
  ) {}

  async list(workspace: ActiveWorkspace, filter: Filter, page: PageQuery) {
    const query = pageQuery(page);
    // The cursor applies to each person's newest lead, after the one-per-address pick, as the page order does.
    const ids = await this.newestIds(workspace, filter, { before: query.where.id?.lt, limit: query.take });
    const docs = await this.leadsInOrder(workspace, ids);
    const describe = await this.describer(workspace, docs);
    return { ...toPage(docs, page, describe), counts: await this.counts(workspace, filter) };
  }

  /** Everyone matching the filter, newest first, for the CSV download. */
  async export(workspace: ActiveWorkspace, filter: Filter): Promise<ContactView[]> {
    const ids = await this.newestIds(workspace, filter, { limit: CONTACT_EXPORT_MAX_ROWS });
    const docs = await this.leadsInOrder(workspace, ids);
    const describe = await this.describer(workspace, docs);
    return docs.map(describe);
  }

  /** People to email go into a campaign through the one lead-adding path; people to leave alone become a list. */
  /** Removes a person not emailed yet from the workspace's contacts and every campaign (LeadsService.removeNotEmailed). */
  async remove(workspace: ActiveWorkspace, userId: string, contactId: string): Promise<void> {
    const lead = await this.db.lead.findFirst({
      where: { id: contactId, workspaceId: workspace.id },
      select: { email: true },
    });
    if (!lead) throw new AppError('NOT_FOUND');
    const removed = await this.leadImports.removeNotEmailed(workspace.id, lead.email);
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'contact.removed',
      targetId: contactId,
      details: { email: lead.email, campaignsLeft: removed },
    });
  }

  async import(workspace: ActiveWorkspace, userId: string, input: ImportBody): Promise<ImportReply> {
    if (input.kind === 'do-not-contact') {
      const { added, alreadyThere, invalid, listId } = await this.doNotContact.importList(
        workspace,
        userId,
        input.listName,
        input.lines
      );
      return { added, alreadyThere, skipped: 0, invalid, listId };
    }
    // A dropped spreadsheet goes in whole, so names, titles and companies come with the addresses; pasted lines are
    // addresses only, written as a one-column sheet.
    const csv =
      input.kind === 'email-csv'
        ? input.csv
        : ['email', ...input.lines.map((line) => `"${line.replace(/"/g, '""')}"`)].join('\n');
    const counts = await this.leadImports.importCsv(workspace, input.campaignId, csv);
    return {
      added: counts.added,
      alreadyThere: counts.duplicate,
      skipped: counts.suppressed + counts.locked,
      invalid: counts.invalid,
    };
  }

  // People per state for the filter pills, with the state itself left out of the filter.
  private async counts(workspace: ActiveWorkspace, filter: Filter): Promise<StateCounts> {
    const newest = newestPerPerson(workspace, { ...filter, status: undefined }, Prisma.sql`"status", "openedAt"`);
    const rows = await this.db.$queryRaw<{ status: string; opened: boolean; n: bigint }[]>`
      SELECT "status", ("openedAt" IS NOT NULL) AS "opened", COUNT(*) AS "n" FROM (${newest}) AS "newest" GROUP BY 1, 2`;
    const counts = emptyStateCounts();
    for (const row of rows) {
      const n = Number(row.n);
      counts[contactState({ status: row.status as LeadStatus, openedAt: row.opened ? new Date() : null })] += n;
      counts.all += n;
    }
    return counts;
  }

  // The ids of each address's newest lead among the matches, newest first. Raw SQL because Prisma cannot pick one
  // row per address and then page over the picks.
  private async newestIds(
    workspace: ActiveWorkspace,
    filter: Filter,
    window: { before?: string; limit: number }
  ): Promise<string[]> {
    const newest = newestPerPerson(workspace, filter, Prisma.sql`"id"`);
    const after = window.before ? Prisma.sql`WHERE "id" < ${window.before}::uuid` : Prisma.empty;
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM (${newest}) AS "newest" ${after} ORDER BY "id" DESC LIMIT ${window.limit}`;
    return rows.map((row) => row.id);
  }

  private async leadsInOrder(workspace: ActiveWorkspace, ids: string[]): Promise<StoredLead[]> {
    if (ids.length === 0) return [];
    const rows = await this.db.lead.findMany({ where: { workspaceId: workspace.id, id: { in: ids } } });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  // Campaign names and the blocked addresses for one page, looked up once, so the mapping itself is pure.
  private async describer(workspace: ActiveWorkspace, docs: StoredLead[]): Promise<(lead: StoredLead) => ContactView> {
    const campaignIds = [...new Set(docs.map((lead) => lead.campaignId))];
    const campaigns = await this.db.campaign.findMany({
      where: { workspaceId: workspace.id, id: { in: campaignIds } },
      select: { id: true, name: true },
    });
    const names = new Map(campaigns.map((campaign) => [campaign.id, campaign.name]));
    const blocked = await this.suppressions.blockedAmong(
      workspace.id,
      docs.map((lead) => lead.email)
    );
    return (lead) => toView(lead, names.get(lead.campaignId), blocked.has(lead.email));
  }
}

// The workspace's leads, filtered, then one per address: the newest. Raw SQL skips the tenancy guard, so the
// workspace is pinned first.
function newestPerPerson(workspace: ActiveWorkspace, filter: Filter, columns: Prisma.Sql): Prisma.Sql {
  const conditions = [Prisma.sql`"workspaceId" = ${workspace.id}::uuid`];
  if (filter.campaign) conditions.push(Prisma.sql`"campaignId" = ${filter.campaign}::uuid`);
  if (filter.status) conditions.push(stateCondition(filter.status));
  if (filter.search) conditions.push(searchCondition(filter.search));
  return Prisma.sql`SELECT DISTINCT ON ("email") ${columns} FROM "leads"
    WHERE ${Prisma.join(conditions, ' AND ')} ORDER BY "email", "id" DESC`;
}

// The same rule as leadFilterFor (contact-state.ts), as SQL.
function stateCondition(state: ContactState): Prisma.Sql {
  const byStatus = Prisma.sql`"status" = ANY(${leadStatusesFor(state)}::text[])`;
  if (state === 'opened') return Prisma.sql`${byStatus} AND "openedAt" IS NOT NULL`;
  if (state === 'emailed') return Prisma.sql`${byStatus} AND "openedAt" IS NULL`;
  return byStatus;
}

// The fields leadSearchFilter (leads.service.ts) looks in; the text is escaped so it can never be a pattern.
function searchCondition(search: string): Prisma.Sql {
  const like = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
  return Prisma.sql`("email" ILIKE ${like} OR "firstName" ILIKE ${like} OR "lastName" ILIKE ${like}
    OR "companyName" ILIKE ${like} OR "companyDomain" ILIKE ${like})`;
}

function toView(lead: StoredLead, campaignName: string | undefined, doNotContact: boolean): ContactView {
  return {
    id: lead.id,
    name: contactName(lead),
    email: lead.email,
    role: lead.title ?? '',
    org: lead.companyName ?? lead.companyDomain,
    website: lead.companyDomain,
    campaign: campaignName ? { id: lead.campaignId, name: campaignName } : undefined,
    state: contactState(lead),
    lastEmailedAt: lead.lastSentAt?.toISOString(),
    doNotContact,
  };
}
