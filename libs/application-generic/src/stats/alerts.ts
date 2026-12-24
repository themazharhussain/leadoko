import type { HealthEventType } from '../health/health-transition.js';
import { healthAdvice, healthChangeWords } from '../health/health-transition.js';
import type { DomainHealth } from '../mailboxes/domains/domain-health.js';
import type { MailboxStatus } from '../mailboxes/mailbox.schema.js';
import type { HealthBand, HealthReason } from '../warmup/plan/brakes.js';

// What needs a look, in plain words with a next step (docs/portal.md, Alerts): stopped and slowed inboxes from the
// brakes' stored verdict, broken domain records, and recoveries from the last week's health events. Pure, so every
// sentence is tested without a database. Reuses the words the health email uses (libs/application-generic/src/health/health-transition.ts).

export type AlertLevel = 'red' | 'amber' | 'info';

export type Alert = {
  // Stable for the thing it is about, so the dashboard can keep an alert open across refreshes.
  id: string;
  level: AlertLevel;
  title: string;
  text: string;
  nextStep: string;
  mailboxId?: string;
  domainId?: string;
  at?: Date;
};

export type AlertMailbox = {
  id: string;
  address: string;
  status: MailboxStatus;
  band: HealthBand;
  state?: 'normal' | 'slow' | 'paused';
  reason?: HealthReason;
  // Some recent bounce named a blocklist or the sender's reputation.
  reputationBlocked?: boolean;
};

export type AlertDomain = { id: string; name: string; health: DomainHealth; problems: string[] };

export type AlertEvent = { mailboxId: string; type: HealthEventType; at: Date };

export type AlertInput = { mailboxes: AlertMailbox[]; domains: AlertDomain[]; events: AlertEvent[] };

const LEVEL_ORDER: Record<AlertLevel, number> = { red: 0, amber: 1, info: 2 };

// Reasons the customer can do nothing about: warm-up recovers on its own.
const NOTHING_TO_DO =
  'Nothing to do. We send fewer warm-up emails from it and our seed inboxes help it recover; it speeds up again on its own.';
const RECONNECT_STEP = 'Open Email accounts and sign in to it again. It carries on where it left off.';
const DOMAIN_RED_STEP =
  'Open Email accounts, then Website addresses, and send the steps to whoever looks after your website. Sending starts again on its own once a daily check finds the records passing.';
const DOMAIN_AMBER_STEP =
  'Nothing is stopped. Check the notes on the Website addresses page; a missing DKIM key or a listing on a blocklist costs you inbox placement over time.';

export function buildAlerts(input: AlertInput): Alert[] {
  const alerts = [
    ...input.mailboxes.flatMap(mailboxAlerts),
    ...input.domains.flatMap(domainAlerts),
    ...input.events.flatMap((event) => recoveryAlert(event, input.mailboxes)),
  ];
  return alerts.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.title.localeCompare(b.title));
}

function mailboxAlerts(mailbox: AlertMailbox): Alert[] {
  if (mailbox.status === 'reconnect') {
    return [
      {
        id: `mailbox:${mailbox.id}:reconnect`,
        level: 'red',
        title: `Inbox stopped: ${mailbox.address} needs signing in again`,
        text: 'Its email provider stopped accepting our sign-in, so nothing is sent from it and replies are not read.',
        nextStep: RECONNECT_STEP,
        mailboxId: mailbox.id,
      },
    ];
  }
  if (mailbox.state !== 'paused' && mailbox.state !== 'slow') return [];
  const paused = mailbox.state === 'paused';
  const standing = { band: mailbox.band, state: mailbox.state };
  return [
    {
      id: `mailbox:${mailbox.id}:${mailbox.state}`,
      level: paused ? 'red' : 'amber',
      title: `${paused ? 'Inbox paused' : 'Inbox slowed'}: ${mailbox.address}${reasonWords(mailbox.reason)}`,
      text: healthChangeWords(standing, mailbox.reason),
      nextStep: nextStepFor(mailbox),
      mailboxId: mailbox.id,
    },
  ];
}

// The short clause after the address, e.g. "Inbox paused: anna@acme.com, bounces too high".
function reasonWords(reason?: HealthReason): string {
  const words: Record<HealthReason, string> = {
    bounces_high: ', bounces too high',
    spam_landing: ', too much landing in spam',
    inbox_rate_low: ', too little reaching the inbox',
    blocklisted: ', domain on a blocklist',
    dns_broken: ', email records broken',
  };
  return reason ? words[reason] : '';
}

function nextStepFor(mailbox: AlertMailbox): string {
  const advice = healthAdvice(mailbox.reason, mailbox.reputationBlocked || mailbox.reason === 'blocklisted');
  if (advice) return advice;
  return NOTHING_TO_DO;
}

function domainAlerts(domain: AlertDomain): Alert[] {
  if (domain.health === 'green') return [];
  const red = domain.health === 'red';
  return [
    {
      id: `domain:${domain.id}:${domain.health}`,
      level: red ? 'red' : 'amber',
      title: red ? `Email records broken on ${domain.name}` : `Email records need a look on ${domain.name}`,
      text: domain.problems.length
        ? domain.problems.join(' ')
        : red
          ? 'SPF or DMARC is failing, so more of your email goes to spam, and after 3 days sending from it stops.'
          : 'We could not confirm every record, or a receiving server recently refused its reputation.',
      nextStep: red ? DOMAIN_RED_STEP : DOMAIN_AMBER_STEP,
      domainId: domain.id,
    },
  ];
}

function recoveryAlert(event: AlertEvent, mailboxes: AlertMailbox[]): Alert[] {
  if (event.type !== 'recovered') return [];
  const mailbox = mailboxes.find((candidate) => candidate.id === event.mailboxId);
  // A later pause or slow-down already has its own alert; the recovery before it is old news.
  if (!mailbox || mailbox.state === 'paused' || mailbox.state === 'slow') return [];
  return [
    {
      id: `mailbox:${mailbox.id}:recovered:${event.at.toISOString()}`,
      level: 'info',
      title: `Warm-up back to normal for ${mailbox.address}`,
      text: 'Its warm-up mail is reaching the inbox again, so it is back to full volume.',
      nextStep: 'Nothing to do.',
      mailboxId: mailbox.id,
      at: event.at,
    },
  ];
}
