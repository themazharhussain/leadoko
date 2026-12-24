import type { Domain, HealthEvent, Mailbox } from '@leadoko/dal/db';
import { healthChangeWords } from '../health/health-transition.js';
import type { HealthReason } from '../warmup/plan/brakes.js';

// What staff need to look at across every customer (docs/admin.md, Alerts), each with the plain sentence the
// customer was given. Pure: the service gathers the records, this turns them into alerts.

export const ALERT_KINDS = [
  'mailbox_paused',
  'mailbox_slowed',
  'blocklisted',
  'reputation_block',
  'dns_failing',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export type AdminAlert = {
  kind: AlertKind;
  at: Date;
  reason: string;
  workspaceId: string;
  mailboxId?: string;
  address?: string;
  domainId?: string;
  domain?: string;
};

export type HealthEventRow = Pick<HealthEvent, 'type' | 'reason' | 'at'>;
export type ReputationBounces = { mailboxId: string; workspaceId: string; count: number; lastAt: Date };

/** The alert for a client inbox the brakes slowed or paused, dated from the event that did it. */
export function mailboxHealthAlert(
  mailbox: Omit<Mailbox, 'secretSealed'>,
  latestEvent?: HealthEventRow
): AdminAlert | null {
  const state = mailbox.warmup?.health;
  if (state !== 'slow' && state !== 'paused') return null;
  const band = mailbox.health?.band ?? 'healthy';
  const reason = mailbox.health?.reason ?? (latestEvent?.reason as HealthReason | null | undefined) ?? undefined;
  return {
    kind: state === 'paused' ? 'mailbox_paused' : 'mailbox_slowed',
    at: latestEvent?.at ?? mailbox.health?.checkedAt ?? new Date(0),
    reason: healthChangeWords({ band, state }, reason),
    workspaceId: mailbox.workspaceId,
    mailboxId: mailbox.id,
    address: mailbox.address,
  };
}

/** A blocklist verdict recorded by the brakes, whatever the inbox's state is now. */
export function blocklistedAlert(
  event: Pick<HealthEvent, 'workspaceId' | 'mailboxId' | 'at'>,
  mailbox?: Pick<Mailbox, 'address'>
): AdminAlert {
  return {
    kind: 'blocklisted',
    at: event.at,
    reason: 'The brakes found its sending domain on a blocklist.',
    workspaceId: event.workspaceId,
    mailboxId: event.mailboxId,
    address: mailbox?.address,
  };
}

/** Bounces whose report said the receiver refused the sender's reputation or named a blocklist. */
export function reputationBlockAlert(bounces: ReputationBounces, mailbox?: Pick<Mailbox, 'address'>): AdminAlert {
  const times = bounces.count === 1 ? 'One bounce' : `${bounces.count} bounces`;
  return {
    kind: 'reputation_block',
    at: bounces.lastAt,
    reason: `${times} in 30 days said the receiving server refused it for its reputation or a blocklist.`,
    workspaceId: bounces.workspaceId,
    mailboxId: bounces.mailboxId,
    address: mailbox?.address,
  };
}

/** A sending domain whose SPF or DMARC records are failing, with the fixes the customer was shown. */
export function dnsFailingAlert(domain: Domain): AdminAlert {
  const problems = domain.dns?.problems ?? [];
  return {
    kind: 'dns_failing',
    at: domain.dns?.failingSince ?? domain.dns?.checkedAt ?? new Date(0),
    reason: problems.length ? problems.join(' ') : 'Its SPF or DMARC records are failing.',
    workspaceId: domain.workspaceId,
    domainId: domain.id,
    domain: domain.name,
  };
}

/** Newest first, so the list opens on what just happened. */
export function sortAlerts(alerts: AdminAlert[]): AdminAlert[] {
  return [...alerts].sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** How many of each kind, for the badges. */
export function countAlerts(alerts: AdminAlert[]): Record<AlertKind, number> {
  const counts = Object.fromEntries(ALERT_KINDS.map((kind) => [kind, 0])) as Record<AlertKind, number>;
  for (const alert of alerts) counts[alert.kind] += 1;
  return counts;
}
