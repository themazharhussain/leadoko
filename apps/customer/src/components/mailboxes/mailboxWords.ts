import type { StatusTone } from '@leadoko/ui/components/ui/StatusTag';
import type { Domain, DomainHealth, Mailbox, MailboxHealth, MailboxStatus } from '@/types/types';

/** Three backend statuses, in words a first-time user can read. */
export const MAILBOX_STATUS: Record<MailboxStatus, { label: string; tone: StatusTone }> = {
  ready: { label: 'Ready to send', tone: 'good' },
  reconnect: { label: 'Needs a look', tone: 'waiting' },
  paused: { label: 'Paused by you', tone: 'neutral' },
};

export const MAILBOX_FILTERS = [
  { value: 'ready', label: 'Ready to send' },
  { value: 'reconnect', label: 'Needs a look', attention: true },
  { value: 'paused', label: 'Paused' },
] as const;

/** The chosen Status; '' is every account. */
export type MailboxFilter = (typeof MAILBOX_FILTERS)[number]['value'] | '';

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

/** How sending from an email account is going, in words a first-time user can act on. */
export const MAILBOX_HEALTH: Record<MailboxHealth, { label: string; tone: StatusTone }> = {
  healthy: { label: 'Healthy', tone: 'good' },
  throttled: { label: 'Sending fewer', tone: 'waiting' },
  quarantined: { label: 'Stopped for a while', tone: 'waiting' },
  blocked: { label: 'Stopped', tone: 'waiting' },
};
