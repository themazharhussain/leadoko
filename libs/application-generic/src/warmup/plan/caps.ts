import { diceFor, wholeBetween } from '../shared/dice.js';
import {
  BRAKE_MIN_SAMPLE,
  DELIVERY_MISSING_AFTER_MINUTES,
  PAIR_SEED_DAILY_NEW,
  PAIR_SEED_DAILY_RECEIVE,
  PAIR_SEED_DAILY_SEND,
  PAIR_SEED_MIN_INBOX_RATE,
  PLAN_INCOMING_SHARE,
} from '../shared/pattern-limits.js';
import { seedInboundLimit } from './pairing.js';

// Daily ceilings and health rules that keep every mailbox's warm-up traffic believable (docs/warmup-patterns.md,
// Pairing rules and Delivery). Pure, so each rule is tested without a database.

export type Landings = { inbox: number; tab: number; spam: number; missing: number };

/** A seed is used while its own mail reaches the inbox (or a tab) often enough; with too little mail, it is trusted. */
export function seedIsHealthy(landings: Landings): boolean {
  const total = landings.inbox + landings.tab + landings.spam + landings.missing;
  if (total < BRAKE_MIN_SAMPLE) return true;
  return (landings.inbox + landings.tab) / total >= PAIR_SEED_MIN_INBOX_RATE;
}

/** The most warm-up mail a seed sends in a day (replies and conversations it starts), fixed for that seed. */
export function seedDailySendCap(seedId: string): number {
  return wholeBetween(diceFor(`${seedId}:seed-send-cap`), PAIR_SEED_DAILY_SEND[0], PAIR_SEED_DAILY_SEND[1]);
}

/** The most warm-up mail a seed receives in a day, fixed for that seed (50 to 60). */
export function seedInboundCap(seedId: string): number {
  return wholeBetween(diceFor(`${seedId}:seed-receive-cap`), PAIR_SEED_DAILY_RECEIVE[0], PAIR_SEED_DAILY_RECEIVE[1]);
}

/** The most conversations a seed starts in a day, fixed for that seed (20 to 30). */
export function seedNewDailyCap(seedId: string): number {
  return wholeBetween(diceFor(`${seedId}:seed-new-cap`), PAIR_SEED_DAILY_NEW[0], PAIR_SEED_DAILY_NEW[1]);
}

/** How many conversations seeds start with this client inbox today: its own share of the day's target. */
export function incomingCount(mailboxId: string, target: number): number {
  const share =
    PLAN_INCOMING_SHARE[0] +
    diceFor(`${mailboxId}:incoming-share`)() * (PLAN_INCOMING_SHARE[1] - PLAN_INCOMING_SHARE[0]);
  return Math.round(Math.max(0, target) * share);
}

/**
 * How many conversations a client inbox starts itself today. The rest of its target is kept for answering (what seeds
 * start with it, and seeds' replies in its own threads), so an answer always has room; answers already booked for
 * today use that room first.
 */
export function ownStartsFor(mailboxId: string, target: number, repliesToday: number): number {
  return Math.max(0, target - Math.max(repliesToday, incomingCount(mailboxId, target)));
}

/** What a mailbox may receive in a day: a seed its own fixed ceiling, a client inbox twice what it sends. */
export function inboundLimitFor(mailbox: { id: string; kind: 'client' | 'seed' }, dailySends: number): number {
  return mailbox.kind === 'seed' ? seedInboundCap(mailbox.id) : seedInboundLimit(dailySends);
}

export type ReplyRoom = {
  // Warm-up emails the replying mailbox already has on the reply's day (first emails and replies alike).
  replierSendsThatDay: number;
  // Its ceiling for that day: today's warm-up target for a client inbox, seedDailySendCap for a seed.
  replierDailyCap: number;
  // Warm-up emails the receiving mailbox already gets around that day, and the most it may (inboundLimitFor).
  recipientReceives: number;
  recipientInboundLimit: number;
};

/** Why a reply may not be sent, or null when there is room on both sides. */
export function replyBlockedBy(room: ReplyRoom): 'replier_daily_limit' | 'recipient_inbound_limit' | null {
  if (room.replierSendsThatDay >= room.replierDailyCap) return 'replier_daily_limit';
  if (room.recipientReceives >= room.recipientInboundLimit) return 'recipient_inbound_limit';
  return null;
}

/** A sent warm-up email the receiving inbox has not reported this long after sending counts as not delivered. */
export function isMissing(sentAt: Date, now: Date): boolean {
  return now.getTime() - sentAt.getTime() >= DELIVERY_MISSING_AFTER_MINUTES * 60_000;
}
