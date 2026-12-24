import type { Mailbox, Prisma } from '@leadoko/dal/db';
import type { HealthBand, HealthReason } from '../health/brakes.js';
import { containsText, type PageQuery } from '../http/paging.js';
import type { MailboxStatus } from './mailbox.schema.js';

/** A mailbox row as every query returns it: the sealed secret is left out unless asked for. */
export type MailboxRow = Omit<Mailbox, 'secretSealed'>;

export type MailboxListQuery = PageQuery & { search?: string; status?: MailboxStatus };

// What the inbox may send today and has sent (libs/application-generic/src/mailboxes/mailbox-usage.service.ts), on the customer's list only.
export type MailboxUsage = {
  sentToday: number;
  // Campaign emails it may send today: its ramp, cut by the health brakes. 0 while it may not send.
  dailyLimit: number;
  // Campaign emails sent, emails that bounced and replies received over the last 7 days.
  sent7d: number;
  bounces7d: number;
  replies7d: number;
};

/** What any API reply says about a mailbox. Built field by field, so a secret can never ride along. */
export type MailboxSummary = {
  id: string;
  address: string;
  displayName?: string;
  provider: string;
  auth: string;
  status: MailboxStatus;
  grantId?: string;
  // How sending from it is going (docs/outreach.md, Health): the band, and why it is not healthy (null when it is).
  health: HealthBand;
  healthReason: HealthReason | null;
} & Partial<MailboxUsage>;

/** The filters a mailbox list shares with the admin list: client inboxes only, by address and status. */
export function mailboxFilter(query: { search?: string; status?: MailboxStatus }): Prisma.MailboxWhereInput {
  return {
    kind: 'client',
    ...(query.search ? { address: containsText(query.search) } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
}

export function toMailboxSummary(mailbox: MailboxRow, usage?: MailboxUsage): MailboxSummary {
  const band = mailbox.health?.band ?? 'healthy';
  return {
    id: mailbox.id,
    address: mailbox.address,
    displayName: mailbox.displayName ?? undefined,
    provider: mailbox.provider,
    auth: mailbox.auth,
    status: mailbox.status as MailboxStatus,
    grantId: mailbox.grantId ?? undefined,
    health: band,
    healthReason: band === 'healthy' ? null : (mailbox.health?.reason ?? null),
    ...usage,
  };
}
