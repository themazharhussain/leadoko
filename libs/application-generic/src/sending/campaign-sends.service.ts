import { type CampaignSend, DB, type Db, isUniqueViolation } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { AllowanceService } from '../allowance/allowance.service.js';
import { localDay } from '../warmup/shared/local-time.js';
import { countOnMailboxDay } from './mailbox-day-count.js';

// The `sends` rows (one per campaign step per lead) and the lead's sequence state around them. Every write is one
// insert or one conditional update; no transactions.

export type StoredSend = CampaignSend;

export type NewSend = {
  // From the outbound key (sendIdFor), chosen before the email is built so the open pixel can name the row.
  id?: string;
  workspaceId: string;
  campaignId: string;
  leadId: string;
  step: number;
  // The person's email version (0 = A).
  version: number;
  mailboxId: string;
  outboundKey: string;
  day: string;
  dueAt: Date;
  // Taken from the allowance before the row was written, and from which period.
  charged?: boolean;
  chargedPeriod?: string;
};

@Injectable()
export class CampaignSendsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly allowance: AllowanceService
  ) {}

  /** Inserts the row once. 'duplicate' means the step was reserved before: nothing more is written. */
  async reserve(send: NewSend): Promise<'reserved' | 'duplicate'> {
    try {
      await this.db.campaignSend.create({ data: send });
      return 'reserved';
    } catch (error) {
      if (isUniqueViolation(error)) return 'duplicate';
      throw error;
    }
  }

  /** Marks the lead's step as reserved. Idempotent, so a crash between the row and this is healed by the next plan. */
  async markLeadReserved(send: NewSend): Promise<void> {
    const intro = send.step === 0;
    await this.db.lead.updateMany({
      where: {
        id: send.leadId,
        workspaceId: send.workspaceId,
        status: { in: ['queued', 'active'] },
        nextStep: send.step,
      },
      data: {
        reservedStep: send.step,
        ...(intro ? { status: 'active', mailboxId: send.mailboxId, startedDay: send.day } : {}),
      },
    });
  }

  async find(ref: Pick<NewSend, 'workspaceId' | 'campaignId' | 'leadId' | 'step'>): Promise<StoredSend | null> {
    const { workspaceId, campaignId, leadId, step } = ref;
    return this.db.campaignSend.findFirst({ where: { workspaceId, campaignId, leadId, step } });
  }

  /** Sent: the row keeps the ids a follow-up threads on, the lead moves to its next step, the day counts one more. */
  async markSent(
    send: StoredSend,
    sent: { messageId: string; threadId?: string | null; sentAt: Date },
    next: { nextDueAt?: Date; finished: boolean }
  ): Promise<void> {
    await this.db.campaignSend.updateMany({
      where: { id: send.id, workspaceId: send.workspaceId, state: 'reserved' },
      data: { state: 'sent', messageId: sent.messageId, threadId: sent.threadId, sentAt: sent.sentAt },
    });
    await this.db.lead.updateMany({
      where: { id: send.leadId, workspaceId: send.workspaceId, nextStep: send.step },
      data: {
        nextStep: send.step + 1,
        lastSentAt: sent.sentAt,
        ...(next.finished ? { status: 'finished', nextDueAt: null } : { nextDueAt: next.nextDueAt ?? null }),
      },
    });
    await countOnMailboxDay(this.db, send, 'campaignSent');
  }

  /**
   * The step will never go: the row says why and the lead's sequence ends. An email that may have reached the
   * provider still counts against the allowance; one that surely did not is given back.
   */
  async markFailed(send: StoredSend, reason: string, now = new Date(), mayHaveSent = false): Promise<void> {
    const failed = await this.db.campaignSend.updateMany({
      where: { id: send.id, workspaceId: send.workspaceId, state: 'reserved' },
      data: { state: 'failed', reason },
    });
    if (failed.count && !mayHaveSent) await this.giveBack(send);
    await this.db.lead.updateMany({
      where: { id: send.leadId, workspaceId: send.workspaceId, status: { in: ['queued', 'active'] } },
      data: { status: 'finished', stopReason: 'send_failed', stoppedAt: now },
    });
  }

  /** The step stays unsent and is stopped for good (suppressed, replied); the row says why. */
  async markSkipped(send: StoredSend, reason: string): Promise<void> {
    const skipped = await this.db.campaignSend.updateMany({
      where: { id: send.id, workspaceId: send.workspaceId, state: 'reserved' },
      data: { state: 'skipped', reason },
    });
    if (skipped.count) await this.giveBack(send);
  }

  /**
   * Gives the step back (the campaign paused, sending is off, the mailbox stopped): the row goes so the step can be
   * reserved again, and the lead looks as it did before the plan.
   */
  async release(send: StoredSend): Promise<void> {
    const released = await this.db.campaignSend.deleteMany({
      where: { id: send.id, workspaceId: send.workspaceId, state: 'reserved' },
    });
    if (released.count) await this.giveBack(send);
    const intro = send.step === 0;
    await this.db.lead.updateMany({
      where: { id: send.leadId, workspaceId: send.workspaceId, reservedStep: send.step, nextStep: send.step },
      data: {
        reservedStep: send.step - 1,
        ...(intro ? { status: 'queued', mailboxId: null, startedDay: null } : {}),
      },
    });
  }

  /** Rows that use up the mailbox's day: everything reserved or sent (a skipped or failed step gives its slot back). */
  async reservedOn(workspaceId: string, mailboxId: string, day: string) {
    const rows = await this.db.campaignSend.findMany({
      where: { workspaceId, mailboxId, day, state: { in: ['reserved', 'sent'] } },
      select: { step: true },
    });
    return { total: rows.length, intros: rows.filter((row) => row.step === 0).length };
  }

  /** The latest moment a send from this mailbox is planned for or went on this day, so the gap rule holds across plans. */
  async lastDueAt(workspaceId: string, mailboxId: string, day: string): Promise<Date | undefined> {
    const last = await this.db.campaignSend.findFirst({
      where: { workspaceId, mailboxId, day, state: { in: ['reserved', 'sent'] } },
      select: { dueAt: true, sentAt: true },
      orderBy: { dueAt: 'desc' },
    });
    if (!last) return undefined;
    return last.sentAt && last.sentAt > last.dueAt ? last.sentAt : last.dueAt;
  }

  /** The Message-IDs of the steps already sent to this lead, oldest first, for a follow-up's References. */
  async sentMessageIds(ref: Pick<NewSend, 'workspaceId' | 'campaignId' | 'leadId'>): Promise<string[]> {
    const rows = await this.db.campaignSend.findMany({
      where: { workspaceId: ref.workspaceId, campaignId: ref.campaignId, leadId: ref.leadId, state: 'sent' },
      select: { messageId: true },
      orderBy: { step: 'asc' },
    });
    return rows.flatMap((row) => row.messageId ?? []);
  }

  /** Reservations whose job never finished within the limit, oldest first. */
  async staleReserved(before: Date, limit = 200): Promise<StoredSend[]> {
    return this.db.campaignSend.findMany({
      where: { state: 'reserved', dueAt: { lte: before } },
      orderBy: { dueAt: 'asc' },
      take: limit,
    });
  }

  dayOf(moment: Date, timeZone: string): string {
    return localDay(moment, timeZone).key;
  }

  // Only the call that moved the row out of 'reserved' gets here, so a taken email is given back at most once.
  private async giveBack(send: StoredSend): Promise<void> {
    if (!send.charged) return;
    // Rows from before billing periods were charged to the calendar month of their day.
    const period = send.chargedPeriod ?? send.day.slice(0, 7);
    await this.allowance.giveBackEmail({ sendId: send.id, workspaceId: send.workspaceId }, period);
  }
}
