import type { MailboxStatus } from '../mailboxes/mailbox.schema.js';
import { dnsGateClosed, type HealthBand } from '../warmup/plan/brakes.js';
import {
  COLD_DAILY_LIMIT,
  COLD_DAILY_LIMIT_MATURE,
  COLD_MATURE_DAYS,
  COLD_RAMP_START,
  COLD_RAMP_STEP,
} from './limits.js';

// What a mailbox may do for campaigns (warmup.md §6; docs/warmup-patterns.md, Readiness and cold sending): whether it
// may send cold email at all, how many a day, and how many new people it may start on. Pure rules for the campaign
// sender once built; ColdLimitsService reads the mailbox and answers them.

export type ColdSender = {
  status: MailboxStatus;
  band: HealthBand;
  // SPF or DMARC on the sending domain failing since this moment (docs/connect.md, DNS gate).
  dnsFailingSince?: Date;
};

export type ColdRefusal = 'not_ready' | 'health_band' | 'dns_broken';

// Bands that still send cold email, at the band's coldFactor (watch 70%, throttled 50%). A throttled mailbox is
// also no longer ready (readiness.ts), so in practice only healthy and watch reach the sender.
const BANDS_THAT_SEND: readonly HealthBand[] = ['healthy', 'watch', 'throttled'];

const DAY_MS = 86_400_000;

/** Only a ready mailbox in good standing on a domain whose records pass sends cold email. */
export function canSendCold(mailbox: ColdSender, now: Date): { ok: true } | { ok: false; reason: ColdRefusal } {
  if (mailbox.status !== 'ready') return { ok: false, reason: 'not_ready' };
  if (!BANDS_THAT_SEND.includes(mailbox.band)) return { ok: false, reason: 'health_band' };
  if (dnsGateClosed(mailbox.dnsFailingSince, now)) return { ok: false, reason: 'dns_broken' };
  return { ok: true };
}

export type MaturityInput = {
  // When the mailbox last became ready (warmup.readyAt); undefined while it never was.
  readyAt?: Date;
  // Health events since readyAt whose band was throttled, quarantined or blocked.
  badBandEvents: number;
  now: Date;
};

/** Mature: ready for 3 months without a throttled, quarantined or blocked band in that time. */
export function isMature(input: MaturityInput): boolean {
  if (!input.readyAt) return false;
  const readyFor = input.now.getTime() - input.readyAt.getTime();
  return readyFor >= COLD_MATURE_DAYS * DAY_MS && input.badBandEvents === 0;
}

/**
 * Cold emails a day: 5 on the first ready day, 5 more each day after, up to 30 (40 once mature). A mailbox that dips
 * back to warming starts the climb again when it is ready again, because readyAt moves.
 */
export function coldDailyLimit(input: MaturityInput): number {
  const ceiling = isMature(input) ? COLD_DAILY_LIMIT_MATURE : COLD_DAILY_LIMIT;
  const daysReady = input.readyAt ? Math.floor((input.now.getTime() - input.readyAt.getTime()) / DAY_MS) : 0;
  return Math.min(ceiling, COLD_RAMP_START + COLD_RAMP_STEP * Math.max(0, daysReady));
}

export type SendLimitInput = {
  // The cold limit for this mailbox (coldDailyLimit).
  coldLimit: number;
  // The health brakes' cut on cold sending: 1, 0.7, 0.5 or 0 (mailboxes.health.coldFactor).
  coldFactor: number;
  // The mailbox's own safe daily limit (mailboxes.dailyLimit); 0 means none was set.
  mailboxDailyLimit: number;
};

/** Cold emails today: the lower of the cold ramp (after the brakes) and the mailbox's own limit, never below 0. */
export function dailySendLimit(input: SendLimitInput): number {
  const ramp = Math.floor(input.coldLimit * input.coldFactor);
  const own = input.mailboxDailyLimit > 0 ? input.mailboxDailyLimit : Number.POSITIVE_INFINITY;
  return Math.max(0, Math.min(ramp, own));
}

/**
 * New people a mailbox starts on in a day so that their follow-ups fit under the same limit later: the limit shared
 * between the intro and its follow-ups, rounded down. Under 1 + follow-ups the mailbox cannot carry one whole
 * sequence a day, so it starts nobody new and only sends the follow-ups it already owes.
 */
export function newContactsPerDay(dailyLimit: number, followUps: number): number {
  const steps = 1 + Math.max(0, Math.floor(followUps));
  return Math.max(0, Math.floor(dailyLimit / steps));
}
