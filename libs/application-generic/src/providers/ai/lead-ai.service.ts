import { Inject, Injectable, Logger } from '@nestjs/common';
import type { z } from 'zod';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { AppError } from '../../errors/error-codes.js';
import { ProviderKeyStore } from '../../provider-keys/provider-key-store.js';
import { claudeCostMicroUsd } from '../../usage/costs.js';
import { UsageService } from '../../usage/usage.service.js';
import type { UsageOp } from '../../usage/usage-ledger.schema.js';
import type { Attribution } from '../attribution.js';
import { PaidCallGate } from '../paid-call-gate.js';
import { isKeyRefusal } from './key-refusal.js';
import { type AiPrompt, LEAD_AI, type LeadAi, type LeadAiFactory } from './lead-ai.js';
import {
  buildIntroPrompt,
  buildOpeningLinesPrompt,
  buildPickPersonPrompt,
  buildPlanPrompt,
  buildScorePrompt,
  type Candidate,
  type CompanyFacts,
  companyScoreSchema,
  introChoiceSchema,
  type LeadFacts,
  openingLinesSchema,
  parseAnswer,
  personChoiceSchema,
  type SearchPlan,
  searchPlanSchema,
  validPersonChoice,
} from './lead-prompts.js';

// Every Claude question lead finding asks, with the workspace's own Anthropic key, through the gate, validated with zod
// and written to the ledger. Planning a brief is something a person asked for, so with no key it is refused with
// ANTHROPIC_KEY_MISSING. The rest (scoring, ranking, opening lines) is background work: with no key, or when the AI
// is off or did not answer, a method answers null and callers carry on without it (outreach.md §10: keep taking from
// the scored waiting list, never pause a brief for it).

@Injectable()
export class LeadAiService {
  private readonly logger = new Logger(LeadAiService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'PAID_CALLS_DISABLED' | 'AI_MODEL_SMART'>,
    private readonly keys: ProviderKeyStore,
    private readonly gate: PaidCallGate,
    private readonly usage: UsageService,
    @Inject(LEAD_AI) private readonly makeAi: LeadAiFactory
  ) {}

  /** outreach.md §4: the brief, or a change to its plan, as a search plan. */
  planBrief(text: string, who: Attribution, current?: SearchPlan, editNote?: string): Promise<SearchPlan | null> {
    return this.ask('plan', buildPlanPrompt(text, current, editNote), searchPlanSchema, who, true);
  }

  /** outreach.md §5: a company's fit, once, when it joins the waiting list. */
  scoreCompany(briefText: string, summary: string, company: CompanyFacts, who: Attribution) {
    return this.ask('score', buildScorePrompt(briefText, summary, company), companyScoreSchema, who);
  }

  /** outreach.md §9: the shortlist's indexes, best first, or null when Claude named one we did not offer. */
  async rankPeople(summary: string, roles: SearchPlan['targetRoles'], candidates: Candidate[], who: Attribution) {
    if (candidates.length < 2) return candidates.map((candidate) => candidate.index);
    const choice = await this.ask(
      'pick_person',
      buildPickPersonPrompt(summary, roles, candidates),
      personChoiceSchema,
      who
    );
    if (!choice || !validPersonChoice(choice, candidates.length)) return null;
    return choice.ranked.map((position) => candidates[position]?.index ?? 0);
  }

  /** outreach.md §6: 1 to 2 personal opening lines, or null to send without them. */
  async openingLines(briefText: string, lead: LeadFacts, who: Attribution): Promise<string[] | null> {
    const answer = await this.ask('opening_lines', buildOpeningLinesPrompt(briefText, lead), openingLinesSchema, who);
    return answer?.lines ?? null;
  }

  /** outreach.md §6: which intro suits the company, as an index into `variants`; null means the first. */
  async pickIntro(
    summary: string,
    company: CompanyFacts,
    variants: string[],
    who: Attribution
  ): Promise<number | null> {
    if (variants.length < 2) return null;
    const answer = await this.ask('pick_intro', buildIntroPrompt(summary, company, variants), introChoiceSchema, who);
    return answer && answer.variant < variants.length ? answer.variant : null;
  }

  private async ask<T extends z.ZodType>(
    op: UsageOp,
    prompt: AiPrompt,
    schema: T,
    who: Attribution,
    keyRequired = false
  ): Promise<z.infer<T> | null> {
    if (this.config.PAID_CALLS_DISABLED) return null;
    const apiKey = keyRequired
      ? await this.keys.require(who.workspaceId, 'anthropic')
      : await this.keys.find(who.workspaceId, 'anthropic');
    if (!apiKey) return null;
    await this.gate.open('claude', who.workspaceId);
    let answer: Awaited<ReturnType<LeadAi['ask']>>;
    try {
      answer = await this.makeAi(apiKey, this.config.AI_MODEL_SMART).ask(prompt, schema);
    } catch (error) {
      this.logger.warn({ op, reason: error instanceof Error ? error.name : 'unknown' }, 'Claude did not answer');
      if (keyRequired && isKeyRefusal(error)) throw new AppError('PROVIDER_KEY_INVALID');
      return null;
    }
    const parsed = parseAnswer(answer.text, schema);
    await this.usage.record({
      ...who,
      provider: 'claude',
      op,
      costMicroUsd: claudeCostMicroUsd(answer.model, answer),
      result: parsed ? 'answered' : 'unusable',
      inputTokens: answer.inputTokens,
      outputTokens: answer.outputTokens,
    });
    return parsed;
  }
}
