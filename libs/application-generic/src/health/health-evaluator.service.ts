import { DB, type Db, type Mailbox } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';
import { pausedWorkspaceIds } from '../workspaces/workspace-pause.js';
import { BRAKE_BOUNCE_WINDOW_DAYS } from './brake-limits.js';
import { brakesFor } from './brakes.js';
import { HealthStateService } from './health-state.service.js';

// The nightly look at every ready inbox (docs/outreach.md, Health): its bounces over 30 days, its sending domain's
// records and its last standing go through the brakes (brakes.ts), and HealthStateService stores the verdict and
// tells the owners about any change.

const DAY_MS = 86_400_000;

@Injectable()
export class HealthEvaluatorService {
  private readonly logger = new Logger(HealthEvaluatorService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly state: HealthStateService
  ) {}

  /** Evaluates every ready client inbox of every workspace that is not paused; returns how many were looked at. */
  async evaluateAll(now = new Date()): Promise<number> {
    const inboxes = await acrossWorkspaces('the nightly health check covers every ready inbox', () =>
      this.db.mailbox.findMany({
        where: { kind: 'client', status: 'ready' },
        select: { id: true, workspaceId: true, address: true, displayName: true, domainId: true, health: true },
      })
    );
    const paused = await pausedWorkspaceIds(this.db);
    let looked = 0;
    for (const inbox of inboxes) {
      if (paused.has(inbox.workspaceId)) continue;
      try {
        await this.evaluate(inbox, now);
        looked += 1;
      } catch (error) {
        this.logger.error({ err: error, mailboxId: inbox.id }, 'Mailbox health could not be evaluated');
      }
    }
    return looked;
  }

  private async evaluate(inbox: EvaluatedInbox, now: Date) {
    const since = new Date(now.getTime() - BRAKE_BOUNCE_WINDOW_DAYS * DAY_MS);
    const where = { workspaceId: inbox.workspaceId, mailboxId: inbox.id };
    const [sent, bounced, reputationBlocks, domain] = await Promise.all([
      this.db.outboundEmailRecord.count({
        where: { ...where, state: 'sent', purpose: 'campaign', sentAt: { gte: since } },
      }),
      this.db.inboundMessage.count({ where: { ...where, kind: 'bounce', receivedAt: { gte: since } } }),
      this.db.inboundMessage.count({
        where: { ...where, kind: 'bounce', bounceCause: 'reputation_block', receivedAt: { gte: since } },
      }),
      inbox.domainId
        ? this.db.domain.findFirst({
            where: { id: inbox.domainId, workspaceId: inbox.workspaceId },
            select: { dns: true },
          })
        : null,
    ]);
    const brakes = brakesFor({
      bounces30d: { sent, bounced },
      prior: { band: inbox.health?.band, heldUntil: inbox.health?.heldUntil, restUntil: inbox.health?.restUntil },
      dnsFailingSince: domain?.dns?.failingSince,
      reputationBlocks30d: reputationBlocks,
      now,
    });
    await this.state.apply(inbox, brakes, now);
  }
}

type EvaluatedInbox = Pick<Mailbox, 'id' | 'workspaceId' | 'address' | 'displayName' | 'domainId' | 'health'>;
