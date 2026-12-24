import type { Mailbox, Prisma } from '@leadoko/dal/db';
import { containsText, type PageQuery } from '../http/paging.js';
import type { InboxRates, MailboxStatus } from './mailbox.schema.js';

/** A mailbox row as every query returns it: the sealed secret is left out unless asked for. */
export type MailboxRow = Omit<Mailbox, 'secretSealed'>;

export type MailboxListQuery = PageQuery & { search?: string; status?: MailboxStatus };

// What the inbox may send today and has sent (libs/application-generic/src/mailboxes/mailbox-usage.service.ts), on the customer's list only.
export type MailboxUsage = {
  sentToday: number;
  // Today's warm-up target plus, once ready, its cold limit. 0 before warm-up starts.
  dailyLimit: number;
  // The day it is expected at full volume (libs/application-generic/src/stats/full-volume.ts), while warming.
  fullVolumeOn?: string;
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
  // Warm-up health (docs/warmup-patterns.md): share of warm-up mail reaching the inbox over 7 days, out of 100 (null
  // with too little mail yet), the day of warm-up while warming, and whether the brakes slowed or paused it, and why.
  score?: number | null;
  // The same score by the provider that received the mail (google, microsoft, yahoo, other), each out of 100 and
  // only once that provider has 20 deliveries in 7 days.
  scoreByProvider?: Partial<Record<keyof InboxRates, number>>;
  warmupDay?: number;
  health?: 'normal' | 'slow' | 'paused';
  healthReason?: string;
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
  return {
    id: mailbox.id,
    address: mailbox.address,
    displayName: mailbox.displayName ?? undefined,
    provider: mailbox.provider,
    auth: mailbox.auth,
    status: mailbox.status as MailboxStatus,
    grantId: mailbox.grantId ?? undefined,
    score: typeof mailbox.inboxRate7d === 'number' ? Math.round(mailbox.inboxRate7d * 100) : null,
    scoreByProvider: Object.fromEntries(
      Object.entries(mailbox.inboxRate7dByProvider ?? {})
        .filter((entry): entry is [string, number] => typeof entry[1] === 'number')
        .map(([provider, rate]) => [provider, Math.round(rate * 100)])
    ),
    warmupDay: mailbox.status === 'warming' || mailbox.status === 'ready' ? mailbox.warmup.day : undefined,
    health: mailbox.warmup.health,
    healthReason: mailbox.warmup.healthReason,
    ...usage,
  };
}
