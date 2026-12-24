import { DB, type Db, type Prisma } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { periodKeyOf, planState, TRIAL_PERIOD_KEY } from '../billing/billing-rules.js';
import { TRIAL_EMAILS } from '../billing/trial.js';
import { acrossWorkspaces } from '../db/tenancy.js';

// The admin Customers list (leadoko-admin.html, Workspaces): for each workspace on the page, its website, plan state,
// plan, emails this period and people interested, and the counts on the filter pills. Read only: nothing is written,
// not even a missing billing record (that is a trial nobody has opened yet).

export type WorkspaceFilter = 'trial' | 'payment';

export type WorkspaceFacts = {
  domain: string | null;
  state: ReturnType<typeof planState> | 'paused';
  plan: string;
  emailsThisMonth: number;
  emailLimit: number;
  interested: number;
};

@Injectable()
export class AdminWorkspaceFactsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** One page's facts, a fixed number of queries whatever the page size. */
  async forPage(workspaces: { id: string; paused: boolean }[], now = new Date()) {
    const ids = workspaces.map((workspace) => workspace.id);
    const [accounts, allowances, domains, interested] = await acrossWorkspaces('admin customers list facts', () =>
      Promise.all([
        this.db.billingAccount.findMany({ where: { workspaceId: { in: ids } } }),
        this.db.allowanceAccount.findMany({
          where: { workspaceId: { in: ids } },
          select: { workspaceId: true, month: true, allowance: true, remaining: true },
        }),
        this.db.domain.findMany({
          where: { workspaceId: { in: ids } },
          select: { workspaceId: true, name: true },
          orderBy: { id: 'asc' },
        }),
        // Unanswered replies to campaign emails: the people interested.
        this.db.inboundMessage.groupBy({
          by: ['workspaceId'],
          where: { workspaceId: { in: ids }, kind: 'reply', outboundKey: { startsWith: 'campaign:' }, handledAt: null },
          _count: { _all: true },
        }),
      ])
    );
    const accountOf = new Map(accounts.map((account) => [account.workspaceId, account]));
    const firstDomain = new Map<string, string>();
    for (const domain of domains)
      if (!firstDomain.has(domain.workspaceId)) firstDomain.set(domain.workspaceId, domain.name);
    const interestedOf = new Map(interested.map((row) => [row.workspaceId, row._count._all]));

    return new Map(
      workspaces.map((workspace): [string, WorkspaceFacts] => {
        const id = workspace.id;
        const account = accountOf.get(id);
        const period = account ? periodKeyOf(account) : TRIAL_PERIOD_KEY;
        const onTrial = period === TRIAL_PERIOD_KEY;
        const row = allowances.find((each) => each.workspaceId === id && each.month === period);
        const limit =
          row?.allowance ?? (onTrial ? (account?.trialEmails ?? TRIAL_EMAILS) : (account?.emailsPerMonth ?? 0));
        return [
          id,
          {
            domain: firstDomain.get(id) ?? null,
            state: workspace.paused ? 'paused' : account ? planState(account, now) : 'trial',
            plan: onTrial ? 'Free trial' : `${(account?.emailsPerMonth ?? 0).toLocaleString('en-US')} emails`,
            emailsThisMonth: row ? row.allowance - row.remaining : 0,
            emailLimit: limit,
            interested: interestedOf.get(id) ?? 0,
          },
        ];
      })
    );
  }

  /**
   * The workspaces a filter pill keeps, as a condition on their id. "On trial" is still on the free trial (no billing
   * record yet counts as one); "Payment failed" is a renewal Stripe is retrying.
   */
  async filterFor(filter: WorkspaceFilter | undefined): Promise<Prisma.WorkspaceWhereInput> {
    if (filter === 'trial') return { id: { notIn: await this.workspaceIds({ status: { not: 'trial' } }) } };
    if (filter === 'payment') return { id: { in: await this.workspaceIds({ status: 'past_due' }) } };
    return {};
  }

  /** The numbers on the pills, each counted inside the same search as the list: every workspace, on trial, payment failed. */
  async counts(search: Prisma.WorkspaceWhereInput): Promise<Record<'all' | WorkspaceFilter, number>> {
    const countWhere = async (filter: WorkspaceFilter | undefined) =>
      this.db.workspace.count({ where: { AND: [search, await this.filterFor(filter)] } });
    const [all, trial, payment] = await Promise.all([
      countWhere(undefined),
      countWhere('trial'),
      countWhere('payment'),
    ]);
    return { all, trial, payment };
  }

  private async workspaceIds(where: Prisma.BillingAccountWhereInput): Promise<string[]> {
    const rows = await acrossWorkspaces('admin customers list filters', () =>
      this.db.billingAccount.findMany({ where, select: { workspaceId: true } })
    );
    return rows.map((row) => row.workspaceId);
  }
}
