import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ProviderKeyStore } from '../provider-keys/provider-key-store.js';
import { isKeyRefusal } from '../providers/ai/key-refusal.js';
import { VALKEY } from '../queues/valkey.module.js';
import { claudeCostMicroUsd } from '../usage/costs.js';
import { UsageService } from '../usage/usage.service.js';
import { BOUNCE_AI, type BounceAi, type BounceAiFactory, isBounceAiOn } from './bounce-ai.js';
import { bounceReportHash, buildBouncePrompt, causeFromVerdict, parseBounceVerdict } from './bounce-ai-prompt.js';
import { BOUNCE_CAUSES, type BounceCause } from './bounce-cause.js';
import { InboundMessagesService } from './inbound-messages.service.js';
import { BOUNCE_AI_CACHE_DAYS, BOUNCE_AI_DAILY_MAX } from './limits.js';
import { type BounceCauseJob, parseBounceCauseJob } from './read-jobs.js';

// Handles bounce.classify: one stored bounce the word lists called `other`, asked of Claude off the read path
// (docs/sending.md, Bounce cause). Every way this can fail leaves the word-list cause in place.

const DAY_SECONDS = 24 * 60 * 60;
// Long enough for one question with its SDK retry; a crashed holder frees it on its own.
const ASKING_LOCK_MS = 60_000;
// Cached when Claude was asked and had no better answer, so that report is not paid for again either.
const NO_BETTER_CAUSE = 'none';

@Injectable()
export class BounceAiService {
  private readonly logger = new Logger(BounceAiService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(VALKEY) private readonly valkey: Redis,
    @Inject(BOUNCE_AI) private readonly makeAi: BounceAiFactory,
    private readonly keys: ProviderKeyStore,
    private readonly store: InboundMessagesService,
    @Optional() private readonly usage: UsageService | null = null
  ) {}

  async process(payload: unknown, jobId?: string): Promise<void> {
    const job = parseBounceCauseJob(payload);
    // Switched off after the job was queued: nothing is spent.
    if (!job || !isBounceAiOn(this.config)) return;
    // The key was removed after the job was queued: the word-list cause stays and the job ends, with no retry.
    const apiKey = await this.keys.find(job.workspaceId, 'anthropic');
    if (!apiKey) return;

    // Answers are kept per workspace: one paid for with another workspace's key is never handed out.
    const hash = `${job.workspaceId}:${bounceReportHash(job.report)}`;
    const cached = await this.valkey.get(cacheKey(hash));
    const ai = this.makeAi(apiKey, this.config.AI_MODEL_FAST);
    const cause = cached === null ? await this.ask(ai, job, hash, jobId) : cachedCause(cached);
    if (!cause) return;
    await this.store.setAiBounceCause(job.workspaceId, job.inboundId, cause);
  }

  private async ask(ai: BounceAi, job: BounceCauseJob, hash: string, jobId?: string): Promise<BounceCause | null> {
    const locked = await this.valkey.set(lockKey(hash), '1', 'PX', ASKING_LOCK_MS, 'NX');
    // Another job is asking about the same report right now; the retry reads its cached answer instead of paying.
    if (!locked) throw new Error('The same bounce report is being asked by another job');
    try {
      // A job holding the lock may have finished between our first look and taking it.
      const answeredMeanwhile = await this.valkey.get(cacheKey(hash));
      if (answeredMeanwhile !== null) return cachedCause(answeredMeanwhile);
      if (!(await this.withinDailyMax(job.workspaceId))) {
        this.logger.warn({ jobId, max: BOUNCE_AI_DAILY_MAX }, 'Bounce cause not asked: daily maximum reached');
        return null;
      }
      const answer = await ai.ask(buildBouncePrompt(job.report)).catch((error: unknown) => {
        if (!isKeyRefusal(error)) throw error;
        return null;
      });
      // The provider refused the key: the word-list cause stays and the job ends, with no retry.
      if (!answer) return null;
      const cause = causeFromVerdict(parseBounceVerdict(answer.text));
      await this.usage?.record({
        provider: 'claude',
        op: 'bounce_cause',
        workspaceId: job.workspaceId,
        costMicroUsd: claudeCostMicroUsd(answer.model, answer),
        result: cause ?? 'unchanged',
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
          cause: cause ?? 'unchanged',
        },
        'Bounce cause asked'
      );
      await this.valkey.set(cacheKey(hash), cause ?? NO_BETTER_CAUSE, 'EX', BOUNCE_AI_CACHE_DAYS * DAY_SECONDS);
      return cause;
    } finally {
      await this.valkey.del(lockKey(hash));
    }
  }

  // Counted before the call, so a failed call still counts: the cap bounds spend, never undercounts it.
  private async withinDailyMax(workspaceId: string, now = new Date()): Promise<boolean> {
    const key = `bounce-ai:asked:${workspaceId}:${now.toISOString().slice(0, 10)}`;
    const asked = await this.valkey.incr(key);
    if (asked === 1) await this.valkey.expire(key, 2 * DAY_SECONDS);
    return asked <= BOUNCE_AI_DAILY_MAX;
  }
}

function cacheKey(hash: string): string {
  return `bounce-ai:cause:${hash}`;
}

function lockKey(hash: string): string {
  return `bounce-ai:asking:${hash}`;
}

// A cached value is our own write, but read back tolerantly: anything unknown, or `other`, keeps the word-list cause.
function cachedCause(value: string): BounceCause | null {
  const known = (BOUNCE_CAUSES as readonly string[]).includes(value) && value !== 'other';
  return known ? (value as BounceCause) : null;
}
