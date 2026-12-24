import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { HunterClient } from '../providers/hunter/hunter.client.js';
import { MillionVerifierClient } from '../providers/millionverifier/millionverifier.client.js';
import { USAGE_PROVIDERS, type UsageProvider } from '../usage/usage-ledger.schema.js';

// The admin Credits tab (docs/admin.md): what each paid provider has left, read live from the provider, and what we
// used this calendar month, from our own usage_ledger. Anthropic has no balance to ask for, so Claude shows use only.

export type ProviderCredits = {
  provider: UsageProvider;
  // Calls that cost money this month, and lookups the shared cache answered for free.
  paidCalls: number;
  cachedCalls: number;
  costMicroUsd: number;
  // From the provider itself; null when it has no balance to read (Claude) or could not be asked.
  balance: {
    left: number;
    total: number | null;
    used: number | null;
    resetsAt: string | null;
    plan: string | null;
  } | null;
  // Why there is no balance: no API key set, the provider did not answer, or it has none to give (Claude).
  balanceMissing: 'not_set_up' | 'unavailable' | 'not_offered' | null;
};

type MonthTotal = { provider: UsageProvider; paid: number; cached: number; cost: number };

@Injectable()
export class AdminCreditsService {
  private readonly logger = new Logger(AdminCreditsService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly hunter: HunterClient,
    private readonly verifier: MillionVerifierClient,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  async credits(now = new Date()): Promise<{ monthStart: Date; providers: ProviderCredits[] }> {
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [totals, hunter, verifier] = await Promise.all([
      this.monthTotals(monthStart),
      this.hunterBalance(),
      this.verifierBalance(),
    ]);
    const byProvider = new Map(totals.map((total) => [total.provider, total]));
    const balances: Record<UsageProvider, Pick<ProviderCredits, 'balance' | 'balanceMissing'>> = {
      hunter,
      millionverifier: verifier,
      claude: { balance: null, balanceMissing: 'not_offered' },
      // The wallet is money, not a count of credits, so it gets its own view.
      zapmail: { balance: null, balanceMissing: this.config.ZAPMAIL_API_KEY ? 'unavailable' : 'not_set_up' },
    };
    return {
      monthStart,
      providers: USAGE_PROVIDERS.map((provider) => ({
        provider,
        paidCalls: byProvider.get(provider)?.paid ?? 0,
        cachedCalls: byProvider.get(provider)?.cached ?? 0,
        costMicroUsd: byProvider.get(provider)?.cost ?? 0,
        ...balances[provider],
      })),
    };
  }

  private async monthTotals(monthStart: Date): Promise<MonthTotal[]> {
    const rows = await this.db.usageEntry.groupBy({
      by: ['provider', 'cached'],
      where: { at: { gte: monthStart } },
      _count: { _all: true },
      _sum: { costMicroUsd: true },
    });
    const totals = new Map<string, MonthTotal>();
    for (const row of rows) {
      const total = totals.get(row.provider) ?? {
        provider: row.provider as UsageProvider,
        paid: 0,
        cached: 0,
        cost: 0,
      };
      if (row.cached) total.cached += row._count._all;
      else total.paid += row._count._all;
      total.cost += row._sum.costMicroUsd ?? 0;
      totals.set(row.provider, total);
    }
    return [...totals.values()];
  }

  private async hunterBalance(): Promise<Pick<ProviderCredits, 'balance' | 'balanceMissing'>> {
    if (!this.config.HUNTER_API_KEY) return { balance: null, balanceMissing: 'not_set_up' };
    try {
      const account = await this.hunter.balance();
      return {
        balance: {
          left: account.remaining,
          total: account.available,
          used: account.used,
          resetsAt: account.resetDate ?? null,
          plan: account.plan ?? null,
        },
        balanceMissing: null,
      };
    } catch (error) {
      this.logger.warn({ err: error }, 'Hunter balance could not be read');
      return { balance: null, balanceMissing: 'unavailable' };
    }
  }

  private async verifierBalance(): Promise<Pick<ProviderCredits, 'balance' | 'balanceMissing'>> {
    if (!this.config.MILLIONVERIFIER_API_KEY) return { balance: null, balanceMissing: 'not_set_up' };
    try {
      const left = await this.verifier.credits();
      return { balance: { left, total: null, used: null, resetsAt: null, plan: null }, balanceMissing: null };
    } catch (error) {
      this.logger.warn({ err: error }, 'MillionVerifier balance could not be read');
      return { balance: null, balanceMissing: 'unavailable' };
    }
  }
}
