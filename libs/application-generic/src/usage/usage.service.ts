import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { UsageOp, UsageProvider } from './usage-ledger.schema.js';

export type UsageRecord = {
  provider: UsageProvider;
  op: UsageOp;
  workspaceId?: string;
  briefId?: string;
  costMicroUsd: number;
  cached?: boolean;
  result: string;
  inputTokens?: number;
  outputTokens?: number;
};

/** The one writer of usage_ledger. Every provider client calls it for every paid call, cached ones included. */
@Injectable()
export class UsageService {
  private readonly logger = new Logger(UsageService.name);

  constructor(@Inject(DB) private readonly db: Db) {}

  /** Never throws: a lost ledger row is logged, but it must not fail the lookup that already happened. */
  async record(entry: UsageRecord): Promise<void> {
    const { workspaceId, ...rest } = entry;
    try {
      await this.db.usageEntry.create({
        data: { ...rest, billedWorkspaceId: workspaceId, cached: entry.cached ?? false, at: new Date() },
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown';
      this.logger.error({ provider: entry.provider, op: entry.op, reason }, 'Usage ledger row not written');
    }
  }

  /** Spend since a moment, per provider, for the admin balance view. */
  async spendSince(since: Date): Promise<Record<UsageProvider, number>> {
    const rows = await this.db.usageEntry.groupBy({
      by: ['provider'],
      where: { at: { gte: since }, cached: false },
      _sum: { costMicroUsd: true },
    });
    const spend: Record<UsageProvider, number> = { hunter: 0, millionverifier: 0, claude: 0 };
    // Rows left by a provider we no longer use are not part of the balance view.
    for (const row of rows) {
      if (row.provider in spend) spend[row.provider as UsageProvider] = row._sum.costMicroUsd ?? 0;
    }
    return spend;
  }
}
