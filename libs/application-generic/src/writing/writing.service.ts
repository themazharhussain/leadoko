import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { z } from 'zod';
import { isOverLimit } from '../auth/link-rate-limit.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AppError } from '../errors/error-codes.js';
import { ProviderKeyStore } from '../provider-keys/provider-key-store.js';
import { isKeyRefusal } from '../providers/ai/key-refusal.js';
import { type AiPrompt, LEAD_AI, type LeadAi, type LeadAiFactory } from '../providers/ai/lead-ai.js';
import { aiOffBecause, PaidCallGate } from '../providers/paid-call-gate.js';
import { VALKEY } from '../queues/valkey.module.js';
import { WRITING_MAX_PER_WINDOW, WRITING_WINDOW_SECONDS } from '../replies/limits.js';
import { RepliesService } from '../replies/replies.service.js';
import { sentEmailOf } from '../replies/reply-view.js';
import { claudeCostMicroUsd } from '../usage/costs.js';
import { UsageService } from '../usage/usage.service.js';
import type { UsageOp } from '../usage/usage-ledger.schema.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import type { EmailAskBody } from './writing-dto.js';
import {
  buildEmailPrompt,
  buildReplyPrompt,
  type EmailSuggestion,
  emailSuggestionSchema,
  parseSuggestion,
  plainEnglish,
  type ReplySuggestion,
  replySuggestionSchema,
} from './writing-prompts.js';

// "Write it for me" (docs/sending.md, Writing help): one Claude question per press, through the paid-call gate,
// validated with zod and written to the ledger. Off is a typed error the customer can read, never a silent blank.

@Injectable()
export class WritingService {
  private readonly logger = new Logger(WritingService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(VALKEY) private readonly valkey: Redis,
    private readonly gate: PaidCallGate,
    private readonly usage: UsageService,
    private readonly replies: RepliesService,
    private readonly keys: ProviderKeyStore,
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'AI_MODEL_FAST'>,
    @Inject(LEAD_AI) private readonly makeAi: LeadAiFactory
  ) {}

  async suggestEmail(workspace: ActiveWorkspace, ask: EmailAskBody): Promise<EmailSuggestion> {
    const prompt = buildEmailPrompt({ ...ask, businessName: await this.businessName(workspace.id) });
    const answer = await this.ask(workspace, 'write_email', prompt, emailSuggestionSchema);
    return { subject: plainEnglish(answer.subject), body: plainEnglish(answer.body) };
  }

  async suggestReply(workspace: ActiveWorkspace, replyId: string): Promise<ReplySuggestion> {
    const reply = await this.replies.owned(workspace, replyId);
    const records = await this.replies.recordsFor(workspace, reply);
    const sent = sentEmailOf(records.sentMessage);
    const prompt = buildReplyPrompt({
      firstName: records.lead?.firstName ?? '',
      company: records.lead?.companyName ?? records.lead?.companyDomain ?? '',
      excerpt: reply.excerpt ?? '',
      sentSubject: sent.subject,
      sentBody: sent.body,
      businessName: await this.businessName(workspace.id),
    });
    const answer = await this.ask(workspace, 'write_reply', prompt, replySuggestionSchema);
    return { body: plainEnglish(answer.body) };
  }

  private async ask<T extends z.ZodType>(
    workspace: ActiveWorkspace,
    op: UsageOp,
    prompt: AiPrompt,
    schema: T
  ): Promise<z.infer<T>> {
    // Off and a missing key are said before the limit is counted, so a refused button never uses up the limit.
    if (this.gate.paidCallsOff) throw new AppError('WRITING_OFF', undefined, aiOffBecause());
    const apiKey = await this.keys.require(workspace.id, 'anthropic');
    const limitKey = `writing:${workspace.id}`;
    if (await isOverLimit(this.valkey, limitKey, WRITING_MAX_PER_WINDOW, WRITING_WINDOW_SECONDS)) {
      throw new AppError('RATE_LIMITED');
    }
    await this.gate.open('claude', workspace.id);
    let answer: Awaited<ReturnType<LeadAi['ask']>>;
    try {
      // The cheaper model: a short suggestion the customer reads and edits.
      answer = await this.makeAi(apiKey, this.config.AI_MODEL_FAST).ask(prompt, schema);
    } catch (error) {
      if (isKeyRefusal(error)) throw new AppError('PROVIDER_KEY_INVALID');
      this.logger.warn({ op, reason: error instanceof Error ? error.name : 'unknown' }, 'Claude did not answer');
      throw new AppError('WRITING_FAILED');
    }
    const parsed = parseSuggestion(answer.text, schema);
    await this.usage.record({
      workspaceId: workspace.id,
      provider: 'claude',
      op,
      costMicroUsd: claudeCostMicroUsd(answer.model, answer),
      result: parsed ? 'answered' : 'unusable',
      inputTokens: answer.inputTokens,
      outputTokens: answer.outputTokens,
    });
    if (!parsed) throw new AppError('WRITING_FAILED');
    return parsed;
  }

  private async businessName(workspaceId: string): Promise<string> {
    return (await this.db.workspace.findUnique({ where: { id: workspaceId }, select: { name: true } }))?.name ?? '';
  }
}
