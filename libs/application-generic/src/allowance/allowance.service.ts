import { DB, type Db, isUniqueViolation } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { periodKeyOf, sendingAllowed, TRIAL_PERIOD_KEY } from '../billing/billing-rules.js';
import { newTrialAccount } from '../billing/trial.js';
import { DEFAULT_EMAIL_ALLOWANCE } from './plans.js';

// The email allowance (outreach.md §8, docs/billing.md): every campaign email counts against the workspace's current
// period, which is its free trial or the paid month that started on its billing date. The billing account (written by
// Stripe's webhooks) says which period it is and whether sending is allowed at all; this service only counts.
// No transactions: a period row moves by one conditional $inc, and the ledger row is written after it.

export type AllowanceBalance = {
  // The period the emails count against: 'trial', or the day the paid month started ('2026-11-19').
  month: string;
  allowance: number;
  used: number;
  // What can still go out now: 0 whenever sending is not allowed (trial over, unpaid, cancelled).
  remaining: number;
  // Company searches started today, against the daily search cap.
  searchesToday: number;
  canSend: boolean;
  // When this period's emails start again or run out: the next billing date, or the trial's end.
  resetsAt?: Date;
};

// The campaign step an email belongs to: its `sends` row. `period` is the one it was taken from, for giving it back.
export type EmailRef = { sendId: string; workspaceId: string };

type Period = { key: string; allowance: number; canSend: boolean; resetsAt?: Date };

@Injectable()
export class AllowanceService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** The current period's emails, its row made the first time it is asked for. */
  async balance(workspaceId: string, now = new Date(), day?: string): Promise<AllowanceBalance> {
    const period = await this.currentPeriod(workspaceId, now);
    const row = await this.periodRow(workspaceId, period);
    const allowance = row.allowance;
    const left = row.remaining;
    const searchesToday = day && row.day === day ? row.usedToday : 0;
    return {
      month: period.key,
      allowance,
      used: allowance - left,
      remaining: period.canSend ? left : 0,
      searchesToday,
      canSend: period.canSend,
      resetsAt: period.resetsAt,
    };
  }

  /**
   * Takes one email from the current period, atomically, only while sending is allowed and one remains. Returns the
   * period it came from, for giving it back, or null when nothing may be sent.
   */
  async takeEmail(email: EmailRef, now = new Date()): Promise<string | null> {
    const period = await this.currentPeriod(email.workspaceId, now);
    if (!period.canSend) return null;
    await this.periodRow(email.workspaceId, period);
    const taken = await this.db.allowanceAccount.updateMany({
      where: { workspaceId: email.workspaceId, month: period.key, remaining: { gte: 1 } },
      data: { remaining: { decrement: 1 } },
    });
    if (taken.count === 0) return null;
    await this.db.allowanceEntry.create({
      data: { workspaceId: email.workspaceId, sendId: email.sendId, type: 'email', amount: -1, month: period.key },
    });
    return period.key;
  }

  /** Gives back an email that never went, to the period it was taken from. The caller makes sure this happens once. */
  async giveBackEmail(email: EmailRef, period: string): Promise<void> {
    await this.db.allowanceAccount.updateMany({
      where: { workspaceId: email.workspaceId, month: period },
      data: { remaining: { increment: 1 } },
    });
    await this.db.allowanceEntry.create({
      data: { workspaceId: email.workspaceId, sendId: email.sendId, type: 'email_back', amount: 1, month: period },
    });
  }

  /** A bigger plan mid-month: the extra emails are added to the current period at once. */
  async addEmails(workspaceId: string, period: string, emails: number): Promise<void> {
    if (emails <= 0) return;
    await this.db.allowanceAccount.updateMany({
      where: { workspaceId, month: period },
      data: { allowance: { increment: emails }, remaining: { increment: emails } },
    });
    await this.db.allowanceEntry.create({ data: { workspaceId, type: 'pack', amount: emails, month: period } });
  }

  /** Counts one company search against today's cap; the day counter starts again when the day has changed. */
  async countSearch(workspaceId: string, day: string, now = new Date()): Promise<void> {
    const period = await this.currentPeriod(workspaceId, now);
    await this.periodRow(workspaceId, period);
    // A row that has never counted a search has day null, which `not: day` would skip in SQL.
    await this.db.allowanceAccount.updateMany({
      where: { workspaceId, month: period.key, OR: [{ day: null }, { day: { not: day } }] },
      data: { day, usedToday: 0 },
    });
    await this.db.allowanceAccount.updateMany({
      where: { workspaceId, month: period.key },
      data: { usedToday: { increment: 1 } },
    });
  }

  /** A search that cost nothing (Hunter found nobody, or was down) leaves today's cap as it was. */
  async uncountSearch(workspaceId: string, day: string, now = new Date()): Promise<void> {
    const period = await this.currentPeriod(workspaceId, now);
    await this.db.allowanceAccount.updateMany({
      where: { workspaceId, month: period.key, day, usedToday: { gte: 1 } },
      data: { usedToday: { decrement: 1 } },
    });
  }

  // The workspace's billing account says which period it is; a workspace from before billing starts its trial now.
  private async currentPeriod(workspaceId: string, now: Date): Promise<Period> {
    const account = await this.upsertKeeping(
      () =>
        this.db.billingAccount.upsert({
          where: { workspaceId },
          create: newTrialAccount(workspaceId, now),
          update: {},
        }),
      () => this.db.billingAccount.findFirst({ where: { workspaceId } })
    );
    const key = periodKeyOf(account);
    const onTrial = key === TRIAL_PERIOD_KEY;
    return {
      key,
      allowance: onTrial ? account.trialEmails : (account.emailsPerMonth ?? DEFAULT_EMAIL_ALLOWANCE),
      canSend: sendingAllowed(account, now),
      resetsAt: onTrial ? account.trialEndsAt : (account.periodEnd ?? undefined),
    };
  }

  private async periodRow(workspaceId: string, period: Period) {
    return this.upsertKeeping(
      () =>
        this.db.allowanceAccount.upsert({
          where: { workspaceId_month: { workspaceId, month: period.key }, workspaceId },
          create: {
            workspaceId,
            month: period.key,
            allowance: period.allowance,
            remaining: period.allowance,
            packs: 0,
          },
          update: {},
        }),
      () => this.db.allowanceAccount.findFirst({ where: { workspaceId, month: period.key } })
    );
  }

  // An upsert that loses a race to the same insert answers P2002: the winner's row is the one to read.
  private async upsertKeeping<T>(upsert: () => Promise<T>, read: () => Promise<T | null>): Promise<T> {
    try {
      return await upsert();
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const row = await read();
      if (!row) throw error;
      return row;
    }
  }
}
