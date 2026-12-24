import { DB, type Db, Prisma } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';

// The admin Customers list (leadoko-admin.html, Workspaces): for each workspace on the page, its website, whether it
// is paused and people interested, and the counts on the filter pills. Read only: nothing is written.

export type WorkspaceFilter = 'paused';

export type WorkspaceFacts = {
  domain: string | null;
  state: 'active' | 'paused';
  interested: number;
};

@Injectable()
export class AdminWorkspaceFactsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** One page's facts, a fixed number of queries whatever the page size. */
  async forPage(workspaces: { id: string; paused: boolean }[]) {
    const ids = workspaces.map((workspace) => workspace.id);
    const [domains, interested] = await acrossWorkspaces('admin customers list facts', () =>
      Promise.all([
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
    const firstDomain = new Map<string, string>();
    for (const domain of domains)
      if (!firstDomain.has(domain.workspaceId)) firstDomain.set(domain.workspaceId, domain.name);
    const interestedOf = new Map(interested.map((row) => [row.workspaceId, row._count._all]));

    return new Map(
      workspaces.map((workspace): [string, WorkspaceFacts] => [
        workspace.id,
        {
          domain: firstDomain.get(workspace.id) ?? null,
          state: workspace.paused ? 'paused' : 'active',
          interested: interestedOf.get(workspace.id) ?? 0,
        },
      ])
    );
  }

  /** The workspaces a filter pill keeps, as a condition on the workspace. */
  filterFor(filter: WorkspaceFilter | undefined): Prisma.WorkspaceWhereInput {
    return filter === 'paused' ? { NOT: { pause: { equals: Prisma.AnyNull } } } : {};
  }

  /** The numbers on the pills, each counted inside the same search as the list: every workspace, and paused ones. */
  async counts(search: Prisma.WorkspaceWhereInput): Promise<Record<'all' | WorkspaceFilter, number>> {
    const countWhere = (filter: WorkspaceFilter | undefined) =>
      this.db.workspace.count({ where: { AND: [search, this.filterFor(filter)] } });
    const [all, paused] = await Promise.all([countWhere(undefined), countWhere('paused')]);
    return { all, paused };
  }
}
