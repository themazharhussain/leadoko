export const MAILBOX_OPERATIONS = ['send', 'read', 'warmup_action'] as const;
export type MailboxOperation = (typeof MAILBOX_OPERATIONS)[number];
