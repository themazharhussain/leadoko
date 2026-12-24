import type { MailboxStatus } from '../../mailboxes/mailbox.schema.js';
import { BRAKE_READY_INBOX_RATE, READY_MIN_WARMUP_DAYS } from '../shared/pattern-limits.js';
import type { HealthBand } from './brakes.js';

// When a warming inbox becomes ready to send cold email, and when a ready one goes back to warming
// (docs/warmup-patterns.md, Readiness and cold sending). Ready takes real evidence (changed 19 Nov 2026, reversing the
// 5 Nov "no fixed wait"): the domain's records pass, the ramp has run its days, and 85%+ of warm-up mail is measured
// landing in the inbox. "Too little mail to judge" is not evidence, so it never promotes. Pure: the planner stores the
// answer after each day's plan.

export type ReadinessInput = {
  status: MailboxStatus;
  // Over 7 days, mail that never arrived counted against; null with too little mail to judge.
  inboxRate7d: number | null;
  band: HealthBand;
  // The sending domain's MX, SPF and DMARC all pass its latest check (docs/connect.md).
  dnsPassing: boolean;
  // Days of warm-up ramp run so far (warmup.day); a placement head start counts here.
  warmupDay: number;
};

// A throttled, quarantined or blocked mailbox is not trusted with cold email, whatever its records and rate.
const BANDS_IN_GOOD_STANDING: readonly HealthBand[] = ['healthy', 'watch'];

/**
 * Promote to ready only on real evidence: records pass, the ramp has run its minimum days, and a measured 85%+ landed.
 * A null rate (too little mail to judge) is not evidence and never promotes.
 */
export function isReady(dnsPassing: boolean, inboxRate: number | null, warmupDay: number): boolean {
  return dnsPassing && warmupDay >= READY_MIN_WARMUP_DAYS && inboxRate !== null && inboxRate >= BRAKE_READY_INBOX_RATE;
}

/**
 * The status the inbox should have after today's plan, or null when it stays as it is. Only warming and ready move:
 * an inbox that is paused, testing or waiting to start is someone else's decision. Promotion needs real evidence
 * (isReady); demotion happens only on BAD evidence (records fail, a measured rate below the line, a bad band), never
 * merely because the sample thinned — a mailbox that earned ready keeps it while nothing proves it unhealthy.
 */
export function nextStatus(input: ReadinessInput): 'ready' | 'warming' | null {
  if (input.status !== 'warming' && input.status !== 'ready') return null;
  const bandGood = BANDS_IN_GOOD_STANDING.includes(input.band);

  if (input.status === 'warming') {
    return isReady(input.dnsPassing, input.inboxRate7d, input.warmupDay) && bandGood ? 'ready' : null;
  }

  // status === 'ready': demote only on proof it is unhealthy, so a quiet ready mailbox is not bounced for low volume.
  const stillHealthy =
    input.dnsPassing && bandGood && (input.inboxRate7d === null || input.inboxRate7d >= BRAKE_READY_INBOX_RATE);
  return stillHealthy ? null : 'warming';
}
