import type { Brakes, HealthBand, HealthReason } from '../warmup/plan/brakes.js';
import type { HEALTH_EVENT_TYPES } from './health-event.schema.js';

// What changed for the customer when the brakes gave a new verdict (docs/warmup-patterns.md, Health: alerts). Pure:
// the service stores and emails what this decides.

export type HealthEventType = (typeof HEALTH_EVENT_TYPES)[number];

export type HealthStanding = { band: HealthBand; state: Brakes['state'] };

/** The stored key of a standing; a different key is a change the customer is told about. */
export function healthKey(standing: HealthStanding): string {
  return `${standing.band}:${standing.state}`;
}

/** The event a change makes, or null when the standing (by its stored key) is the same. */
export function healthEventFor(priorKey: string | undefined, next: HealthStanding): HealthEventType | null {
  if (priorKey === healthKey(next)) return null;
  // A first verdict of "healthy" is not news.
  if (priorKey === undefined && next.band === 'healthy' && next.state === 'normal') return null;
  if (next.state === 'paused') return 'paused';
  if (next.band === 'healthy') return 'recovered';
  return 'slowed';
}

// Plain words for each reason, for the email and the dashboard. No marketing, no em dashes.
const REASON_WORDS: Record<HealthReason, string> = {
  spam_landing: 'too much of its warm-up mail is landing in spam',
  inbox_rate_low: 'too little of its warm-up mail is reaching the inbox',
  bounces_high: 'too many of the emails it sent have bounced',
  blocklisted: 'its sending domain is on a blocklist',
  dns_broken: 'its sending domain has had broken SPF or DMARC records for 3 days',
};

const STANDING_WORDS: Record<HealthBand, string> = {
  healthy: 'running normally',
  watch: 'being watched: warm-up continues as before and our seed inboxes are helping it more',
  throttled: 'slowed to half volume, with longer gaps between emails',
  quarantined: 'paused for 7 days',
  blocked: 'paused for 30 days',
};

/** The sentence that says what is happening and why. */
export function healthChangeWords(next: HealthStanding, reason?: HealthReason): string {
  // A pause from the domain (DNS) is not a hold with a term, whatever the mailbox's own band.
  const held = next.band === 'quarantined' || next.band === 'blocked';
  const standing = next.state === 'paused' && !held ? 'paused' : STANDING_WORDS[next.band];
  const because = reason ? ` because ${REASON_WORDS[reason]}` : '';
  return `Warm-up for this inbox is now ${standing}${because}.`;
}

// What the customer can do about it, when there is something.
const ADVICE: Partial<Record<HealthReason, string>> = {
  dns_broken:
    'Fix the records on the Domains page. Sending starts again on its own once a daily check finds them passing.',
  bounces_high:
    'Check the addresses this inbox has been sending to. Warm-up starts again at half volume when the pause ends.',
};

// We do not check blocklists ourselves (docs/connect.md, Blocklists), so a bounce that names one sends the owner to look.
const REPUTATION_ADVICE =
  "Some of its recent bounces say the receiving server refused it because of the sender's reputation or a blocklist. " +
  'Look the domain up at mxtoolbox.com/blacklists.aspx and check.spamhaus.org, and if it is listed, follow that ' +
  "list's steps to ask for it to be removed.";

/** What the customer can do: the reason's own advice, then the blocklist check when bounces pointed at reputation. */
export function healthAdvice(reason?: HealthReason, reputationBlocked?: boolean): string | undefined {
  const advice = [reason ? ADVICE[reason] : undefined, reputationBlocked ? REPUTATION_ADVICE : undefined];
  return advice.filter(Boolean).join(' ') || undefined;
}
