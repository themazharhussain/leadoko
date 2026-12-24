import { DB, type Db, Prisma } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { AllowanceService } from '../allowance/allowance.service.js';
import { periodKeyOf, planState, TRIAL_PERIOD_KEY } from '../billing/billing-rules.js';
import { TRIAL_EMAILS } from '../billing/trial.js';
import type { CampaignStatus } from '../campaigns/campaign.schema.js';
import { acrossWorkspaces } from '../db/tenancy.js';
import { AppError } from '../errors/error-codes.js';
import { containsText, type Page, type PageQuery, pageQuery, toPage } from '../http/paging.js';
import type { MailboxStatus } from '../mailboxes/mailbox.schema.js';
import { AuditService } from '../workspaces/audit.service.js';
import type { MemberRole } from '../workspaces/member.schema.js';
import { type AdminBilling, adminBillingOf } from './admin-billing.service.js';
import { AdminLookups, toCountMap } from './admin-lookups.js';
import {
  AdminWorkspaceFactsService,
  type WorkspaceFacts,
  type WorkspaceFilter,
} from './admin-workspace-facts.service.js';

// A mailbox the customer has to act on: paused by a health rule, or its login stopped working.
const NEEDS_ATTENTION: MailboxStatus[] = ['paused', 'reconnect'];
const SIGNUP_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
// Email accounts and campaigns listed in the workspace drawer, as the admin design shows.
const DRAWER_ROWS = 10;

export type AdminOverview = {
  workspaces: number;
  mailboxes: { total: number; needsAttention: number };
  domains: { total: number; failing: number };
  signupsLast7Days: number;
};

export type AdminWorkspaceRow = {
  id: string;
  name: string;
  ownerEmail: string | null;
  members: number;
  mailboxes: number;
  createdAt: Date;
  // Only when paused by staff; kept for clients that read it. `state` says the same and more.
  status?: 'paused';
  ownerName: string | null;
} & WorkspaceFacts;

// The plan as staff see it (billing-rules planState), or paused by staff, which wins over the plan.
export type AdminWorkspaceState = ReturnType<typeof planState> | 'paused';

export type AdminWorkspaceDetail = {
  id: string;
  name: string;
  createdAt: Date;
  // The customer's own website address (their first domain), for the drawer's subtitle; absent until they add one.
  domain: string | null;
  state: AdminWorkspaceState;
  // Who paused it, when and why; null while it runs.
  pause: { at: Date; by: string; reason: string } | null;
  owner: { name: string; email: string; lastSignInAt: Date | null } | null;
  // Emails a month on the plan, or the trial's emails; `used` is this period's (trial or paid month).
  plan: { emailsPerMonth: number; onTrial: boolean } | null;
  usage: { used: number; allowance: number };
  // What a paying customer pays; null on a trial.
  billing: AdminBilling | null;
  members: { userId: string; email: string; name: string; role: MemberRole; lastSignInAt: Date | null }[];
  mailboxes: number;
  // Inboxes whose login stopped working, and campaigns sending now: the drawer's quick health check.
  mailboxesNeedingHelp: number;
  campaignsRunning: number;
  // The first few, for the drawer; the full list is the email accounts page, filtered to this workspace.
  mailboxList: { id: string; address: string; status: MailboxStatus }[];
  campaigns: { id: string; name: string; status: CampaignStatus }[];
  domains: number;
};

// A workspace is a customer unless it is flagged as Leadoko's own; a missing flag counts as a customer.
const CUSTOMERS: Prisma.WorkspaceWhereInput = { OR: [{ system: null }, { system: false }] };

/** Admin views of workspaces across every customer (docs/admin.md), and pausing one. */
@Injectable()
export class AdminWorkspacesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly allowance: AllowanceService,
    private readonly lookups: AdminLookups,
    private readonly facts: AdminWorkspaceFactsService,
    private readonly audit: AuditService
  ) {}

  /** Counts only, each served by an index or a small collection, so the dashboard stays cheap. */
  async overview(): Promise<AdminOverview> {
    const since = new Date(Date.now() - SIGNUP_WINDOW_MS);
    const [workspaces, mailboxes, needsAttention, domains, failing, signups] = await acrossWorkspaces(
      'admin overview counts',
      () =>
        Promise.all([
          // The seed-network workspace is Leadoko's own, not a customer, so it is left out of the headline count.
          this.db.workspace.count({ where: CUSTOMERS }),
          this.db.mailbox.count({ where: { kind: 'client' } }),
          this.db.mailbox.count({ where: { kind: 'client', status: { in: NEEDS_ATTENTION } } }),
          this.db.domain.count(),
          this.db.domain.count({ where: { dns: { path: ['state'], equals: 'failing' } } }),
          // Staff are not customers, so a new super admin is not a sign-up. A user with no role is a customer.
          this.db.user.count({
            where: { createdAt: { gte: since }, OR: [{ role: null }, { role: { not: 'super_admin' } }] },
          }),
        ])
    );
    return {
      workspaces,
      mailboxes: { total: mailboxes, needsAttention },
      domains: { total: domains, failing },
      signupsLast7Days: signups,
    };
  }

  async list(
    query: PageQuery & { search?: string; status?: WorkspaceFilter }
  ): Promise<Page<AdminWorkspaceRow> & { counts: Record<string, number> }> {
    const { where, orderBy, take } = pageQuery(query);
    // Leadoko's own seed-network workspace is not a customer, so it never shows in this list or its counts.
    const search: Prisma.WorkspaceWhereInput = {
      ...CUSTOMERS,
      ...(query.search ? { name: containsText(query.search) } : {}),
    };
    // The pill filter and the cursor both narrow the id, so they are combined rather than one replacing the other.
    const rows = await this.db.workspace.findMany({
      where: { AND: [search, await this.facts.filterFor(query.status), where] },
      orderBy,
      take,
    });
    const page = toPage(rows, query, (row) => row);
    const ids = page.items.map((row) => row.id);

    const [memberCounts, mailboxCounts, owners] = await acrossWorkspaces('admin workspace list counts', () =>
      Promise.all([
        this.db.member.groupBy({ by: ['workspaceId'], where: { workspaceId: { in: ids } }, _count: { _all: true } }),
        this.db.mailbox.groupBy({
          by: ['workspaceId'],
          where: { workspaceId: { in: ids }, kind: 'client' },
          _count: { _all: true },
        }),
        this.db.member.findMany({ where: { workspaceId: { in: ids }, role: 'owner' } }),
      ])
    );
    const members = toCountMap(memberCounts);
    const mailboxes = toCountMap(mailboxCounts);
    const users = await this.lookups.usersById(owners.map((owner) => owner.userId));
    const ownerOf = new Map(owners.map((owner) => [owner.workspaceId, owner.userId]));
    const facts = await this.facts.forPage(page.items.map((row) => ({ id: row.id, paused: Boolean(row.pause) })));
    const counts = await this.facts.counts(await this.db.workspace.count({ where: search }));

    return {
      counts,
      nextCursor: page.nextCursor,
      items: page.items.map((doc) => {
        const id = doc.id;
        return {
          id,
          name: doc.name,
          ownerEmail: users.get(ownerOf.get(id) ?? '')?.email ?? null,
          ownerName: users.get(ownerOf.get(id) ?? '')?.name ?? null,
          members: members.get(id) ?? 0,
          mailboxes: mailboxes.get(id) ?? 0,
          createdAt: doc.createdAt,
          ...(doc.pause ? { status: 'paused' as const } : {}),
          ...(facts.get(id) as WorkspaceFacts),
        };
      }),
    };
  }

  async get(workspaceId: string): Promise<AdminWorkspaceDetail> {
    const workspace = await this.db.workspace.findUnique({ where: { id: workspaceId } });
    if (!workspace) throw new AppError('NOT_FOUND');

    const [members, mailboxes, needingHelp, running, domains, mailboxList, campaigns, firstDomain, account] =
      await Promise.all([
        this.db.member.findMany({ where: { workspaceId } }),
        this.db.mailbox.count({ where: { workspaceId, kind: 'client' } }),
        this.db.mailbox.count({ where: { workspaceId, kind: 'client', status: 'reconnect' } }),
        this.db.campaign.count({ where: { workspaceId, status: 'active' } }),
        this.db.domain.count({ where: { workspaceId } }),
        this.db.mailbox.findMany({
          where: { workspaceId, kind: 'client' },
          select: { id: true, address: true, status: true },
          orderBy: { id: 'asc' },
          take: DRAWER_ROWS,
        }),
        this.db.campaign.findMany({
          where: { workspaceId },
          select: { id: true, name: true, status: true },
          orderBy: { id: 'desc' },
          take: DRAWER_ROWS,
        }),
        this.db.domain.findFirst({ where: { workspaceId }, select: { name: true }, orderBy: { id: 'asc' } }),
        this.db.billingAccount.findFirst({ where: { workspaceId } }),
      ]);
    const users = await this.lookups.usersById(members.map((member) => member.userId));
    const signIns = await this.lookups.lastSignIns(members.map((member) => member.userId));
    const ownerId = members.find((member) => member.role === 'owner')?.userId;
    const owner = ownerId ? users.get(ownerId) : undefined;
    const now = new Date();
    // No billing record yet means the workspace never opened its plan: a fresh trial, read without writing one.
    const balance = account ? await this.allowance.balance(workspaceId, now) : null;
    const onTrial = !account || periodKeyOf(account) === TRIAL_PERIOD_KEY;

    return {
      id: workspace.id,
      name: workspace.name,
      createdAt: workspace.createdAt,
      members: members.map((member) => ({
        userId: member.userId,
        email: users.get(member.userId)?.email ?? '',
        name: users.get(member.userId)?.name ?? '',
        role: member.role as MemberRole,
        lastSignInAt: signIns.get(member.userId) ?? null,
      })),
      mailboxes,
      mailboxesNeedingHelp: needingHelp,
      campaignsRunning: running,
      domains,
      domain: firstDomain?.name ?? null,
      state: workspace.pause ? 'paused' : account ? planState(account, now) : 'trial',
      pause: workspace.pause
        ? { at: workspace.pause.at, by: workspace.pause.by, reason: workspace.pause.reason }
        : null,
      owner:
        owner && ownerId ? { name: owner.name, email: owner.email, lastSignInAt: signIns.get(ownerId) ?? null } : null,
      plan: account
        ? { emailsPerMonth: onTrial ? account.trialEmails : (account.emailsPerMonth ?? 0), onTrial }
        : { emailsPerMonth: TRIAL_EMAILS, onTrial: true },
      usage: { used: balance?.used ?? 0, allowance: balance?.allowance ?? TRIAL_EMAILS },
      billing: adminBillingOf(account),
      mailboxList: mailboxList.map((mailbox) => ({
        id: mailbox.id,
        address: mailbox.address,
        status: mailbox.status as MailboxStatus,
      })),
      campaigns: campaigns.map((campaign) => ({
        id: campaign.id,
        name: campaign.name,
        status: campaign.status as CampaignStatus,
      })),
    };
  }

  /**
   * Stops everything the workspace sends: campaigns, warm-up, answers and lead finding (docs/admin.md, Pausing a
   * customer). One conditional update, so two staff pressing at once pause it once.
   */
  async pause(workspaceId: string, reason: string, staff: { userId: string; email: string }): Promise<void> {
    const paused = await this.db.workspace.updateMany({
      where: { id: workspaceId, pause: { equals: Prisma.AnyNull } },
      data: { pause: { at: new Date(), by: staff.email, reason } },
    });
    if (!paused.count) await this.refuse(workspaceId, 'WORKSPACE_ALREADY_PAUSED');
    await this.audit.record({
      workspaceId,
      userId: staff.userId,
      action: 'admin.workspace_paused',
      targetId: workspaceId,
      details: { reason },
    });
  }

  /** Starts it again: the planners pick its campaigns, warm-up and lead finding up on their next round. */
  async resume(workspaceId: string, staff: { userId: string }): Promise<void> {
    const resumed = await this.db.workspace.updateMany({
      where: { id: workspaceId, NOT: { pause: { equals: Prisma.AnyNull } } },
      data: { pause: Prisma.DbNull },
    });
    if (!resumed.count) await this.refuse(workspaceId, 'WORKSPACE_NOT_PAUSED');
    await this.audit.record({
      workspaceId,
      userId: staff.userId,
      action: 'admin.workspace_resumed',
      targetId: workspaceId,
    });
  }

  // Nothing matched: either there is no such workspace, or it was already in the state asked for.
  private async refuse(workspaceId: string, code: 'WORKSPACE_ALREADY_PAUSED' | 'WORKSPACE_NOT_PAUSED') {
    if (!(await this.db.workspace.findUnique({ where: { id: workspaceId }, select: { id: true } })))
      throw new AppError('NOT_FOUND');
    throw new AppError(code);
  }
}
