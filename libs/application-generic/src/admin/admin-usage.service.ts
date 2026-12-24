import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { USAGE_PROVIDERS, type UsageProvider } from '../usage/usage-ledger.schema.js';
import { AdminLookups } from './admin-lookups.js';

// The admin Usage page: what each workspace's own provider keys spent this calendar month, from usage_ledger.
// These are estimates from list prices and never Leadoko's bill: every workspace pays its providers directly.

const WORKSPACES_SHOWN = 100;

export type ProviderUsage = { provider: UsageProvider; paidCalls: number; cachedCalls: number; costMicroUsd: number };
export type WorkspaceUsage = {
  workspaceId: string;
  name: string;
  providers: ProviderUsage[];
  costMicroUsd: number;
};

@Injectable()
export class AdminUsageService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly lookups: AdminLookups
  ) {}

  async usage(now = new Date()): Promise<{ monthStart: Date; workspaces: WorkspaceUsage[] }> {
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const rows = await this.db.usageEntry.groupBy({
      by: ['billedWorkspaceId', 'provider', 'cached'],
      where: { at: { gte: monthStart }, billedWorkspaceId: { not: null } },
      _count: { _all: true },
      _sum: { costMicroUsd: true },
    });
    const byWorkspace = new Map<string, Map<UsageProvider, ProviderUsage>>();
    for (const row of rows) {
      if (!row.billedWorkspaceId || !(USAGE_PROVIDERS as readonly string[]).includes(row.provider)) continue;
      const provider = row.provider as UsageProvider;
      const providers = byWorkspace.get(row.billedWorkspaceId) ?? new Map<UsageProvider, ProviderUsage>();
      const entry = providers.get(provider) ?? { provider, paidCalls: 0, cachedCalls: 0, costMicroUsd: 0 };
      if (row.cached) entry.cachedCalls += row._count._all;
      else entry.paidCalls += row._count._all;
      entry.costMicroUsd += row._sum.costMicroUsd ?? 0;
      providers.set(provider, entry);
      byWorkspace.set(row.billedWorkspaceId, providers);
    }
    const ranked = [...byWorkspace.entries()]
      .map(([workspaceId, providers]) => {
        const list = USAGE_PROVIDERS.flatMap((provider) => providers.get(provider) ?? []);
        return { workspaceId, providers: list, costMicroUsd: list.reduce((sum, each) => sum + each.costMicroUsd, 0) };
      })
      .sort((a, b) => b.costMicroUsd - a.costMicroUsd)
      .slice(0, WORKSPACES_SHOWN);
    const names = await this.lookups.workspaceNames(ranked.map((each) => each.workspaceId));
    return { monthStart, workspaces: ranked.map((each) => ({ ...each, name: names.get(each.workspaceId) ?? '' })) };
  }
}
