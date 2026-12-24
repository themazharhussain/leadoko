import { DB, type Db, type Mailbox, Prisma } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../workspaces/audit.service.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import type { MailboxStatus } from './mailbox.schema.js';
import { mailboxFilter } from './mailbox-summary.js';
import { MailboxesService } from './mailboxes.service.js';

export const MAILBOX_BULK_ACTIONS = ['pause', 'start', 'remove'] as const;
export type MailboxBulkAction = (typeof MAILBOX_BULK_ACTIONS)[number];

/** The ticked inboxes, or every client inbox matching the list's filter (never a list of every id). */
export type MailboxBulkTarget = { ids: string[] } | { filter: { status?: MailboxStatus; search?: string } };

// One request touches at most this many inboxes, so a filter can never turn into a runaway write.
export const BULK_MAX = 1000;

// An inbox that already stopped (paused, or waiting to be signed in again) has nothing to pause.
const PAUSABLE: MailboxStatus[] = ['connected', 'ageing', 'testing', 'warming', 'ready'];

type Owned = Pick<Mailbox, 'id' | 'address' | 'status' | 'customerPause'>;

// Row updates run this many at a time: there is no multi-row write that keeps each row's own condition.
const WRITE_BATCH = 50;

/** Pause, start or remove many of a workspace's client inboxes at once (POST /mailboxes/bulk). */
@Injectable()
export class MailboxBulkService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly single: MailboxesService,
    private readonly audit: AuditService
  ) {}

  async apply(
    workspace: ActiveWorkspace,
    userId: string,
    action: MailboxBulkAction,
    target: MailboxBulkTarget,
    requestId?: string
  ): Promise<{ count: number }> {
    if (action === 'remove') return this.remove(workspace, userId, target, requestId);
    if (action === 'pause') return this.pause(workspace, userId, target, requestId);
    return this.start(workspace, userId, target, requestId);
  }

  /** The status is kept with the pause, so starting again carries on where the inbox was. */
  private async pause(workspace: ActiveWorkspace, userId: string, target: MailboxBulkTarget, requestId?: string) {
    const found = await this.find(workspace, target, { status: { in: PAUSABLE } });
    const now = new Date();
    if (found.length) {
      await inBatches(found, (mailbox) =>
        this.db.mailbox.updateMany({
          where: { id: mailbox.id, workspaceId: workspace.id, status: mailbox.status },
          data: { status: 'paused', customerPause: { at: now, status: mailbox.status as MailboxStatus } },
        })
      );
    }
    await this.record(workspace, userId, 'mailbox.paused', found, requestId);
    return { count: found.length };
  }

  /** Only a pause the customer asked for can be lifted here; one from a failing login needs signing in again. */
  private async start(workspace: ActiveWorkspace, userId: string, target: MailboxBulkTarget, requestId?: string) {
    const found = await this.find(workspace, target, {
      status: 'paused',
      NOT: { customerPause: { equals: Prisma.AnyNull } },
    });
    if (found.length) {
      await inBatches(found, (mailbox) =>
        this.db.mailbox.updateMany({
          where: { id: mailbox.id, workspaceId: workspace.id, status: 'paused' },
          data: { status: mailbox.customerPause?.status ?? 'connected', customerPause: Prisma.DbNull },
        })
      );
    }
    await this.record(workspace, userId, 'mailbox.started', found, requestId);
    return { count: found.length };
  }

  /** Each removal goes through the single disconnect, so every login is deleted and every inbox is audited. */
  private async remove(workspace: ActiveWorkspace, userId: string, target: MailboxBulkTarget, requestId?: string) {
    const found = await this.find(workspace, target);
    for (const mailbox of found) await this.single.disconnect(workspace, userId, mailbox.id, requestId);
    return { count: found.length };
  }

  private find(
    workspace: ActiveWorkspace,
    target: MailboxBulkTarget,
    extra: Prisma.MailboxWhereInput = {}
  ): Promise<Owned[]> {
    const selector: Prisma.MailboxWhereInput =
      'ids' in target ? { id: { in: target.ids } } : mailboxFilter(target.filter);
    return this.db.mailbox.findMany({
      where: { ...selector, ...extra, kind: 'client', workspaceId: workspace.id },
      select: { id: true, address: true, status: true, customerPause: true },
      take: BULK_MAX,
    });
  }

  private async record(workspace: ActiveWorkspace, userId: string, action: string, found: Owned[], requestId?: string) {
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action,
      details: { count: found.length, addresses: found.slice(0, 20).map((mailbox) => mailbox.address) },
      requestId,
    });
  }
}

async function inBatches<T>(items: T[], write: (item: T) => Promise<unknown>): Promise<void> {
  for (let start = 0; start < items.length; start += WRITE_BATCH) {
    await Promise.all(items.slice(start, start + WRITE_BATCH).map(write));
  }
}
