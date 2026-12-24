import { consumerProvider } from '../mailboxes/mail-provider.js';
import type { MAILBOX_PROVIDERS } from '../mailboxes/mailbox.schema.js';

// Which mail provider received a warm-up email, for the inbox rate by provider (docs/warmup-patterns.md, Health): an
// inbox can be trusted by Gmail and distrusted by Outlook, and Yahoo judges on its own.

export const RECEIVING_PROVIDERS = ['google', 'microsoft', 'yahoo', 'other'] as const;
export type ReceivingProvider = (typeof RECEIVING_PROVIDERS)[number];

/** The receiving provider of a seed from how it is connected and, for IMAP, its address. */
export function receivingProvider(mailbox: {
  provider: (typeof MAILBOX_PROVIDERS)[number];
  address: string;
}): ReceivingProvider {
  if (mailbox.provider === 'google' || mailbox.provider === 'microsoft') return mailbox.provider;
  // Yahoo's own mail domains are reached over IMAP like any other provider, yet Yahoo judges mail on its own.
  const domain = mailbox.address.toLowerCase().split('@')[1] ?? '';
  return consumerProvider(domain) === 'yahoo' ? 'yahoo' : 'other';
}
