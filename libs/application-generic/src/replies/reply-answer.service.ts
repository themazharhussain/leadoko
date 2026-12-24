import { DB, type Db } from '@leadoko/dal/db';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { isOverLimit } from '../auth/link-rate-limit.js';
import { AppError } from '../errors/error-codes.js';
import { signatureToAdd } from '../mailboxes/signatures/add-signature.js';
import { QUEUES } from '../queues/queue-names.js';
import { VALKEY } from '../queues/valkey.module.js';
import { connectionKind } from '../sending/adapters/adapter.js';
import { OutboundEmailsService } from '../sending/outbound-emails.service.js';
import { sendJobOptions } from '../sending/send-job.js';
import { DEFAULT_TIMEZONE } from '../warmup/plan/warmup-facts.service.js';
import { localDay } from '../warmup/shared/local-time.js';
import { AuditService } from '../workspaces/audit.service.js';
import { isWorkspacePaused } from '../workspaces/workspace-pause.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { ANSWER_WINDOW_SECONDS, ANSWERS_MAX_PER_WINDOW } from './limits.js';
import { RepliesService } from './replies.service.js';
import { answerKey, answerReplyTo, buildAnswerEmail } from './reply-answer.js';
import { answerSubject } from './reply-view.js';

// Answering a reply from Leadoko (docs/replies.md, Answering): the answer is reserved like every other email and
// queued for the engine's sender, which is the only code that talks to a mailbox. The api never sends anything.

@Injectable()
export class ReplyAnswerService {
  private readonly logger = new Logger(ReplyAnswerService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(VALKEY) private readonly valkey: Redis,
    @InjectQueue(QUEUES.MAILBOX_SEND) private readonly sendQueue: Queue,
    private readonly replies: RepliesService,
    private readonly outbound: OutboundEmailsService,
    private readonly audit: AuditService
  ) {}

  /** Reserves the answer under the reply's own key and queues one mailbox.send for it. */
  async answer(
    workspace: ActiveWorkspace,
    userId: string,
    replyId: string,
    body: string,
    requestId?: string,
    now = new Date()
  ): Promise<void> {
    const limitKey = `replies:answer:${workspace.id}`;
    if (await isOverLimit(this.valkey, limitKey, ANSWERS_MAX_PER_WINDOW, ANSWER_WINDOW_SECONDS)) {
      throw new AppError('RATE_LIMITED');
    }
    if (await isWorkspacePaused(this.db, workspace.id)) throw new AppError('WORKSPACE_PAUSED');
    const reply = await this.replies.owned(workspace, replyId);
    if (!reply.fromAddress) throw new AppError('REPLY_NO_ADDRESS');
    // The answer goes from the inbox the reply arrived in, so the person sees one conversation with one sender.
    const mailbox = await this.db.mailbox.findFirst({
      where: { id: reply.mailboxId, workspaceId: workspace.id },
      select: { id: true, address: true, displayName: true, signature: true, provider: true, auth: true },
    });
    if (!mailbox) throw new AppError('REPLY_MAILBOX_MISSING');

    const records = await this.replies.recordsFor(workspace, reply);
    const key = answerKey(reply.id);
    const email = buildAnswerEmail({
      to: reply.fromAddress,
      ...(mailbox.displayName ? { fromName: mailbox.displayName } : {}),
      subject: answerSubject(records.sentMessage),
      body,
      signature: signatureToAdd(mailbox),
      replyTo: answerReplyTo(reply, connectionKind(mailbox)),
    });
    const outcome = await this.outbound.reserve({
      workspaceId: workspace.id,
      mailboxId: mailbox.id,
      key,
      purpose: 'campaign',
      day: localDay(now, await this.timeZoneOf(workspace.id)).key,
      email,
    });
    // The reservation is the one answer this reply gets; a second press after a crash only finishes the bookkeeping.
    if (outcome === 'duplicate' && reply.answerKey) throw new AppError('REPLY_ALREADY_ANSWERED');
    await this.sendQueue.add('send', { key, workspaceId: workspace.id, mailboxId: mailbox.id }, sendJobOptions(key));
    await this.replies.markAnswered(workspace, userId, reply.id, key, now);
    await this.audit.record({
      workspaceId: workspace.id,
      userId,
      action: 'reply.answered',
      targetId: reply.id,
      details: { mailboxId: mailbox.id },
      requestId,
    });
    this.logger.log(
      { requestId, workspaceId: workspace.id, mailboxId: mailbox.id, replyId: reply.id },
      'Reply answer queued'
    );
  }

  private async timeZoneOf(workspaceId: string): Promise<string> {
    const workspace = await this.db.workspace.findUnique({ where: { id: workspaceId }, select: { timezone: true } });
    return workspace?.timezone ?? DEFAULT_TIMEZONE;
  }
}
