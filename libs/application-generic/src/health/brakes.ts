import {
  BRAKE_BLOCK_DAYS,
  BRAKE_BOUNCE_BLOCK_RATE,
  BRAKE_BOUNCE_MIN_SAMPLE,
  BRAKE_BOUNCE_QUARANTINE_RATE,
  BRAKE_DNS_GRACE_HOURS,
  BRAKE_QUARANTINE_DAYS,
  BRAKE_REST_HOURS,
  COLD_THROTTLED_FACTOR,
} from './brake-limits.js';
import type { HEALTH_REASONS } from './health-event.schema.js';

// The health brakes (docs/outreach.md, Health): from a mailbox's bounces over 30 days, its sending domain and its last
// standing, decide what sending may do today (carry on, slow down or pause). Pure, so every band is tested directly.

// Emails sent from the mailbox over 30 days and how many of them bounced.
export type Bounces = { sent: number; bounced: number };

// Four bands: healthy sends at full volume; throttled halves it; quarantined and blocked stop sending until the hold ends.
export const HEALTH_BANDS = ['healthy', 'throttled', 'quarantined', 'blocked'] as const;
export type HealthBand = (typeof HEALTH_BANDS)[number];

export type HealthReason = (typeof HEALTH_REASONS)[number];

// What the mailbox record says from the last evaluation, so a hold runs its term and a rest follows it.
export type PriorHealth = { band?: HealthBand; heldUntil?: Date; restUntil?: Date };

export type BrakeInput = {
  bounces30d?: Bounces;
  prior?: PriorHealth;
  // SPF or DMARC on the sending domain failing since this moment (docs/connect.md, DNS gate).
  dnsFailingSince?: Date;
  // Bounces over 30 days whose text says the receiver refused the sender's reputation (libs/application-generic/src/reading/bounce-cause.ts).
  // Told to the owner, never a brake of its own: the bounce quarantine already acts on the count.
  reputationBlocks30d?: number;
  now: Date;
};

export type BrakeState = 'normal' | 'slow' | 'paused';

export type Brakes = {
  // What sending does today.
  state: BrakeState;
  band: HealthBand;
  // Bounce share of what was sent over 30 days, null under 100 sent.
  bounceRate: number | null;
  reason?: HealthReason;
  // Some recent bounce named a blocklist or the sender's reputation, so the owner is told to check the domain by hand.
  reputationBlocked?: boolean;
  // A quarantine or block runs until then; after it, half volume until restUntil.
  heldUntil?: Date;
  restUntil?: Date;
  // Multiply the mailbox's daily campaign sends by this (0 while paused).
  coldFactor: number;
};

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export function brakesFor(input: BrakeInput): Brakes {
  const bounces = input.bounces30d;
  const bounceRate = bounces && bounces.sent >= BRAKE_BOUNCE_MIN_SAMPLE ? bounces.bounced / bounces.sent : null;
  const ladder = ladderFor(bounceRate, input.prior ?? {}, input.now);
  const rates = { bounceRate, reputationBlocked: (input.reputationBlocks30d ?? 0) > 0 };

  // A gate on the domain pauses the mailbox whatever its own band, and lifts the moment the domain is clear.
  if (dnsGateClosed(input.dnsFailingSince, input.now)) {
    return { ...rates, ...ladder, ...PAUSED, reason: 'dns_broken' };
  }
  switch (ladder.band) {
    case 'quarantined':
    case 'blocked':
      return { ...rates, ...ladder, ...PAUSED };
    case 'throttled':
      return { ...rates, ...ladder, state: 'slow', coldFactor: COLD_THROTTLED_FACTOR };
    default:
      return { ...rates, ...ladder, state: 'normal', coldFactor: 1 };
  }
}

/** The state a stored verdict amounts to: a hold or a closed DNS gate pauses sending, a throttle slows it. */
export function stateOf(health: { band: HealthBand; coldFactor: number } | null | undefined): BrakeState {
  if (!health) return 'normal';
  if (health.band === 'quarantined' || health.band === 'blocked' || health.coldFactor === 0) return 'paused';
  return health.band === 'throttled' ? 'slow' : 'normal';
}

const PAUSED = { state: 'paused', coldFactor: 0 } as const;

/**
 * The DNS gate (docs/connect.md): a sending domain whose SPF or DMARC has failed for the grace period stops every
 * send from it, and lifts the moment the records pass.
 */
export function dnsGateClosed(dnsFailingSince: Date | undefined, now: Date): boolean {
  return !!dnsFailingSince && now.getTime() - dnsFailingSince.getTime() >= BRAKE_DNS_GRACE_HOURS * HOUR_MS;
}

type Ladder = { band: HealthBand; reason?: HealthReason; heldUntil?: Date; restUntil?: Date };

function ladderFor(bounceRate: number | null, prior: PriorHealth, now: Date): Ladder {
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
  return { band: 'healthy' };
}

function after(from: Date, ms: number): Date {
  return new Date(from.getTime() + ms);
}
