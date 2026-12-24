import { DB, type Db, type Mailbox } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../../db/tenancy.js';
import { domainOf, isSharedMailDomain } from '../../mailboxes/provider-detect.js';
import { BRAKE_BOUNCE_WINDOW_DAYS, BRAKE_WINDOW_DAYS, LIBRARY_REPEAT_DAYS } from '../shared/pattern-limits.js';
import { type Landings, seedInboundCap, seedIsHealthy } from './caps.js';
import type { DayPlanInput } from './day-plan.js';
import type { Provider, SeedCandidate } from './pairing.js';
import { pairMixFor } from './provider-split.js';

// Everything the daily planner needs to know about one client inbox (docs/warmup-patterns.md), read from the
// database. Seeds and the conversation library are shared by every workspace, so those reads look across them.

export type ClientInbox = Pick<
  Mailbox,
  'id' | 'workspaceId' | 'address' | 'displayName' | 'domainId' | 'status' | 'warmup' | 'health'
>;
export type SeedInbox = { id: string; workspaceId: string; address: string; provider: Provider };

export const DEFAULT_TIMEZONE = 'Europe/London';
const DAY_MS = 86_400_000;
// The least-used part of the library is all a day's plan can draw from; more would only cost memory.
const LIBRARY_WINDOW = 1000;
// A seed's day of incoming warm-up mail: what arrived in the last 12 hours and what is planned for the next 24, so
// mail planned this morning by other senders counts before it is sent.
const INBOUND_BEFORE_MS = 12 * 60 * 60 * 1000;
const INBOUND_AFTER_MS = DAY_MS;

const NO_LANDINGS: Landings = { inbox: 0, tab: 0, spam: 0, missing: 0 };

type Facts = Omit<DayPlanInput, 'now' | 'switches'> & { seedInboxes: Map<string, SeedInbox> };

@Injectable()
export class WarmupFactsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async timeZoneOf(workspaceId: string): Promise<string> {
    const workspace = await this.db.workspace.findUnique({ where: { id: workspaceId }, select: { timezone: true } });
    return workspace?.timezone ?? DEFAULT_TIMEZONE;
  }

  /** The seed mix this workspace warms up for: its stored provider split, else the default. */
  async providerMixOf(workspaceId: string): Promise<Record<Provider, number>> {
    const workspace = await this.db.workspace.findUnique({
      where: { id: workspaceId },
      select: { providerSplit: true },
    });
    return pairMixFor(workspace?.providerSplit);
  }

  async factsFor(inbox: ClientInbox, now: Date): Promise<Facts> {
    const [timeZone, providerMix, health, seeds, conversations, seenBySender] = await Promise.all([
      this.timeZoneOf(inbox.workspaceId),
      this.providerMixOf(inbox.workspaceId),
      this.health(inbox, now),
      this.seeds(inbox, now),
      this.library(),
      this.seenBy([inbox.id], now).then((seen) => seen.get(inbox.id) ?? new Map<string, number>()),
    ]);
    return {
      mailboxId: inbox.id,
      timeZone,
      rampDays: inbox.warmup?.day ?? 0,
      health,
      sendingCampaigns: inbox.status === 'ready',
      testing: inbox.status === 'testing',
      providerMix,
      seeds: seeds.candidates,
      seedInboxes: seeds.inboxes,
      conversations,
      seenBySender,
      // Filled in once the day's seeds are known (WarmupPlannerService.planInbox), as only those are needed.
      seenBySeed: new Map(),
    };
  }

  /**
   * The sending domain's MX, SPF and DMARC all pass its latest check (docs/connect.md). A shared address (gmail.com,
   * outlook.com) has no domain record of ours: its provider's records are always in place. Any other domain without a
   * record has not been checked yet, so it does not pass.
   */
  async dnsPassing(inbox: ClientInbox): Promise<boolean> {
    if (!inbox.domainId) return isSharedMailDomain(domainOf(inbox.address));
    const domain = await this.db.domain.findFirst({
      where: { id: inbox.domainId, workspaceId: inbox.workspaceId },
      select: { dns: true },
    });
    return domain?.dns?.state === 'passing' && domain.dns.mx === true;
  }

  /** Where this inbox's warm-up mail sent since `since` landed, for the placement test's verdict. */
  async landingsSince(inbox: ClientInbox, since: Date): Promise<Landings> {
    const landed = await this.landings(inbox, since);
    return { inbox: landed('inbox'), tab: landed('tab'), spam: landed('spam'), missing: landed('missing') };
  }

  private async landings(inbox: ClientInbox, since: Date): Promise<(placement: string) => number> {
    const rows = await this.db.warmupMessage.groupBy({
      by: ['placement'],
      where: {
        workspaceId: inbox.workspaceId,
        fromMailboxId: inbox.id,
        sentAt: { gte: since },
        placement: { in: ['inbox', 'tab', 'spam', 'missing'] },
      },
      _count: { _all: true },
    });
    return (placement) => rows.find((row) => row.placement === placement)?._count._all ?? 0;
  }

  /**
   * What the brakes judge: where this inbox's warm-up mail landed over 7 days, its bounces over 30 days, its last
   * standing, and its sending domain's records.
   */
  private async health(inbox: ClientInbox, now: Date): Promise<DayPlanInput['health']> {
    const since = new Date(now.getTime() - BRAKE_WINDOW_DAYS * DAY_MS);
    const bounceSince = new Date(now.getTime() - BRAKE_BOUNCE_WINDOW_DAYS * DAY_MS);
    const [count, sent, bounced, reputationBlocks, domain] = await Promise.all([
      this.landings(inbox, since),
      // Everything the mailbox sent (warm-up and campaigns) and the bounces that came back to it for them.
      this.db.outboundEmailRecord.count({
        where: { workspaceId: inbox.workspaceId, mailboxId: inbox.id, state: 'sent', sentAt: { gte: bounceSince } },
      }),
      this.db.inboundMessage.count({
        where: {
          workspaceId: inbox.workspaceId,
          mailboxId: inbox.id,
          kind: 'bounce',
          receivedAt: { gte: bounceSince },
        },
      }),
      this.db.inboundMessage.count({
        where: {
          workspaceId: inbox.workspaceId,
          mailboxId: inbox.id,
          kind: 'bounce',
          bounceCause: 'reputation_block',
          receivedAt: { gte: bounceSince },
        },
      }),
      inbox.domainId
        ? this.db.domain.findFirst({
            where: { id: inbox.domainId, workspaceId: inbox.workspaceId },
            select: { dns: true },
          })
        : null,
    ]);
    return {
      landings7d: { inbox: count('inbox'), tab: count('tab'), spam: count('spam'), missing: count('missing') },
      bounces30d: { sent, bounced },
      prior: {
        band: inbox.health?.band,
        heldUntil: inbox.health?.heldUntil,
        restUntil: inbox.health?.restUntil,
      },
      dnsFailingSince: domain?.dns?.failingSince,
      reputationBlocks30d: reputationBlocks,
      recoveryUntil: inbox.warmup?.recoveryUntil,
    };
  }

  /** Every seed that can receive today, with how often this inbox emailed each today and this week. */
  private async seeds(inbox: ClientInbox, now: Date) {
    const seeds = await acrossWorkspaces('warm-up seeds are shared by every workspace', () =>
      this.db.mailbox.findMany({
        where: { kind: 'seed', status: { notIn: ['paused', 'reconnect'] } },
        select: { id: true, workspaceId: true, address: true, provider: true, warmup: true, createdAt: true },
      })
    );
    const sent = await this.db.warmupMessage.findMany({
      where: {
        workspaceId: inbox.workspaceId,
        fromMailboxId: inbox.id,
        sentAt: { gte: new Date(now.getTime() - 7 * DAY_MS) },
      },
      select: { seedMailboxId: true, sentAt: true },
    });
    // Conversations seeds started with this inbox count for the pair too, so a pair stays at twice a week either way.
    const started = await acrossWorkspaces('seeds write to this inbox from their own workspace', () =>
      this.db.warmupMessage.findMany({
        where: { seedMailboxId: inbox.id, turn: 1, sentAt: { gte: new Date(now.getTime() - 7 * DAY_MS) } },
        select: { fromMailboxId: true, sentAt: true },
      })
    );
    const conversations = [
      ...sent.map((m) => ({ seed: m.seedMailboxId, sentAt: m.sentAt })),
      ...started.map((m) => ({ seed: m.fromMailboxId, sentAt: m.sentAt })),
    ];
    const dayStart = now.getTime() - DAY_MS;
    const traffic = await this.seedTraffic(
      seeds.map((seed) => seed.id),
      now
    );
    const candidates: SeedCandidate[] = seeds.map((seed) => {
      const mine = conversations.filter((m) => m.seed === seed.id);
      const since = seed.warmup?.startedAt ?? seed.createdAt ?? now;
      return {
        id: seed.id,
        provider: seed.provider as Provider,
        ageDays: Math.max(0, (now.getTime() - since.getTime()) / DAY_MS),
        sentToday: mine.filter((m) => m.sentAt.getTime() > dayStart).length,
        sentThisWeek: mine.length,
        receivedToday: traffic.received.get(seed.id) ?? 0,
        inboundLimit: seedInboundCap(seed.id),
        healthy: seedIsHealthy(traffic.landings.get(seed.id) ?? NO_LANDINGS),
      };
    });
    const inboxes = new Map<string, SeedInbox>(
      seeds.map((seed) => [
        seed.id,
        { id: seed.id, workspaceId: seed.workspaceId, address: seed.address, provider: seed.provider as Provider },
      ])
    );
    return { candidates, inboxes };
  }

  private async library() {
    const rows = await this.db.warmupConversation.findMany({
      where: { checked: true },
      select: { id: true, usedCount: true },
      orderBy: { usedCount: 'asc' },
      take: LIBRARY_WINDOW,
    });
    return rows.map((row) => ({ id: row.id, usedCount: row.usedCount }));
  }

  /**
   * When each thread was last seen in the repeat window by each of these mailboxes, as sender or receiver. Replies
   * live in the replier's workspace, so this looks across workspaces.
   */
  async seenBy(mailboxIds: string[], now: Date): Promise<Map<string, Map<string, number>>> {
    const since = new Date(now.getTime() - LIBRARY_REPEAT_DAYS * DAY_MS);
    const [sent, received] = await acrossWorkspaces('a thread is seen by mailboxes of every workspace', () =>
      Promise.all([
        this.db.warmupMessage.groupBy({
          by: ['fromMailboxId', 'conversationId'],
          where: { fromMailboxId: { in: mailboxIds }, sentAt: { gte: since } },
          _max: { sentAt: true },
        }),
        this.db.warmupMessage.groupBy({
          by: ['seedMailboxId', 'conversationId'],
          where: { seedMailboxId: { in: mailboxIds }, sentAt: { gte: since } },
          _max: { sentAt: true },
        }),
      ])
    );
    const rows = [
      ...sent.map((row) => ({ mailbox: row.fromMailboxId, conversation: row.conversationId, last: row._max.sentAt })),
      ...received.map((row) => ({
        mailbox: row.seedMailboxId,
        conversation: row.conversationId,
        last: row._max.sentAt,
      })),
    ];
    const seen = new Map<string, Map<string, number>>();
    for (const row of rows) {
      const threads = seen.get(row.mailbox) ?? new Map<string, number>();
      const at = row.last?.getTime() ?? 0;
      threads.set(row.conversation, Math.max(threads.get(row.conversation) ?? 0, at));
      seen.set(row.mailbox, threads);
    }
    return seen;
  }

  /**
   * Per seed: warm-up mail it receives around today from every sender, what it sent over 7 days, and where that
   * mail of its own landed (a seed whose mail lands in spam is not used).
   */
  private async seedTraffic(seedIds: string[], now: Date) {
    const [received, sent, landed] = await acrossWorkspaces('seeds receive from every workspace', () =>
      Promise.all([
        this.db.warmupMessage.groupBy({
          by: ['seedMailboxId'],
          where: {
            seedMailboxId: { in: seedIds },
            sentAt: {
              gte: new Date(now.getTime() - INBOUND_BEFORE_MS),
              lt: new Date(now.getTime() + INBOUND_AFTER_MS),
            },
          },
          _count: { _all: true },
        }),
        this.db.warmupMessage.groupBy({
          by: ['fromMailboxId'],
          where: { fromMailboxId: { in: seedIds }, sentAt: { gte: new Date(now.getTime() - 7 * DAY_MS) } },
          _count: { _all: true },
        }),
        this.db.warmupMessage.groupBy({
          by: ['fromMailboxId', 'placement'],
          where: {
            fromMailboxId: { in: seedIds },
            sentAt: { gte: new Date(now.getTime() - BRAKE_WINDOW_DAYS * DAY_MS) },
            placement: { in: ['inbox', 'tab', 'spam', 'missing'] },
          },
          _count: { _all: true },
        }),
      ])
    );
    const landings = new Map<string, Landings>();
    for (const row of landed) {
      const seen = landings.get(row.fromMailboxId) ?? { ...NO_LANDINGS };
      seen[row.placement as keyof Landings] = row._count._all;
      landings.set(row.fromMailboxId, seen);
    }
    return {
      received: new Map(received.map((row) => [row.seedMailboxId, row._count._all])),
      sent: new Map(sent.map((row) => [row.fromMailboxId, row._count._all])),
      landings,
    };
  }
}
