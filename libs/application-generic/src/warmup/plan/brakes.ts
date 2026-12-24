import type { HEALTH_REASONS } from '../../health/health-event.schema.js';
import {
  BRAKE_BLOCK_DAYS,
  BRAKE_BOUNCE_BLOCK_RATE,
  BRAKE_BOUNCE_MIN_SAMPLE,
  BRAKE_BOUNCE_QUARANTINE_RATE,
  BRAKE_DNS_GRACE_HOURS,
  BRAKE_MIN_SAMPLE,
  BRAKE_QUARANTINE_DAYS,
  BRAKE_REST_HOURS,
  BRAKE_SPAM_EXIT_FACTOR,
  BRAKE_SPAM_THROTTLE_RATE,
  BRAKE_SPAM_WATCH_RATE,
  BRAKE_THROTTLE_SPACING,
  COLD_THROTTLED_FACTOR,
  COLD_WATCH_FACTOR,
} from '../shared/pattern-limits.js';

// The health brakes (docs/warmup-patterns.md, Health): from where a mailbox's warm-up mail landed over 7 days, its
// bounces over 30 days, its sending domain and its last standing, decide what warm-up does today (carry on, slow down
// or pause), what cold sending may do later, and how much the seeds help. Pure, so every band is tested directly.

// missing: sent but never seen by the receiving inbox (docs/warmup-patterns.md, Delivery); it counts against the sender.
export type Landings = { inbox: number; tab: number; spam: number; missing?: number };

// Emails sent from the mailbox over 30 days (warm-up and campaigns alike) and how many of them bounced.
export type Bounces = { sent: number; bounced: number };

// Five bands: healthy and watch keep warm-up at full volume; throttled halves it; quarantined and blocked take
// the mailbox out of the pool until the hold ends.
export const HEALTH_BANDS = ['healthy', 'watch', 'throttled', 'quarantined', 'blocked'] as const;
export type HealthBand = (typeof HEALTH_BANDS)[number];

export type HealthReason = (typeof HEALTH_REASONS)[number];

// What the mailbox record says from the last evaluation, so a band lifts with hysteresis and a hold runs its term.
export type PriorHealth = { band?: HealthBand; heldUntil?: Date; restUntil?: Date };

export type BrakeInput = {
  landings7d: Landings;
  bounces30d?: Bounces;
  prior?: PriorHealth;
  // SPF or DMARC on the sending domain failing since this moment (docs/connect.md, DNS gate).
  dnsFailingSince?: Date;
  // Bounces over 30 days whose text says the receiver refused the sender's reputation (libs/application-generic/src/reading/bounce-cause.ts).
  // Told to the owner, never a brake of its own: the bounce quarantine already acts on the count.
  reputationBlocks30d?: number;
  // A placement test found the inbox damaged (placement-test.ts): seeds help more until then, whatever the bands say.
  recoveryUntil?: Date;
  now: Date;
};

export type BrakeState = 'normal' | 'slow' | 'paused';

export type Brakes = {
  // What warm-up does today.
  state: BrakeState;
  band: HealthBand;
  // Shares over 7 days, or null with too little mail to judge: inbox (or a tab) of everything sent, spam of what was
  // delivered. Bounce share of what was sent over 30 days, null under 100 sent.
  inboxRate: number | null;
  spamRate: number | null;
  bounceRate: number | null;
  reason?: HealthReason;
  // Some recent bounce named a blocklist or the sender's reputation, so the owner is told to check the domain by hand.
  reputationBlocked?: boolean;
  // A quarantine or block runs until then; after it, half volume until restUntil.
  heldUntil?: Date;
  restUntil?: Date;
  // For cold sending, once built: multiply the mailbox's daily campaign sends by this (0 while paused).
  coldFactor: number;
  // Warm-up gaps between emails are multiplied by this.
  spacingFactor: number;
  // Seeds rescue, mark important and reply more often (warmup.md §4 "recovery mode").
  recovery: boolean;
};

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export function brakesFor(input: BrakeInput): Brakes {
  const { inbox, tab, spam, missing = 0 } = input.landings7d;
  const total = inbox + tab + spam + missing;
  const delivered = inbox + tab + spam;
  const inboxRate = total >= BRAKE_MIN_SAMPLE ? (inbox + tab) / total : null;
  const spamRate = delivered >= BRAKE_MIN_SAMPLE ? spam / delivered : null;
  const bounces = input.bounces30d;
  const bounceRate = bounces && bounces.sent >= BRAKE_BOUNCE_MIN_SAMPLE ? bounces.bounced / bounces.sent : null;
  const ladder = ladderFor(spamRate, bounceRate, input.prior ?? {}, input.now);
  const rates = { inboxRate, spamRate, bounceRate, reputationBlocked: (input.reputationBlocks30d ?? 0) > 0 };

  // A gate on the domain pauses the mailbox whatever its own band, and lifts the moment the domain is clear.
  if (dnsGateClosed(input.dnsFailingSince, input.now)) {
    return { ...rates, ...ladder, ...PAUSED, reason: 'dns_broken' };
  }
  const recovery = Boolean(input.recoveryUntil && input.recoveryUntil > input.now);
  switch (ladder.band) {
    case 'quarantined':
    case 'blocked':
      return { ...rates, ...ladder, ...PAUSED };
    case 'throttled':
      return {
        ...rates,
        ...ladder,
        state: 'slow',
        coldFactor: COLD_THROTTLED_FACTOR,
        spacingFactor: BRAKE_THROTTLE_SPACING,
        recovery: true,
      };
    case 'watch':
      return { ...rates, ...ladder, state: 'normal', coldFactor: COLD_WATCH_FACTOR, spacingFactor: 1, recovery: true };
    default:
      return { ...rates, ...ladder, state: 'normal', coldFactor: 1, spacingFactor: 1, recovery };
  }
}

const PAUSED = { state: 'paused', coldFactor: 0, spacingFactor: 1, recovery: false } as const;

/**
 * The DNS gate (docs/connect.md): a sending domain whose SPF or DMARC has failed for the grace period stops every
 * send from it, warm-up and cold alike. Shared by warm-up and cold sending.
 */
export function dnsGateClosed(dnsFailingSince: Date | undefined, now: Date): boolean {
  return !!dnsFailingSince && now.getTime() - dnsFailingSince.getTime() >= BRAKE_DNS_GRACE_HOURS * HOUR_MS;
}

type Ladder = { band: HealthBand; reason?: HealthReason; heldUntil?: Date; restUntil?: Date };

/** Bounces first (the only thing that takes a mailbox out of the pool), then the spam-placement bands. */
function ladderFor(spamRate: number | null, bounceRate: number | null, prior: PriorHealth, now: Date): Ladder {
  const held = prior.band === 'quarantined' || prior.band === 'blocked';
  // A hold runs its full term even if the numbers improve: the bounces that caused it are still inside the window.
  if (held && prior.heldUntil && prior.heldUntil > now) {
    return {
      band: prior.band === 'blocked' ? 'blocked' : 'quarantined',
      heldUntil: prior.heldUntil,
      reason: 'bounces_high',
    };
  }
  if (bounceRate !== null && bounceRate >= BRAKE_BOUNCE_BLOCK_RATE) {
    return { band: 'blocked', heldUntil: after(now, BRAKE_BLOCK_DAYS * DAY_MS), reason: 'bounces_high' };
  }
  if (bounceRate !== null && bounceRate >= BRAKE_BOUNCE_QUARANTINE_RATE) {
    return { band: 'quarantined', heldUntil: after(now, BRAKE_QUARANTINE_DAYS * DAY_MS), reason: 'bounces_high' };
  }
  // A hold that has just ended: 72 hours at half volume before the mailbox is trusted again.
  const restUntil = held && prior.heldUntil ? after(prior.heldUntil, BRAKE_REST_HOURS * HOUR_MS) : prior.restUntil;
  if (restUntil && restUntil > now) return { band: 'throttled', restUntil, reason: 'bounces_high' };

  if (spamRate !== null) {
    const stayThrottled = prior.band === 'throttled' && spamRate >= BRAKE_SPAM_THROTTLE_RATE * BRAKE_SPAM_EXIT_FACTOR;
    if (spamRate >= BRAKE_SPAM_THROTTLE_RATE || stayThrottled) return { band: 'throttled', reason: 'spam_landing' };
    const watched = prior.band === 'watch' || prior.band === 'throttled';
    const stayWatched = watched && spamRate >= BRAKE_SPAM_WATCH_RATE * BRAKE_SPAM_EXIT_FACTOR;
    if (spamRate >= BRAKE_SPAM_WATCH_RATE || stayWatched) return { band: 'watch', reason: 'spam_landing' };
  }
  return { band: 'healthy' };
}

function after(from: Date, ms: number): Date {
  return new Date(from.getTime() + ms);
}

/** Whether the ramp may grow today: not while throttled, so the volume does not jump when the throttle lifts. */
export function rampGrowsToday(brakes: Brakes): boolean {
  return brakes.state === 'normal';
}
