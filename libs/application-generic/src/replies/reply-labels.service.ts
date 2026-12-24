import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ProviderKeyStore } from '../provider-keys/provider-key-store.js';
import { isKeyRefusal } from '../providers/ai/key-refusal.js';
import { VALKEY } from '../queues/valkey.module.js';
import { type InboundReceivedJob, parseInboundJob } from '../reading/read-jobs.js';
import { claudeCostMicroUsd } from '../usage/costs.js';
import { UsageService } from '../usage/usage.service.js';
import { REPLY_AI_DAILY_MAX } from './limits.js';
import { isReplyAiOn, REPLY_AI, type ReplyAiFactory } from './reply-ai.js';
import {
  buildReplyPrompt,
  labelFromVerdict,
  maskedReply,
  parseReplyVerdict,
  type ReplyLabel,
  type ReplyLabelSource,
  ruleLabel,
} from './reply-label.js';
import { CAMPAIGN_REPLY_FILTER } from './reply-view.js';

// Labels each reply to a campaign email (docs/sending.md, Labels). An opt-out is labelled at once by the word list;
// any other reply is asked of Claude off the read path, on reply.classify. Every way this can fail leaves the reply
// unlabelled, and an unlabelled reply shows exactly as it did before labels existed.

export const REPLY_LABEL_JOBS = Symbol('REPLY_LABEL_JOBS');

/** Queues reply.classify for a stored reply. The real one is a BullMQ queue; tests record the calls. */
export type ReplyLabelJobs = { ask(job: InboundReceivedJob): Promise<void> };

export type ReceivedOutcome = 'labelled' | 'queued' | 'skipped';

const DAY_SECONDS = 24 * 60 * 60;

type UnlabelledReply = { excerpt: string | null };

@Injectable()
export class ReplyLabelsService {
  private readonly logger = new Logger(ReplyLabelsService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(VALKEY) private readonly valkey: Redis,
    @Inject(REPLY_AI) private readonly makeAi: ReplyAiFactory,
    private readonly keys: ProviderKeyStore,
    @Inject(REPLY_LABEL_JOBS) private readonly jobs: ReplyLabelJobs,
    @Inject(DB) private readonly db: Db,
    @Optional() private readonly usage: UsageService | null = null
  ) {}

  /** inbound.received: an opt-out is labelled now, free; any other campaign reply with words is queued for Claude. */
  async received(payload: unknown): Promise<ReceivedOutcome> {
    const job = parseInboundJob(payload);
    if (!job) return 'skipped';
    const reply = await this.unlabelled(job);
    if (!reply) return 'skipped';
    const rule = ruleLabel(reply.excerpt ?? undefined);
    if (rule) {
      await this.store(job, rule, 'rules');
      return 'labelled';
    }
    // While off, or without the workspace's Anthropic key, no reply is ever queued, so nothing is spent and nothing waits.
    if (!reply.excerpt || !isReplyAiOn(this.config) || !(await this.keys.has(job.workspaceId, 'anthropic'))) {
      return 'skipped';
    }
    await this.jobs.ask(job);
    return 'queued';
  }

  /** reply.classify: asks Claude what one reply wants. */
  async process(payload: unknown, jobId?: string): Promise<void> {
    const job = parseInboundJob(payload);
    // Switched off after the job was queued: nothing is spent.
    if (!job || !isReplyAiOn(this.config)) return;
    // The key was removed after the job was queued: the reply stays unlabelled and the job ends, with no retry.
    const apiKey = await this.keys.find(job.workspaceId, 'anthropic');
    if (!apiKey) return;
    // Labelled meanwhile (a second job, a replay), or no words to read: nothing to ask.
    const reply = await this.unlabelled(job);
    if (!reply?.excerpt) return;
    if (!(await this.withinDailyMax(job.workspaceId))) {
      this.logger.warn({ jobId, max: REPLY_AI_DAILY_MAX }, 'Reply not labelled: daily maximum reached');
      return;
    }
    const answer = await this.makeAi(apiKey, this.config.AI_MODEL_FAST)
      .ask(buildReplyPrompt(maskedReply(reply.excerpt)))
      .catch((error: unknown) => {
        if (!isKeyRefusal(error)) throw error;
        return null;
      });
    // The provider refused the key: the reply stays unlabelled and the job ends, with no retry.
    if (!answer) {
      this.logger.warn({ jobId, workspaceId: job.workspaceId }, 'Reply not labelled: the Anthropic key was refused');
      return;
    }
    const label = labelFromVerdict(parseReplyVerdict(answer.text));
    await this.usage?.record({
      provider: 'claude',
      op: 'reply_label',
      workspaceId: job.workspaceId,
      costMicroUsd: claudeCostMicroUsd(answer.model, answer),
      result: label ?? 'unchanged',
      inputTokens: answer.inputTokens,
      outputTokens: answer.outputTokens,
    });
    this.logger.log(
      {
        jobId,
        workspaceId: job.workspaceId,
        inboundId: job.inboundId,
        model: answer.model,
        inputTokens: answer.inputTokens,
        outputTokens: answer.outputTokens,
        label: label ?? 'unchanged',
      },
      'Reply labelled'
    );
    if (label) await this.store(job, label, 'ai');
  }

  private unlabelled(job: InboundReceivedJob): Promise<UnlabelledReply | null> {
    return this.db.inboundMessage.findFirst({
      where: { ...this.where(job), ...CAMPAIGN_REPLY_FILTER, label: null },
      select: { excerpt: true },
    });
  }

  // Written once: a label already there (a second job, a replay) is never replaced.
  private async store(job: InboundReceivedJob, label: ReplyLabel, source: ReplyLabelSource): Promise<void> {
    await this.db.inboundMessage.updateMany({
      where: { ...this.where(job), label: null },
      data: { label, labelSource: source },
    });
  }

  private where(job: InboundReceivedJob) {
    return { id: job.inboundId, workspaceId: job.workspaceId };
  }

  // Counted before the call, so a failed call still counts: the cap bounds spend, never undercounts it.
  private async withinDailyMax(workspaceId: string, now = new Date()): Promise<boolean> {
    const key = `reply-ai:asked:${workspaceId}:${now.toISOString().slice(0, 10)}`;
    const asked = await this.valkey.incr(key);
    if (asked === 1) await this.valkey.expire(key, 2 * DAY_SECONDS);
    return asked <= REPLY_AI_DAILY_MAX;
  }
}
