import type { ReceivingProvider } from '../health/receiving-provider.js';

export const MAILBOX_KINDS = ['client', 'seed'] as const;
export const MAILBOX_PROVIDERS = ['google', 'microsoft', 'imap'] as const;
// app_password is Google's; password is any other provider's IMAP/SMTP login (which may itself be an app password).
export const MAILBOX_AUTH = ['oauth', 'delegation', 'app_password', 'password'] as const;
export const MAILBOX_STATUSES = [
  // Verified and waiting for warm-up to start.
  'connected',
  'ageing',
  'testing',
  'warming',
  'ready',
  'paused',
  'reconnect',
] as const;

export type MailboxStatus = (typeof MAILBOX_STATUSES)[number];

export type InboxRates = Partial<Record<ReceivingProvider, number>>;

// Where an "other provider" inbox lives, and where each reply check last read up to (libs/dal/src/json-types.ts).
export type MailServer = PrismaJson.MailServer;
export type SyncMarker = PrismaJson.SyncMarker;

export const SIGNATURE_SOURCES = ['manual', 'provider'] as const;
