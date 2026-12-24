import { RECEIVING_PROVIDERS, type ReceivingProvider } from '../health/receiving-provider.js';
import { SEED_LOAD_BUY_MORE_ABOVE } from '../warmup/shared/pattern-limits.js';

// How hard the seed network is working, per receiving provider (docs/admin.md, Seed load): how many seeds there are
// and how many warm-up emails each one receives a day on average. Pure: the service counts, this divides.

export const SEED_LOAD_WINDOW_DAYS = 7;

export type SeedLoadRow = {
  provider: ReceivingProvider;
  seeds: number;
  // Warm-up emails these seeds received over the window.
  received: number;
  averagePerSeedPerDay: number;
  // Over SEED_LOAD_BUY_MORE_ABOVE: the pool is near its ceiling, so a new batch of seeds is due.
  buyMore: boolean;
};

export type SeedForLoad = { id: string; provider: ReceivingProvider };

/** One row per provider, every provider listed even with no seeds, so an empty one is visible too. */
export function seedLoadByProvider(
  seeds: SeedForLoad[],
  receivedBySeed: Map<string, number>,
  days = SEED_LOAD_WINDOW_DAYS
): SeedLoadRow[] {
  return RECEIVING_PROVIDERS.map((provider) => {
    const own = seeds.filter((seed) => seed.provider === provider);
    const received = own.reduce((sum, seed) => sum + (receivedBySeed.get(seed.id) ?? 0), 0);
    const averagePerSeedPerDay = own.length ? received / own.length / days : 0;
    return {
      provider,
      seeds: own.length,
      received,
      averagePerSeedPerDay: Math.round(averagePerSeedPerDay * 10) / 10,
      buyMore: averagePerSeedPerDay > SEED_LOAD_BUY_MORE_ABOVE,
    };
  });
}
