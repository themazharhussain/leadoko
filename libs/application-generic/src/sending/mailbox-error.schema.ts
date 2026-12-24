export const MAILBOX_OPERATIONS = ['send', 'read'] as const;
export type MailboxOperation = (typeof MAILBOX_OPERATIONS)[number];
