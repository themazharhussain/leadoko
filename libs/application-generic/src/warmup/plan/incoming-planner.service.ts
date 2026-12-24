import { createHash } from 'node:crypto';
import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { acrossWorkspaces } from '../../db/tenancy.js';
import { localDay } from '../shared/local-time.js';
import { inboundLimitFor, incomingCount, seedDailySendCap, seedNewDailyCap } from './caps.js';
import { type LibraryEntry, type Provider, pickConversation, pickSeeds, type SeedCandidate } from './pairing.js';
import { mailboxProfile } from './profile.js';
import { planSendTimes } from './schedule.js';
import type { ClientInbox, SeedInbox } from './warmup-facts.service.js';
import { WarmupFactsService } from './warmup-facts.service.js';
import { WarmupQueueService } from './warmup-queue.service.js';

// Two-way warm-up (docs/warmup-patterns.md): every day, seeds also start some conversations with a client inbox, so
// it is not always the one writing first. Each seed writes in its own hours, keeps 10 minutes between its emails,
// and stays inside its own daily ceilings; the client inbox stays inside what it may receive.

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export type IncomingInput = {
  inbox: ClientInbox;
  dayKey: string;
  target: number;
  seeds: SeedCandidate[];
  seedInboxes: Map<string, SeedInbox>;
  conversations: LibraryEntry[];
  // The workspace's share of seeds by provider (provider-split.ts); absent means the default mix.
  providerMix?: Record<Provider, number>;
  // What the client inbox saw in the repeat window, and what it already uses today.
  seenByInbox: ReadonlyMap<string, number>;
  usedToday: ReadonlySet<string>;
  // Seeds the inbox writes to itself today: never also written to by them the same day.
  outgoingSeedIds: ReadonlySet<string>;
  now: Date;
};

@Injectable()
export class IncomingPlannerService {
  private readonly logger = new Logger(IncomingPlannerService.name);

  constructor(
    private readonly facts: WarmupFactsService,
    private readonly queue: WarmupQueueService,
    @Inject(DB) private readonly db: Db
  ) {}

  /** Plans today's seed-started conversations for one client inbox; returns how many. Safe to run twice. */
  async planIncoming(input: IncomingInput): Promise<number> {
    const room = await this.inboxRoom(input);
    const wanted = Math.min(incomingCount(input.inbox.id, input.target), room);
    if (wanted <= 0) return 0;
    const seedIds = pickSeeds({
      senderId: `${input.inbox.id}:incoming`,
      dayKey: input.dayKey,
      count: wanted,
      seeds: input.seeds.filter((seed) => !input.outgoingSeedIds.has(seed.id)),
      mix: input.providerMix,
    });
    if (!seedIds.length) return 0;
    const seenBySeed = await this.facts.seenBy(
      seedIds.map((id) => input.seedInboxes.get(id)?.id).filter((id): id is string => !!id),
      input.now
    );
    const used = new Set(input.usedToday);
    let planned = 0;
    for (const seedId of seedIds) {
      const seed = input.seedInboxes.get(seedId);
      if (!seed) continue;
      const conversationId = pickConversation({
        candidates: input.conversations,
        seenBySender: seenBySeed.get(seedId) ?? new Map(),
        seenBySeed: input.seenByInbox,
        pickedToday: used,
        key: `${seedId}:incoming:${input.inbox.id}:${input.dayKey}`,
      });
      if (!conversationId) break;
      if (await this.startOne(seed, input, conversationId)) {
        used.add(conversationId);
        planned += 1;
      }
    }
    if (planned) this.logger.log({ mailboxId: input.inbox.id, planned }, 'Seeds start warm-up conversations');
    return planned;
  }

  // One seed writes first, at a time in its own working day, if it still has room in its own ceilings.
  private async startOne(seed: SeedInbox, input: IncomingInput, conversationId: string): Promise<boolean> {
    const timeZone = await this.facts.timeZoneOf(seed.workspaceId);
    const seedDay = localDay(input.now, timeZone).key;
    const sends = await this.db.warmupMessage.findMany({
      where: { workspaceId: seed.workspaceId, fromMailboxId: seed.id, dayKey: seedDay },
      select: { sentAt: true, turn: true },
    });
    const seedId = seed.id;
    if (sends.length >= seedDailySendCap(seedId)) return false;
    if (sends.filter((m) => m.turn === 1).length >= seedNewDailyCap(seedId)) return false;
    const [at] = planSendTimes({
      mailboxId: seedId,
      dayKey: seedDay,
      timeZone,
      profile: mailboxProfile(seedId),
      count: 1,
      notBefore: input.now,
      busy: sends.map((m) => m.sentAt),
      key: input.inbox.id,
    });
    if (!at) return false;
    const token = createHash('sha256').update(`${seedId}:${input.inbox.id}:${seedDay}:incoming`).digest('hex');
    return this.queue.queueFirstEmail({
      from: seed,
      to: input.inbox,
      conversationId,
      at,
      dayKey: seedDay,
      token: token.slice(0, 32),
      now: input.now,
    });
  }

  // What the client inbox may still receive today: twice what it sends, less what is already on its way.
  private async inboxRoom(input: IncomingInput): Promise<number> {
    const received = await acrossWorkspaces('a client inbox receives warm-up mail from every workspace', () =>
      this.db.warmupMessage.count({
        where: {
          seedMailboxId: input.inbox.id,
          sentAt: { gte: new Date(input.now.getTime() - 12 * HOUR_MS), lt: new Date(input.now.getTime() + DAY_MS) },
        },
      })
    );
    return inboundLimitFor({ id: input.inbox.id, kind: 'client' }, input.target) - received;
  }
}
