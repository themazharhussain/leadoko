import type { StatusTone } from '@leadoko/ui/components/ui/StatusTag';
import type { Domain, DomainHealth, Mailbox, MailboxStatus } from '../data/types';

/** Seven backend statuses, four phrases a first-time user can read. */
export const MAILBOX_STATUS: Record<MailboxStatus, { label: string; tone: StatusTone }> = {
  ready: { label: 'Ready to send', tone: 'good' },
  warming: { label: 'Getting ready', tone: 'info' },
  testing: { label: 'Getting ready', tone: 'info' },
  ageing: { label: 'Getting ready', tone: 'info' },
  connected: { label: 'Getting ready', tone: 'info' },
  reconnect: { label: 'Needs a look', tone: 'waiting' },
  paused: { label: 'Paused by you', tone: 'neutral' },
};

/**
 * One line under "Getting ready" saying what it is waiting for (docs/warmup-patterns.md, Readiness): a 3-day check of
 * where its emails land for an inbox already in use, else its records and its first warm-up emails. Null otherwise.
 */
export function gettingReadyNote(mailbox: Pick<Mailbox, 'status' | 'fullVolumeOn'>): string | null {
  if (mailbox.status === 'testing') return 'Checking where its emails land, about 3 days';
  if (mailbox.status !== 'warming') return null;
  if (!mailbox.fullVolumeOn) return 'Warming up';
  const daysLeft = Math.max(0, Math.ceil((new Date(mailbox.fullVolumeOn).getTime() - Date.now()) / 86_400_000));
  return daysLeft ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} to go` : 'Almost ready';
}

/** The API filters on one exact status, so "Getting ready" shows inboxes in warm-up. */
export const MAILBOX_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'ready', label: 'Ready to send' },
  { value: 'warming', label: 'Getting ready' },
  { value: 'reconnect', label: 'Needs a look', attention: true },
  { value: 'paused', label: 'Paused' },
] as const;

export type MailboxFilter = (typeof MAILBOX_FILTERS)[number]['value'];

export const PROVIDER_NAME: Record<Mailbox['provider'] | Domain['provider'], string> = {
  google: 'Google',
  microsoft: 'Microsoft',
  imap: 'Other provider',
  other: 'Other provider',
};

/** The traffic light on a website address, in words a first-time user can act on. */
export const DOMAIN_HEALTH: Record<DomainHealth, { label: string; tone: StatusTone; why: string }> = {
  green: {
    label: 'All good',
    tone: 'good',
    why: 'SPF and DMARC are set up and nothing has refused this address lately.',
  },
  amber: {
    label: 'Worth a look',
    tone: 'waiting',
    why: 'Nothing is stopped, but we could not confirm every record, or a receiving server refused this address recently.',
  },
  red: {
    label: 'Needs one change',
    tone: 'waiting',
    why: 'SPF or DMARC is failing, so more of your email goes to spam.',
  },
};
