import { DB, type Db, type Mailbox, type Prisma } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';
import { AppError } from '../errors/error-codes.js';
import { buildMailboxSeries, type DayRow, dayKeys, type MailboxSeriesPoint } from '../health/mailbox-series.js';
import { type Page, type PageQuery, pageQuery, toPage } from '../http/paging.js';
import type { MAILBOX_KINDS } from '../mailboxes/mailbox.schema.js';
import { MailboxBulkService } from '../mailboxes/mailbox-bulk.service.js';
import { type MailboxSummary, toMailboxSummary } from '../mailboxes/mailbox-summary.js';
import { MailboxesService } from '../mailboxes/mailboxes.service.js';
import { SignaturesService } from '../mailboxes/signatures/signatures.service.js';
import { type InboxStatsReply, StatsService } from '../stats/stats.service.js';
import { localDay } from '../warmup/shared/local-time.js';
import { type AdminMailboxQuery, type AdminMailboxStatus, adminMailboxFilter, displayStatus } from './admin-inboxes.js';
import { AdminLookups } from './admin-lookups.js';

type InWorkspace = { workspaceId?: string };
type MailboxRow = Omit<Mailbox, 'secretSealed'>;
type MailboxHealth = NonNullable<Mailbox['health']>;
type WarmupState = Mailbox['warmup'];

export type AdminMailboxRow = MailboxSummary & {
  workspaceId: string;
  workspaceName: string;
  kind: (typeof MAILBOX_KINDS)[number];
  displayStatus: AdminMailboxStatus;
  sentToday: number;
  dailyLimit: number;
  warmupTarget: number;
};

export type AdminMailboxDetail = AdminMailboxRow & {
  warmup: Pick<WarmupState, 'day' | 'target' | 'startedAt' | 'mode' | 'readyAt' | 'health' | 'healthReason'>;
  // The brakes' stored verdict (libs/application-generic/src/warmup/plan/brakes.ts); `health` above is the one-word state the customer sees.
  verdict?: Pick<
    MailboxHealth,
    'band' | 'reason' | 'coldFactor' | 'spamRate7d' | 'bounceRate30d' | 'heldUntil' | 'checkedAt'
  >;
  series: MailboxSeriesPoint[];
};

/** Admin views of every inbox, seeds included (docs/admin.md, Inboxes). Reads never return a secret; the one write is
 * pause/start/remove on a customer inbox, which goes through the same path the customer's own dashboard uses. */
@Injectable()
export class AdminInboxesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly lookups: AdminLookups,
    private readonly bulk: MailboxBulkService,
    private readonly statsSvc: StatsService,
    private readonly mailboxesSvc: MailboxesService,
    private readonly signatures: SignaturesService
  ) {}

  // Every edit/read below reuses the customer's own service, pinned to the inbox's workspace with an owner role, so it
  // behaves exactly as the customer doing it and is audited there. Admin only ever touches a client inbox this way.
  private async clientWorkspaceOf(mailboxId: string): Promise<string> {
    const mailbox = await acrossWorkspaces('admin opens one customer inbox', () =>
      this.db.mailbox.findFirst({ where: { id: mailboxId, kind: 'client' }, select: { workspaceId: true } })
    );
    if (!mailbox) throw new AppError('NOT_FOUND');
    return mailbox.workspaceId;
  }

  /** One customer inbox's real numbers over the last `days` days: the same figures the customer sees in their panel. */
  async stats(mailboxId: string, days: number): Promise<InboxStatsReply> {
    const workspaceId = await this.clientWorkspaceOf(mailboxId);
    return this.statsSvc.inboxes(workspaceId, days, mailboxId);
  }

  /** Change the name people see on emails from one customer inbox (super_admin). */
  async rename(userId: string, mailboxId: string, name: string, requestId?: string): Promise<MailboxSummary> {
    const workspaceId = await this.clientWorkspaceOf(mailboxId);
    return this.mailboxesSvc.rename({ id: workspaceId, role: 'owner' }, userId, mailboxId, name, requestId);
  }

  /** The signature under one customer inbox's campaign emails (super_admin). */
  async signature(mailboxId: string) {
    const workspaceId = await this.clientWorkspaceOf(mailboxId);
    return this.signatures.get({ id: workspaceId, role: 'owner' }, mailboxId);
  }

  async saveSignature(userId: string, mailboxId: string, input: { html: string; append: boolean }, requestId?: string) {
    const workspaceId = await this.clientWorkspaceOf(mailboxId);
    return this.signatures.save({ id: workspaceId, role: 'owner' }, userId, mailboxId, input, requestId);
  }

  async importSignature(userId: string, mailboxId: string, requestId?: string) {
    const workspaceId = await this.clientWorkspaceOf(mailboxId);
    return this.signatures.importFromGmail({ id: workspaceId, role: 'owner' }, userId, mailboxId, requestId);
  }

  /**
   * Pause, start or remove one customer inbox from the admin CRM. It runs through the customer's own bulk path, scoped
   * to the inbox's workspace and audited there, so it behaves exactly as the customer doing it. Seeds are Leadoko's
   * own and go through the seed routes instead (admin-seeds), so this only touches `kind: 'client'`.
   */
  async control(
    mailboxId: string,
    action: 'pause' | 'start' | 'remove',
    userId: string,
    requestId?: string
  ): Promise<void> {
    const mailbox = await acrossWorkspaces('admin controls one customer inbox', () =>
      this.db.mailbox.findFirst({ where: { id: mailboxId, kind: 'client' }, select: { workspaceId: true } })
    );
    if (!mailbox) throw new AppError('NOT_FOUND');
    await this.bulk.apply({ id: mailbox.workspaceId, role: 'owner' }, userId, action, { ids: [mailboxId] }, requestId);
  }

  async list(query: PageQuery & AdminMailboxQuery & InWorkspace): Promise<Page<AdminMailboxRow>> {
    const { where: cursor, orderBy, take } = pageQuery(query);
    const today = todayKey();
    const sentToday = query.status === 'sending' ? await this.sentTodayIds(today) : undefined;
    const { id: ids, ...filter } = adminMailboxFilter(query, sentToday);
    // secretSealed is omitted by the client; the row is built field by field on top of that.
    const rows = await acrossWorkspaces('admin inbox list', () =>
      this.db.mailbox.findMany({
        // A "sending" filter and a cursor both narrow the id, so the two are combined rather than one replacing the other.
        where: { ...filter, ...workspaceFilter(query), AND: [ids ? { id: ids } : {}, cursor] },
        orderBy,
        take,
      })
    );
    const page = toPage(rows, query, (row) => row);
    const sent = await this.campaignSentOn(
      today,
      page.items.map((row) => row.id)
    );
    const names = await this.lookups.workspaceNames(page.items.map((row) => row.workspaceId));
    return {
      nextCursor: page.nextCursor,
      items: page.items.map((row) => this.toRow(row, sent.get(row.id) ?? 0, names)),
    };
  }

  /** One inbox with its warm-up state, health verdict and the last 30 days, for the admin inbox page. */
  async get(mailboxId: string): Promise<AdminMailboxDetail> {
    const doc = await acrossWorkspaces('admin inbox page', () =>
      this.db.mailbox.findUnique({ where: { id: mailboxId } })
    );
    if (!doc) throw new AppError('NOT_FOUND');
    const today = todayKey();
    const [from] = dayKeys(today);
    const rows: DayRow[] = await this.db.mailboxDay.findMany({
      where: { workspaceId: doc.workspaceId, mailboxId: doc.id, day: { gte: from } },
    });
    const series = buildMailboxSeries(rows, today);
    const names = await this.lookups.workspaceNames([doc.workspaceId]);
    const verdict = doc.health
      ? {
          band: doc.health.band,
          reason: doc.health.reason,
          coldFactor: doc.health.coldFactor,
          spamRate7d: doc.health.spamRate7d,
          bounceRate30d: doc.health.bounceRate30d,
          heldUntil: doc.health.heldUntil,
          checkedAt: doc.health.checkedAt,
        }
      : undefined;
    return {
      ...this.toRow(doc, series.at(-1)?.campaignSent ?? 0, names),
      warmup: {
        day: doc.warmup?.day ?? 0,
        target: doc.warmup?.target ?? 0,
        startedAt: doc.warmup?.startedAt,
        mode: doc.warmup?.mode ?? 'normal',
        readyAt: doc.warmup?.readyAt,
        health: doc.warmup?.health,
        healthReason: doc.warmup?.healthReason,
      },
      verdict,
      series,
    };
  }

  private toRow(doc: MailboxRow, sentToday: number, names: Map<string, string>): AdminMailboxRow {
    return {
      ...toMailboxSummary(doc),
      workspaceId: doc.workspaceId,
      workspaceName: names.get(doc.workspaceId) ?? '',
      kind: doc.kind as AdminMailboxRow['kind'],
      displayStatus: displayStatus(doc, sentToday),
      sentToday,
      dailyLimit: doc.dailyLimit ?? 0,
      warmupTarget: doc.warmup?.target ?? 0,
    };
  }

  private async sentTodayIds(today: string): Promise<string[]> {
    const rows = await acrossWorkspaces("admin inbox list: today's campaign senders", () =>
      this.db.mailboxDay.findMany({ where: { day: today, campaignSent: { gt: 0 } }, select: { mailboxId: true } })
    );
    return rows.map((row) => row.mailboxId);
  }

  private async campaignSentOn(day: string, mailboxIds: string[]): Promise<Map<string, number>> {
    if (mailboxIds.length === 0) return new Map();
    const rows = await acrossWorkspaces("admin inbox list: today's campaign counts", () =>
      this.db.mailboxDay.findMany({
        where: { day, mailboxId: { in: mailboxIds } },
        select: { mailboxId: true, campaignSent: true },
      })
    );
    return new Map(rows.map((row) => [row.mailboxId, row.campaignSent]));
  }
}

// Day rows are keyed by the sender's local day; staff see "today" as the UTC day, close enough for a sent count.
function todayKey(): string {
  return localDay(new Date(), 'UTC').key;
}

function workspaceFilter(query: InWorkspace): Pick<Prisma.MailboxWhereInput, 'workspaceId'> {
  return query.workspaceId ? { workspaceId: query.workspaceId } : {};
}
