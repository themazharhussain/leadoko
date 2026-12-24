import { DB, type Db, type InboundMessage, Prisma, type WarmupMessage } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../../db/tenancy.js';
import type { ActionOutcome } from '../../reading/actions/mail-actions.js';
import type { PlannedAction, SeedAction, SeedActionResult, SeedPlan } from './seed-plan.js';

// The database side of seed actions: the seed's own inbound record (its workspace), and the sending client's
// warm-up record, found by token across workspaces. Every write is one conditional update, so a repeat changes
// nothing; no transactions.

export type WarmupInbound = Pick<
  InboundMessage,
  | 'id'
  | 'workspaceId'
  | 'mailboxId'
  | 'kind'
  | 'providerMessageId'
  | 'messageId'
  | 'threadId'
  | 'references'
  | 'placement'
  | 'warmupToken'
  | 'imapFolder'
  | 'imapUid'
  | 'seedPlan'
  | 'seedActions'
>;

export type PlanFacts = { timeZone: string; recovery: boolean };
/** A plan as stored: this release's shape, or an older one's (no neglected, maybe ignored). */
export type StoredSeedPlan = { actions: PlannedAction[]; neglected?: boolean; ignored?: boolean };
export type WarmupState = { rescued: boolean; opened: boolean };

const DEFAULT_TIMEZONE = 'Europe/London';

@Injectable()
export class SeedRecordsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** The inbound record, loaded with its workspace so a job can only reach its own workspace's message. */
  async find(workspaceId: string, inboundId: string): Promise<WarmupInbound | null> {
    return this.db.inboundMessage.findFirst({ where: { id: inboundId, workspaceId } });
  }

  /**
   * The seed's timezone and whether the sending client inbox is in recovery mode. A warm-up record or client inbox
   * that is gone plans as normal mode: it only changes how much a seed helps.
   */
  async planFacts(inbound: WarmupInbound): Promise<PlanFacts> {
    const workspace = await this.db.workspace.findUnique({
      where: { id: inbound.workspaceId },
      select: { timezone: true },
    });
    const timeZone = workspace?.timezone ?? DEFAULT_TIMEZONE;
    const sent = await this.warmupFor(inbound);
    if (!sent?.fromMailboxId || !sent.workspaceId) return { timeZone, recovery: false };
    const client = await acrossWorkspaces('a seed checks whether the client inbox it helps is in recovery', () =>
      this.db.mailbox.findFirst({
        where: { id: sent.fromMailboxId, workspaceId: sent.workspaceId },
        select: { warmup: true },
      })
    );
    return { timeZone, recovery: client?.warmup?.mode === 'recovery' };
  }

  /** The warm-up record of the email this mailbox received: who sent it, which conversation, which message. */
  async receivedWarmup(inbound: WarmupInbound) {
    return this.warmupFor(inbound);
  }

  /** The folder this seed files the email into, when the daily planner chose one (its topic folder). */
  async folderFor(inbound: WarmupInbound): Promise<string | undefined> {
    return (await this.warmupFor(inbound))?.folderName ?? undefined;
  }

  /** Stores the plan unless one is stored already, and returns whichever plan is stored. */
  async savePlan(inbound: WarmupInbound, plan: SeedPlan, now = new Date()): Promise<StoredSeedPlan> {
    await this.db.inboundMessage.updateMany({
      where: { id: inbound.id, workspaceId: inbound.workspaceId, seedPlan: { equals: Prisma.AnyNull } },
      data: { seedPlan: { ...plan, plannedAt: now } },
    });
    const stored = await this.db.inboundMessage.findFirst({
      where: { id: inbound.id, workspaceId: inbound.workspaceId },
      select: { seedPlan: true },
    });
    return stored?.seedPlan ?? plan;
  }

  /** What the client's warm-up record already says, so an action done before is not done again. */
  async warmupState(inbound: WarmupInbound): Promise<WarmupState | null> {
    const sent = await this.warmupFor(inbound);
    return sent ? { rescued: sent.rescued === true, opened: Boolean(sent.openedAt) } : null;
  }

  /** The first result of an action wins; IMAP's new location comes with it. */
  async recordOutcome(
    inbound: WarmupInbound,
    action: SeedAction,
    result: SeedActionResult,
    imap?: ActionOutcome['imap'],
    now = new Date()
  ): Promise<void> {
    const outcome = JSON.stringify({ [action]: { result, at: now } });
    // The condition and the write are one statement on the seedActions key, so two repeats cannot both record.
    const columns: Prisma.Sql[] = [];
    if (imap) {
      columns.push(Prisma.sql`, "imapFolder" = ${imap.folder}`);
      columns.push(imap.uid ? Prisma.sql`, "imapUid" = ${imap.uid}` : Prisma.sql`, "imapUid" = NULL`);
    }
    await this.db.$executeRaw`UPDATE "inbound_messages"
      SET "seedActions" = COALESCE("seedActions", '{}'::jsonb) || ${outcome}::jsonb, "updatedAt" = now()
        ${columns.length ? Prisma.join(columns, ' ') : Prisma.empty}
      WHERE "id" = ${inbound.id}::uuid AND "workspaceId" = ${inbound.workspaceId}::uuid
        AND NOT (COALESCE("seedActions", '{}'::jsonb) ? ${action})`;
  }

  /**
   * A rescue or an open the seed did, on the client's warm-up record. Filing, marking important and starring are the
   * seed's own business, recorded on its inbound record only.
   */
  async recordOnWarmup(inbound: WarmupInbound, action: SeedAction, now = new Date()): Promise<void> {
    if (!inbound.warmupToken) return;
    const where: Prisma.WarmupMessageWhereInput = { token: inbound.warmupToken, seedMailboxId: inbound.mailboxId };
    const changes: Partial<
      Record<SeedAction, { filter: Prisma.WarmupMessageWhereInput; data: Prisma.WarmupMessageUpdateManyMutationInput }>
    > = {
      rescue: { filter: { ...where, rescued: false }, data: { rescued: true, rescuedAt: now } },
      read: { filter: { ...where, openedAt: null }, data: { openedAt: now } },
      bin: { filter: { ...where, deletedAt: null }, data: { deletedAt: now } },
    };
    const change = changes[action];
    if (!change) return;
    await acrossWorkspaces('a warm-up email belongs to the sending client; the seed records what it did by token', () =>
      this.db.warmupMessage.updateMany({ where: change.filter, data: change.data })
    );
  }

  private async warmupFor(inbound: WarmupInbound): Promise<WarmupMessage | null> {
    if (!inbound.warmupToken) return null;
    const token = inbound.warmupToken;
    return acrossWorkspaces('a seed reads the warm-up email it received by token', () =>
      this.db.warmupMessage.findFirst({ where: { token, seedMailboxId: inbound.mailboxId } })
    );
  }
}
