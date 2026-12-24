import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { acrossWorkspaces } from '../../db/tenancy.js';
import { type Finding, selfCheck } from './self-check.js';

// The nightly look across the network (docs/warmup-patterns.md, Nightly self-check). Every finding is logged as a
// warning for us to see; a conversation used too often is also retired at once, the one fix that is always safe.

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

@Injectable()
export class WarmupSelfCheckService {
  private readonly logger = new Logger(WarmupSelfCheckService.name);

  constructor(@Inject(DB) private readonly db: Db) {}

  async run(now = new Date()): Promise<Finding[]> {
    const [week, targets] = await acrossWorkspaces('the nightly self-check looks at the whole warm-up network', () =>
      Promise.all([
        this.db.warmupMessage.findMany({
          where: { sentAt: { gte: new Date(now.getTime() - WEEK_MS), lt: new Date(now.getTime() + DAY_MS) } },
          select: { fromMailboxId: true, seedMailboxId: true, conversationId: true, sentAt: true, turn: true },
        }),
        this.db.mailbox.findMany({
          where: { kind: 'client', status: { in: ['warming', 'ready'] } },
          select: { id: true, warmup: true },
        }),
      ])
    );
    const recent = week.filter((m) => m.sentAt.getTime() > now.getTime() - DAY_MS);
    const firstMessages = week.filter((m) => m.turn === 1);
    const uses = new Map<string, number>();
    for (const m of firstMessages) uses.set(m.conversationId, (uses.get(m.conversationId) ?? 0) + 1);

    const findings = selfCheck({
      planned: recent.map((m) => ({ mailboxId: m.fromMailboxId, at: m.sentAt })),
      targets: targets.map((t) => ({ mailboxId: t.id, target: t.warmup?.target ?? 0 })),
      conversationUses: [...uses].map(([conversationId, n]) => ({ conversationId, uses: n })),
      pairs: firstMessages.map((m) => ({ from: m.fromMailboxId, to: m.seedMailboxId })),
    });
    for (const finding of findings) {
      if (finding.kind === 'conversation_reuse') await this.retire(finding.conversationId, now);
      this.logger.warn({ finding }, 'Warm-up self-check found a pattern');
    }
    if (!findings.length) this.logger.log({ emails: week.length }, 'Warm-up self-check found nothing');
    return findings;
  }

  private async retire(conversationId: string, now: Date): Promise<void> {
    await this.db.warmupConversation.updateMany({
      where: { id: conversationId, checked: true },
      data: { checked: false, retiredAt: now },
    });
  }
}
