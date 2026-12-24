import type { MAILBOX_KINDS, MailboxStatus } from './mailbox.schema.js';

/**
 * The status a mailbox returns to once its login or grant works again. A seed was vetted at import and goes
 * straight back to warm-up duty as 'ready'; a client inbox lands on 'connected' so warm-up decides when it
 * sends again (docs/warmup.md).
 */
export function restoredStatus(kind: (typeof MAILBOX_KINDS)[number]): MailboxStatus {
  return kind === 'seed' ? 'ready' : 'connected';
}
