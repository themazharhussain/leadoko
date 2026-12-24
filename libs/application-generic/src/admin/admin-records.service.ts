import { DB, type Db, type Prisma } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';
import { type Page, type PageQuery, pageQuery, startsWithText, toPage } from '../http/paging.js';
import { type DomainListQuery, domainFilter, toDomainSummary } from '../mailboxes/domains/domains.service.js';
import { STAFF_AUDIT_WORKSPACE_ID } from '../workspaces/audit.service.js';
import { AdminLookups } from './admin-lookups.js';

type InWorkspace = { workspaceId?: string };

export type AdminAuditRow = {
  id: string;
  at: Date;
  workspaceId: string;
  workspaceName: string;
  userId: string;
  userEmail: string | null;
  action: string;
  targetId?: string;
  details?: Record<string, unknown>;
};

/** Admin lists of domains and audit entries across every workspace (docs/admin.md). Read only. */
@Injectable()
export class AdminRecordsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly lookups: AdminLookups
  ) {}

  async listDomains(query: DomainListQuery & InWorkspace) {
    const { where, orderBy, take } = pageQuery(query);
    const rows = await acrossWorkspaces('admin domain list', () =>
      this.db.domain.findMany({ where: { ...domainFilter(query), ...workspaceFilter(query), ...where }, orderBy, take })
    );
    return this.withWorkspaceNames(
      toPage(rows, query, (row) => ({ ...toDomainSummary(row), workspaceId: row.workspaceId }))
    );
  }

  async listAudit(query: PageQuery & InWorkspace & { action?: string }): Promise<Page<AdminAuditRow>> {
    const { where, orderBy, take } = pageQuery(query);
    const rows = await acrossWorkspaces('admin audit log', () =>
      this.db.auditEntry.findMany({
        where: { ...actionFilter(query.action), ...workspaceFilter(query), ...where },
        orderBy,
        take,
      })
    );
    const page = toPage(rows, query, (row) => row);
    const users = await this.lookups.usersById(page.items.map((doc) => doc.userId));
    const names = await this.lookups.workspaceNames(page.items.map((doc) => doc.workspaceId));
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((doc) => ({
        id: doc.id,
        at: doc.at,
        workspaceId: doc.workspaceId,
        workspaceName: isStaffEntry(doc.workspaceId) ? STAFF_NAME : (names.get(doc.workspaceId) ?? ''),
        userId: doc.userId,
        userEmail: users.get(doc.userId)?.email ?? null,
        action: doc.action,
        targetId: doc.targetId ?? undefined,
        details: doc.details ?? undefined,
      })),
    };
  }

  private async withWorkspaceNames<T extends { workspaceId: string }>(page: Page<T>) {
    const names = await this.lookups.workspaceNames(page.items.map((item) => item.workspaceId));
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((item) => ({
        ...item,
        workspaceName: names.get(item.workspaceId) ?? '',
      })),
    };
  }
}

// "staff" is every staff action: those filed as staff (made a super admin, retried jobs), and in a customer's workspace
// support visits and admin actions such as pausing it. Anything else is an action prefix, e.g. "campaign.".
const STAFF_ACTIONS = 'staff';
const STAFF_NAME = 'Leadoko staff';
// "billing" is every plan change, payment and new card, which Stripe's webhooks log (billing-audit.ts).
const BILLING_ACTIONS = 'billing';
const BILLING_PREFIXES = ['plan.', 'payment.', 'card.'];

function actionFilter(action: string | undefined): Prisma.AuditEntryWhereInput {
  if (!action) return {};
  if (action === STAFF_ACTIONS) {
    return {
      OR: [
        { workspaceId: STAFF_AUDIT_WORKSPACE_ID },
        { action: startsWithText('support.') },
        { action: startsWithText('admin.') },
      ],
    };
  }
  if (action === BILLING_ACTIONS) return { OR: BILLING_PREFIXES.map((prefix) => ({ action: startsWithText(prefix) })) };
  return { action: startsWithText(action) };
}

function isStaffEntry(workspaceId: string): boolean {
  return workspaceId === STAFF_AUDIT_WORKSPACE_ID;
}

function workspaceFilter(query: InWorkspace): { workspaceId?: string } {
  return query.workspaceId ? { workspaceId: query.workspaceId } : {};
}
