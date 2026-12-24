import { createHash } from 'node:crypto';
import { DB, type Db, isUniqueViolation, type Mailbox } from '@leadoko/dal/db';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { acrossWorkspaces } from '../../db/tenancy.js';
import { QUEUES } from '../../queues/queue-names.js';
import { connectionKind } from '../../sending/adapters/adapter.js';
import type { ReplyTo } from '../../sending/outbound-email.js';
import { OutboundEmailsService } from '../../sending/outbound-emails.service.js';
import { sendJobOptions } from '../../sending/send-job.js';
import { inboundLimitFor, type ReplyRoom, replyBlockedBy, seedDailySendCap } from '../plan/caps.js';
import { deleteAt } from '../plan/deletion.js';
import { mailboxProfile } from '../plan/profile.js';
import { planReply } from '../plan/reply-plan.js';
import { topicFolder } from '../plan/topic-folder.js';
import { localDay } from '../shared/local-time.js';
import { SCHEDULE_LATE_LIMIT_MINUTES } from '../shared/pattern-limits.js';
import { signWarmupTurn } from '../shared/sign-off.js';
import { SeedRecordsService, type WarmupInbound } from './seed-records.service.js';

// A mailbox that received a warm-up email answers it in the same thread, sometimes (docs/warmup-patterns.md, Thread
// replies). The answer is itself a warm-up email with its own token, addressed back to the sender, so the sender
// treats it like any warm-up email it receives (rescue, read, file) and may answer again, up to 6 messages.

const DAY_MS = 86_400_000;
// The recipient's day of incoming warm-up mail: what arrived in the 12 hours before the reply and the 24 after it.
const INBOUND_BEFORE_MS = 12 * 60 * 60 * 1000;

type Replier = Pick<Mailbox, 'id' | 'workspaceId' | 'kind' | 'warmup'>;

type StoredReply = {
  workspaceId: string;
  fromId: string;
  toId: string;
  token: string;
  conversationId: string;
  turn: number;
  at: Date;
  dayKey: string;
  topic: string;
  timeZone: string;
};

@Injectable()
export class WarmupReplyService {
  private readonly logger = new Logger(WarmupReplyService.name);

  constructor(
    private readonly records: SeedRecordsService,
    private readonly outbound: OutboundEmailsService,
    @Inject(DB) private readonly db: Db,
    @InjectQueue(QUEUES.MAILBOX_SEND) private readonly sendQueue: Queue
  ) {}

  /** Plans the answer to one received warm-up email, or nothing. Safe to call twice: the answer is keyed by token. */
  async maybeReply(inbound: WarmupInbound, now: Date): Promise<'planned' | 'none'> {
    if (!inbound.warmupToken || !inbound.messageId) return 'none';
    const received = await this.records.receivedWarmup(inbound);
    if (!received?.conversationId || !received.fromMailboxId || !received.turn) return 'none';
    const conversation = await this.db.warmupConversation.findUnique({
      where: { id: received.conversationId },
      select: { topic: true, turns: true },
    });
    if (!conversation) return 'none';
    const facts = await this.records.planFacts(inbound);
    const replyer = inbound.mailboxId;
    const plan = planReply({
      token: inbound.warmupToken,
      turn: received.turn,
      turns: conversation.turns.length,
      recovery: facts.recovery,
      seedId: replyer,
      seedProfile: mailboxProfile(replyer),
      seedTimeZone: facts.timeZone,
      receivedAt: now,
      sentAt: received.sentAt,
    });
    const next = plan && conversation.turns[plan.turn - 1];
    if (!plan || !next) return 'none';

    const [me, them] = await acrossWorkspaces('a warm-up answer goes between two mailboxes of any workspaces', () =>
      Promise.all([
        this.db.mailbox.findFirst({
          where: { id: inbound.mailboxId },
          select: {
            id: true,
            workspaceId: true,
            address: true,
            displayName: true,
            provider: true,
            auth: true,
            kind: true,
            warmup: true,
          },
        }),
        this.db.mailbox.findFirst({
          where: { id: received.fromMailboxId },
          select: { id: true, workspaceId: true, address: true, kind: true },
        }),
      ])
    );
    if (!me || !them) return 'none';
    const token = createHash('sha256').update(`${inbound.warmupToken}:reply`).digest('hex').slice(0, 32);
    const dayKey = localDay(plan.at, facts.timeZone).key;
    const blocked = replyBlockedBy(await this.room(me, them, dayKey, plan.at));
    if (blocked) {
      this.logger.log({ mailboxId: replyer, reason: blocked }, 'Warm-up answer skipped: no room that day');
      return 'none';
    }
    const stored = await this.storeReply({
      workspaceId: me.workspaceId,
      fromId: me.id,
      toId: them.id,
      token,
      conversationId: received.conversationId,
      turn: plan.turn,
      at: plan.at,
      dayKey,
      topic: conversation.topic,
      timeZone: facts.timeZone,
    });
    if (!stored) return 'none';

    const key = `warmup:${token}`;
    await this.outbound.reserve({
      workspaceId: me.workspaceId,
      mailboxId: me.id,
      key,
      purpose: 'warmup',
      day: dayKey,
      sendBy: new Date(plan.at.getTime() + SCHEDULE_LATE_LIMIT_MINUTES * 60_000),
      email: {
        to: them.address,
        ...(me.displayName ? { fromName: me.displayName } : {}),
        subject: /^re:/i.test(next.subject) ? next.subject : `Re: ${next.subject}`,
        text: signWarmupTurn(next.body, me.displayName, me.address),
        headers: { 'X-Ref-Code': token },
        replyTo: this.threadOf(inbound, me),
      },
    });
    await this.sendQueue.add(
      'send',
      { key, workspaceId: me.workspaceId },
      { ...sendJobOptions(key), delay: Math.max(0, plan.at.getTime() - now.getTime()) }
    );
    this.logger.log({ mailboxId: replyer, turn: plan.turn, at: plan.at.toISOString() }, 'Warm-up answer planned');
    return 'planned';
  }

  /**
   * How busy both sides are on the reply's day (docs/warmup-patterns.md, Pairing rules): a reply counts towards the
   * replier's daily warm-up (its target, or a seed's own ceiling) and towards what the recipient may receive.
   */
  private async room(
    me: Replier,
    recipient: { id: string; kind: string },
    dayKey: string,
    at: Date
  ): Promise<ReplyRoom> {
    const recipientId = recipient.id;
    const [replierSendsThatDay, recipientReceives, recipientWeek] = await Promise.all([
      this.db.warmupMessage.count({ where: { workspaceId: me.workspaceId, fromMailboxId: me.id, dayKey } }),
      acrossWorkspaces('a mailbox receives warm-up mail from every workspace', () =>
        this.db.warmupMessage.count({
          where: {
            seedMailboxId: recipientId,
            sentAt: { gte: new Date(at.getTime() - INBOUND_BEFORE_MS), lt: new Date(at.getTime() + DAY_MS) },
          },
        })
      ),
      acrossWorkspaces('a mailbox sends warm-up mail into every workspace', () =>
        this.db.warmupMessage.count({
          where: { fromMailboxId: recipientId, sentAt: { gte: new Date(at.getTime() - 7 * DAY_MS) } },
        })
      ),
    ]);
    const replierDailyCap = me.kind === 'seed' ? seedDailySendCap(me.id) : (me.warmup?.target ?? 0);
    const recipientInboundLimit = inboundLimitFor(
      { id: recipientId, kind: recipient.kind === 'seed' ? 'seed' : 'client' },
      recipientWeek / 7
    );
    return { replierSendsThatDay, replierDailyCap, recipientReceives, recipientInboundLimit };
  }

  /** The answer's own warm-up record; false when it is stored already (this email was answered before). */
  private async storeReply(reply: StoredReply): Promise<boolean> {
    const { fromId, toId, token, at, topic, timeZone } = reply;
    try {
      await this.db.warmupMessage.create({
        data: {
          workspaceId: reply.workspaceId,
          fromMailboxId: fromId,
          seedMailboxId: toId,
          token,
          conversationId: reply.conversationId,
          turn: reply.turn,
          sentAt: at,
          dayKey: reply.dayKey,
          topic,
          folderName: topicFolder(toId, topic),
          deleteAt: deleteAt(token, at, mailboxProfile(toId), timeZone),
        },
      });
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  /** What makes each provider file the answer in the same conversation as the email it answers. */
  private threadOf(inbound: WarmupInbound, me: Pick<Mailbox, 'provider' | 'auth'>): ReplyTo {
    const parent = inbound.messageId ?? '';
    const kind = connectionKind(me);
    return {
      parentMessageId: parent,
      references: [...(inbound.references ?? []), parent].filter(Boolean),
      ...(kind === 'gmailApi' && inbound.threadId ? { gmailThreadId: inbound.threadId } : {}),
      ...(kind === 'graph' ? { graphMessageId: inbound.providerMessageId } : {}),
    };
  }
}
