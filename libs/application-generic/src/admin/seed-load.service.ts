import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';
import { receivingProvider } from '../health/receiving-provider.js';
import type { MAILBOX_PROVIDERS } from '../mailboxes/mailbox.schema.js';
import { SEED_LOAD_BUY_MORE_ABOVE } from '../warmup/shared/pattern-limits.js';
import { SEED_LOAD_WINDOW_DAYS, type SeedLoadRow, seedLoadByProvider } from './seed-load.js';

const DAY_MS = 86_400_000;

export type SeedLoad = { windowDays: number; buyMoreAbove: number; providers: SeedLoadRow[] };

/** How many warm-up emails each provider's seeds take a day (docs/admin.md, Seed load). Read only. */
@Injectable()
export class SeedLoadService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async load(now = new Date()): Promise<SeedLoad> {
    const since = new Date(now.getTime() - SEED_LOAD_WINDOW_DAYS * DAY_MS);
    const providers = await acrossWorkspaces('admin seed load', async () => {
      const seeds = await this.db.mailbox.findMany({
        where: { kind: 'seed' },
        select: { id: true, provider: true, address: true },
      });
      if (seeds.length === 0) return seedLoadByProvider([], new Map());
      const received = await this.db.warmupMessage.groupBy({
        by: ['seedMailboxId'],
        where: { seedMailboxId: { in: seeds.map((seed) => seed.id) }, sentAt: { gte: since } },
        _count: { _all: true },
      });
      return seedLoadByProvider(
        seeds.map((seed) => ({
          id: seed.id,
          provider: receivingProvider({ ...seed, provider: seed.provider as (typeof MAILBOX_PROVIDERS)[number] }),
        })),
        new Map(received.map((row) => [row.seedMailboxId, row._count._all]))
      );
    });
    return { windowDays: SEED_LOAD_WINDOW_DAYS, buyMoreAbove: SEED_LOAD_BUY_MORE_ABOVE, providers };
  }
}
