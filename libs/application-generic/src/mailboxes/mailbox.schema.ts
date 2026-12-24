export const MAILBOX_KINDS = ['client'] as const;
export const MAILBOX_PROVIDERS = ['google', 'microsoft', 'imap'] as const;
// app_password is Google's; password is any other provider's IMAP/SMTP login (which may itself be an app password).
export const MAILBOX_AUTH = ['oauth', 'delegation', 'app_password', 'password'] as const;
// ready: verified, can send campaigns now (a new inbox starts slow). paused: by the customer, by a failing connection
// or by the health brakes' hold. reconnect: the login stopped working and the customer must sign in again.
export const MAILBOX_STATUSES = ['ready', 'paused', 'reconnect'] as const;

export type MailboxStatus = (typeof MAILBOX_STATUSES)[number];

// The status an inbox returns to once its login or grant works again.
export const RESTORED_STATUS: MailboxStatus = 'ready';

// Where an "other provider" inbox lives, and where each reply check last read up to (libs/dal/src/json-types.ts).
export type MailServer = PrismaJson.MailServer;
export type SyncMarker = PrismaJson.SyncMarker;

export const SIGNATURE_SOURCES = ['manual', 'provider'] as const;
