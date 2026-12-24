import type { StatusTone } from '@leadoko/ui/components/ui/StatusTag';
import type {
  AdminCampaignStatus,
  AdminMailbox,
  AlertKind,
  DnsState,
  HealthBand,
  MailboxDisplayStatus,
  MailboxKind,
  WorkspaceState,
} from '@/types/types';

type Word = { label: string; tone: StatusTone };

/** Staff see the real states; amber marks anything that needs a person. */
export const MAILBOX_STATE: Record<MailboxDisplayStatus, Word> = {
  sending: { label: 'Sending', tone: 'good' },
  ready: { label: 'Ready', tone: 'good' },
  paused: { label: 'Paused', tone: 'neutral' },
  reconnect: { label: 'Reconnect', tone: 'waiting' },
};

/** A workspace's plan state in the Customers list and drawer, in the admin design's words. */
export const WORKSPACE_PLAN_STATE: Record<WorkspaceState, Word> = {
  trial: { label: 'Trial', tone: 'info' },
  trial_ended: { label: 'Trial ended', tone: 'waiting' },
  active: { label: 'Active', tone: 'good' },
  payment_due: { label: 'Payment failed', tone: 'critical' },
  stopped: { label: 'Stopped, not paid', tone: 'waiting' },
  paused: { label: 'Paused by staff', tone: 'waiting' },
};

export const DOMAIN_STATE: Record<DnsState, Word> = {
  passing: { label: 'Passing', tone: 'good' },
  failing: { label: 'Failing', tone: 'waiting' },
  unknown: { label: 'Unknown', tone: 'neutral' },
};

export const CAMPAIGN_STATE: Record<AdminCampaignStatus, Word> = {
  active: { label: 'Sending', tone: 'good' },
  paused: { label: 'Paused', tone: 'neutral' },
  draft: { label: 'Draft', tone: 'info' },
};

export const PROVIDER: Record<AdminMailbox['provider'], string> = {
  google: 'Google',
  microsoft: 'Microsoft',
  imap: 'IMAP/SMTP',
};

export const AUTH: Record<AdminMailbox['auth'], string> = {
  app_password: 'app password',
  oauth: 'OAuth',
  delegation: 'delegation',
  password: 'password',
};

/** `{ label, tone }` as a status tag. */
export const tagProps = (word: Word) => ({ tone: word.tone, children: word.label });

export const MAILBOX_KIND: Record<MailboxKind, string> = {
  client: 'customer inbox',
};

/** The brakes' band, as a tag. */
export const HEALTH_BAND: Record<HealthBand, Word> = {
  healthy: { label: 'Healthy', tone: 'good' },
  throttled: { label: 'Slowed', tone: 'waiting' },
  quarantined: { label: 'Paused 7 days', tone: 'critical' },
  blocked: { label: 'Paused 30 days', tone: 'critical' },
};

export const ALERT_KIND: Record<AlertKind, Word> = {
  mailbox_paused: { label: 'Inbox paused', tone: 'critical' },
  mailbox_slowed: { label: 'Inbox slowed', tone: 'waiting' },
  blocklisted: { label: 'Blocklisted', tone: 'critical' },
  reputation_block: { label: 'Reputation bounces', tone: 'waiting' },
  dns_failing: { label: 'DNS failing', tone: 'waiting' },
};
