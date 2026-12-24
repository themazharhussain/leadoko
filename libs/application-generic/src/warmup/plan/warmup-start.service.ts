import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { acrossWorkspaces } from '../../db/tenancy.js';
import { MailboxNewsService } from '../../health/mailbox-news.service.js';

// Warm-up starts by itself (warmup.md §3, decided 3 Nov 2026): a connected client inbox runs the 3-day placement test,
// and where its mail lands sets the day warm-up starts on (placement-test.ts). Nobody has to press anything.
// An inbox whose login is failing waits until it signs in again; a paused one is not "connected", so it stays put.

@Injectable()
export class WarmupStartService {
  private readonly logger = new Logger(WarmupStartService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly news: MailboxNewsService
  ) {}

  /** Starts the placement test on every connected client inbox; returns how many started. */
  async startConnected(now = new Date()): Promise<number> {
    const waiting = await acrossWorkspaces('warm-up starts for every newly connected client inbox', () =>
      this.db.mailbox.findMany({
        where: { kind: 'client', status: 'connected', authFailingSince: null },
        select: { id: true, workspaceId: true },
      })
    );
    let started = 0;
    for (const inbox of waiting) {
      // Claimed by its status, so two engines starting at the same moment start each inbox once.
      // One statement, so the status claim, the test and the cleared plan day change together.
      const test = JSON.stringify({ test: { startedAt: now, daysPlanned: 0 } });
      const moved = await this.db.$executeRaw`UPDATE "mailboxes"
        SET "status" = 'testing',
          "warmup" = (COALESCE("warmup", '{}'::jsonb) || ${test}::jsonb) - 'plannedDay',
          "updatedAt" = now()
        WHERE "id" = ${inbox.id}::uuid AND "workspaceId" = ${inbox.workspaceId}::uuid AND "status" = 'connected'`;
      if (!moved) continue;
      started += 1;
      this.logger.log({ mailboxId: inbox.id }, 'Warm-up started with the placement test');
      await this.news.warmupStarted(inbox, now);
    }
    return started;
  }
}
