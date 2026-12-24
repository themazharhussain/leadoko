import type { Mailbox } from '@leadoko/dal/db';
import { containsText } from '../http/paging.js';
import { MAILBOX_STATUSES, type MailboxStatus } from '../mailboxes/mailbox.schema.js';

// How the admin inbox list differs from a customer's (docs/security.md, Inboxes): it covers every workspace, and shows
// "sending" for a ready inbox that sent campaign mail today. Pure: the service reads.

// "sending" is shown, never stored: the mailbox stays ready, and the day row says whether it sent today.
export const ADMIN_MAILBOX_STATUSES = [...MAILBOX_STATUSES, 'sending'] as const;
export type AdminMailboxStatus = (typeof ADMIN_MAILBOX_STATUSES)[number];

export type AdminMailboxQuery = { search?: string; status?: AdminMailboxStatus };

export type AdminMailboxFilter = {
  address?: ReturnType<typeof containsText>;
  status?: MailboxStatus;
  id?: { in: string[] };
};

/** The Prisma filter for the list. A "sending" status filter needs today's senders, found by the service first. */
export function adminMailboxFilter(query: AdminMailboxQuery, sentTodayIds?: string[]): AdminMailboxFilter {
  const status = query.status;
  return {
    ...(query.search ? { address: containsText(query.search) } : {}),
    ...(status === 'sending' ? { status: 'ready', id: { in: sentTodayIds ?? [] } } : status ? { status } : {}),
  };
}

/** What the list shows: the stored status, or "sending" for a ready inbox that sent campaign mail today. */
export function displayStatus(mailbox: Pick<Mailbox, 'status'>, campaignSentToday: number): AdminMailboxStatus {
  if (mailbox.status === 'ready' && campaignSentToday > 0) return 'sending';
  return mailbox.status as MailboxStatus;
}
