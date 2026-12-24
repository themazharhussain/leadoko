import { isBankHoliday } from '../shared/bank-holidays.js';
import { localDay } from '../shared/local-time.js';
import { type BrakeInput, type Brakes, brakesFor, rampGrowsToday } from './brakes.js';
import { type LibraryEntry, type Provider, pickConversation, pickSeeds, type SeedCandidate } from './pairing.js';
import { placementTestTarget } from './placement-test.js';
import { dayOff, mailboxProfile } from './profile.js';
import { dailyTarget } from './ramp.js';
import { planSendTimes } from './schedule.js';

// One client inbox's warm-up for one local day (docs/warmup-patterns.md): its profile, brakes, own ramp, pairing and
// send times together. Pure, so the whole decision is tested without a database; the planner service only loads and
// stores.

export type DayPlanInput = {
  mailboxId: string;
  now: Date;
  timeZone: string;
  rampDays: number;
  health: Omit<BrakeInput, 'now'>;
  sendingCampaigns: boolean;
  // Running its placement test (placement-test.ts): a fixed burst a day, judged at the end rather than braked.
  testing?: boolean;
  // The workspace's share of seeds by provider (provider-split.ts); absent means the default mix.
  providerMix?: Record<Provider, number>;
  seeds: SeedCandidate[];
  conversations: LibraryEntry[];
  // When each thread was last seen in the repeat window by this inbox, and by each seed (docs/warmup-patterns.md).
  seenBySender: ReadonlyMap<string, number>;
  seenBySeed: ReadonlyMap<string, ReadonlyMap<string, number>>;
};

export type PlannedSend = { seedId: string; conversationId: string; at: Date };

export type DayPlan =
  | {
      status: 'skipped';
      dayKey: string;
      reason: 'day_off' | 'paused' | 'no_seeds' | 'no_conversations';
      brakes?: Brakes;
    }
  | { status: 'planned'; dayKey: string; target: number; rampGrows: boolean; brakes: Brakes; sends: PlannedSend[] };

const NOTHING_SEEN: ReadonlyMap<string, number> = new Map();
const NORMAL_BRAKES: Brakes = {
  state: 'normal',
  band: 'healthy',
  inboxRate: null,
  spamRate: null,
  bounceRate: null,
  coldFactor: 1,
  spacingFactor: 1,
  recovery: false,
};

export function planDay(input: DayPlanInput): DayPlan {
  const day = localDay(input.now, input.timeZone);
  const profile = mailboxProfile(input.mailboxId);
  if (dayOff(input.mailboxId, profile, day, isBankHoliday(day.key, input.timeZone))) {
    return { status: 'skipped', dayKey: day.key, reason: 'day_off' };
  }
  // A placement test measures the inbox as it is; the brakes would halve a damaged inbox's burst and hide the answer.
  const brakes = input.testing ? NORMAL_BRAKES : brakesFor({ ...input.health, now: input.now });
  if (brakes.state === 'paused') return { status: 'skipped', dayKey: day.key, reason: 'paused', brakes };

  const free = input.seeds.filter(
    (seed) => seed.healthy && seed.sentToday === 0 && seed.receivedToday < seed.inboundLimit
  );
  // Recovery mode (seeds helping more) no longer halves the target on its own: the brakes decide the volume.
  const slowed = brakes.state === 'slow';
  const target = input.testing
    ? placementTestTarget(free.length)
    : dailyTarget({
        mailboxId: input.mailboxId,
        day,
        rampDays: input.rampDays,
        slowed,
        sendingCampaigns: input.sendingCampaigns,
        seedsAvailable: free.length,
      });
  const seedIds = pickSeeds({
    senderId: input.mailboxId,
    dayKey: day.key,
    count: target,
    seeds: input.seeds,
    mix: input.providerMix,
  });
  if (!seedIds.length) return { status: 'skipped', dayKey: day.key, reason: 'no_seeds', brakes };

  const pickedToday = new Set<string>();
  const pairs: { seedId: string; conversationId: string }[] = [];
  for (const seedId of seedIds) {
    const conversationId = pickConversation({
      candidates: input.conversations,
      seenBySender: input.seenBySender,
      seenBySeed: input.seenBySeed.get(seedId) ?? NOTHING_SEEN,
      pickedToday,
      key: `${input.mailboxId}:${day.key}:${seedId}`,
    });
    if (!conversationId) break;
    pickedToday.add(conversationId);
    pairs.push({ seedId, conversationId });
  }
  if (!pairs.length) return { status: 'skipped', dayKey: day.key, reason: 'no_conversations', brakes };

  const times = planSendTimes({
    mailboxId: input.mailboxId,
    dayKey: day.key,
    timeZone: input.timeZone,
    profile,
    count: pairs.length,
    notBefore: input.now,
    busy: [],
    spacingFactor: brakes.spacingFactor,
  });
  const sends = pairs.slice(0, times.length).map((pair, i) => ({ ...pair, at: times[i] ?? input.now }));
  return { status: 'planned', dayKey: day.key, target, rampGrows: rampGrowsToday(brakes), brakes, sends };
}
