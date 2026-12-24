import { diceFor } from '../shared/dice.js';
import {
  PAIR_DEFAULT_MIX,
  PAIR_INBOUND_MAX,
  PAIR_INBOUND_MIN,
  PAIR_INBOUND_PER_SEND,
  PAIR_MAX_PER_WEEK,
} from '../shared/pattern-limits.js';

// Who a sending inbox emails today, and with which conversation (docs/warmup-patterns.md, Pairing rules). Each seed
// at most once a day (warmup.md §2) and the same pair at most twice a week, seeds mixed by provider like the
// customer's leads, older seeds preferred so a new inbox mostly talks to established ones. Pure and repeatable.

export type Provider = keyof typeof PAIR_DEFAULT_MIX;

export type SeedCandidate = {
  id: string;
  provider: Provider;
  // Days since the seed started; established seeds carry more trust.
  ageDays: number;
  // Emails this sender sent this seed today and in the last 7 days.
  sentToday: number;
  sentThisWeek: number;
  // Warm-up emails the seed receives today from every sender, and the most it may (seedInboundLimit).
  receivedToday: number;
  inboundLimit: number;
  // False when the seed's own mail lands in spam too often (seedIsHealthy): it is not used.
  healthy: boolean;
};

export type PairInput = {
  senderId: string;
  dayKey: string;
  count: number;
  seeds: SeedCandidate[];
  mix?: Partial<Record<Provider, number>>;
};

const AGE_WEIGHT_DAYS = 30;
const AGE_WEIGHT_MAX = 2;

/** Up to `count` seeds for today, never the same one twice. */
export function pickSeeds(input: PairInput): string[] {
  const mix = { ...PAIR_DEFAULT_MIX, ...input.mix };
  const roll = diceFor(`${input.senderId}:pair:${input.dayKey}`);
  const pool = input.seeds
    .filter(
      (seed) =>
        seed.id !== input.senderId &&
        seed.sentToday === 0 &&
        seed.sentThisWeek < PAIR_MAX_PER_WEEK &&
        seed.receivedToday < seed.inboundLimit &&
        seed.healthy
    )
    .map((seed) => ({ id: seed.id, weight: (mix[seed.provider] ?? 0) * ageWeight(seed.ageDays) }))
    .filter((seed) => seed.weight > 0);
  const picked: string[] = [];
  while (picked.length < input.count && pool.length) {
    const total = pool.reduce((sum, seed) => sum + seed.weight, 0);
    const index = weightedIndex(pool, roll() * total);
    const [chosen] = pool.splice(index, 1);
    if (chosen) picked.push(chosen.id);
  }
  return picked;
}

/** How many warm-up emails a seed may receive in a day: twice what it sends a day on average, 10 to 60. */
export function seedInboundLimit(averageDailySends: number): number {
  return Math.min(PAIR_INBOUND_MAX, Math.max(PAIR_INBOUND_MIN, Math.round(averageDailySends * PAIR_INBOUND_PER_SEND)));
}

export type LibraryEntry = { id: string; usedCount: number };

export type ConversationPick = {
  candidates: LibraryEntry[];
  // When each thread was last seen in the repeat window, as sender or receiver, by the sending inbox and by the seed.
  seenBySender: ReadonlyMap<string, number>;
  seenBySeed: ReadonlyMap<string, number>;
  // Already picked for this sender today: never twice in one day.
  pickedToday: ReadonlySet<string>;
  key: string;
};

/**
 * A thread neither mailbox has seen in the repeat window, least used first. When every thread was seen,
 * the one seen longest ago, rather than none: a soft rule, so a small library never stops warm-up.
 */
export function pickConversation(input: ConversationPick): string | null {
  const open = input.candidates.filter((c) => !input.pickedToday.has(c.id));
  if (!open.length) return null;
  const lastSeen = (id: string) => Math.max(input.seenBySender.get(id) ?? 0, input.seenBySeed.get(id) ?? 0);
  const fresh = open.filter((c) => lastSeen(c.id) === 0);
  const pool = fresh.length ? fresh : oldestSeen(open, lastSeen);
  const least = Math.min(...pool.map((c) => c.usedCount));
  const tied = pool.filter((c) => c.usedCount === least);
  return tied[Math.floor(diceFor(input.key)() * tied.length)]?.id ?? null;
}

function oldestSeen(entries: LibraryEntry[], lastSeen: (id: string) => number): LibraryEntry[] {
  const oldest = Math.min(...entries.map((c) => lastSeen(c.id)));
  return entries.filter((c) => lastSeen(c.id) === oldest);
}

/** The position whose share of the total weight contains `point`. */
function weightedIndex(pool: { weight: number }[], point: number): number {
  let left = point;
  for (const [index, seed] of pool.entries()) {
    left -= seed.weight;
    if (left < 0) return index;
  }
  return pool.length - 1;
}

function ageWeight(ageDays: number): number {
  return Math.min(AGE_WEIGHT_MAX, 1 + ageDays / AGE_WEIGHT_DAYS);
}
