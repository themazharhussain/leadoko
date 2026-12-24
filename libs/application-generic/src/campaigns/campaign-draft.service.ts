import { createHash } from 'node:crypto';
import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { isOverLimit } from '../auth/link-rate-limit.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AppError } from '../errors/error-codes.js';
import { ProviderKeyStore } from '../provider-keys/provider-key-store.js';
import { isKeyRefusal } from '../providers/ai/key-refusal.js';
import { LEAD_AI, type LeadAi, type LeadAiFactory } from '../providers/ai/lead-ai.js';
import { HunterClient } from '../providers/hunter/hunter.client.js';
import type { DiscoverFilters } from '../providers/hunter/hunter-api.js';
import { aiOffBecause, PaidCallGate } from '../providers/paid-call-gate.js';
import { VALKEY } from '../queues/valkey.module.js';
import { claudeCostMicroUsd } from '../usage/costs.js';
import { UsageService } from '../usage/usage.service.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { plainEnglish } from '../writing/writing-prompts.js';
import {
  buildDraftPrompt,
  campaignDraftAnswerSchema,
  canCount,
  KIND_OF_BUSINESS_QUESTION,
  parseDraft,
  readDraftAnswer,
} from './campaign-draft.js';
import type { CampaignDraftAsk, CampaignDraftReply } from './campaign-dto.js';
import { aimsAtOwners, SMALL_BUSINESS_HEADCOUNTS, tidySearch, widerSearches } from './draft-search.js';

// "Tell us about your campaign" (docs/sending.md, Draft): one Claude question per press through the paid-call
// gate, validated with zod and written to the ledger, then a free Discover count for an honest "about N
// businesses". Nothing is saved here: the customer reads the draft, changes it, and saves it as a campaign.

// Drafting costs money; nobody describes more campaigns than this in an hour by hand.
const DRAFTS_PER_HOUR = 30;
const HOUR_SECONDS = 3600;
// The same words in the same workspace get the same answer for a day, so asking twice never gives two plans.
const SAME_ANSWER_SECONDS = 24 * HOUR_SECONDS;
const DRAFT_ATTEMPTS = 2;
// Fewer businesses than this and the search is widened (draft-search.ts widerSearches).
const WIDEN_BELOW = 30;

@Injectable()
export class CampaignDraftService {
  private readonly logger = new Logger(CampaignDraftService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(VALKEY) private readonly valkey: Redis,
    private readonly gate: PaidCallGate,
    private readonly usage: UsageService,
    private readonly hunter: HunterClient,
    private readonly keys: ProviderKeyStore,
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'AI_MODEL_SMART'>,
    @Inject(LEAD_AI) private readonly makeAi: LeadAiFactory
  ) {}

  async draft(workspace: ActiveWorkspace, ask: CampaignDraftAsk): Promise<CampaignDraftReply> {
    // Off and a missing key are said before the limit is counted, so a refused button never uses up the limit.
    if (this.gate.paidCallsOff) throw new AppError('DRAFT_UNAVAILABLE', undefined, aiOffBecause());
    const ai = this.makeAi(await this.keys.require(workspace.id, 'anthropic'), this.config.AI_MODEL_SMART);
    const { name: businessName, sells } = await this.sender(workspace.id);
    const prompt = buildDraftPrompt({ ...ask, businessName, sells });
    const sameKey = sameAnswerKey(workspace.id, prompt);
    const remembered = await this.valkey.get(sameKey);
    if (remembered) return JSON.parse(remembered) as CampaignDraftReply;
    if (await isOverLimit(this.valkey, `campaigns:draft:${workspace.id}`, DRAFTS_PER_HOUR, HOUR_SECONDS)) {
      throw new AppError('RATE_LIMITED');
    }
    await this.gate.open('claude', workspace.id);
    // An answer our checks refuse (a field too long, a missing one) is asked for once more before it is an error.
    let result: ReturnType<typeof readDraftAnswer> = null;
    for (let attempt = 1; attempt <= DRAFT_ATTEMPTS && !result; attempt += 1) {
      result = await this.askOnce(workspace.id, ai, prompt);
    }
    if (!result) throw new AppError('DRAFT_FAILED');
    let reply: CampaignDraftReply =
      result.outcome === 'draft' ? await this.plan(workspace.id, ask.said, result) : result;
    // No kind of business left once tidied (only generic words): the question, never a count of everyone.
    if (reply.outcome === 'draft' && !reply.searched.industries.length && !reply.searched.keywords.length) {
      reply = { outcome: 'question', message: KIND_OF_BUSINESS_QUESTION };
    }
    await this.valkey.set(sameKey, JSON.stringify(reply), 'EX', SAME_ANSWER_SECONDS);
    return reply;
  }

  /** One question to Claude, written to the ledger; the checked answer, or null when it is unusable. */
  private async askOnce(
    workspaceId: string,
    ai: LeadAi,
    prompt: ReturnType<typeof buildDraftPrompt>
  ): Promise<ReturnType<typeof readDraftAnswer>> {
    let answer: Awaited<ReturnType<LeadAi['ask']>>;
    try {
      answer = await ai.ask(prompt, campaignDraftAnswerSchema, { temperature: 0 });
    } catch (error) {
      if (isKeyRefusal(error)) throw new AppError('PROVIDER_KEY_INVALID');
      this.logger.warn({ reason: error instanceof Error ? error.name : 'unknown' }, 'Claude did not answer');
      throw new AppError('DRAFT_FAILED');
    }
    const parsed = parseDraft(answer.text);
    const result = parsed ? readDraftAnswer(parsed) : null;
    await this.usage.record({
      workspaceId,
      provider: 'claude',
      op: 'draft_campaign',
      costMicroUsd: claudeCostMicroUsd(answer.model, answer),
      result: result ? result.outcome : 'unusable',
      inputTokens: answer.inputTokens,
      outputTokens: answer.outputTokens,
    });
    return result;
  }

  /**
   * The plan the customer sees: its search tidied by our rules (draft-search.ts), counted, and widened step by step
   * while it finds too few, so a narrow guess never shows "2" when a plainer search finds 18.
   */
  private async plan(
    workspaceId: string,
    said: string,
    result: Extract<NonNullable<ReturnType<typeof readDraftAnswer>>, { outcome: 'draft' }>
  ): Promise<CampaignDraftReply> {
    const base = await this.hunterFilters(workspaceId, result);
    let search = tidySearch(base.filters, said, result.fields.place, base.fromHunter);
    let estimate: number | null = null;
    // Aimed at owners, small businesses first, so the list does not open with national brands; only while it still
    // finds enough, since Hunter does not know the size of many small businesses.
    if (aimsAtOwners(result.fields) && !search.headcounts.length) {
      const small = { ...search, headcounts: SMALL_BUSINESS_HEADCOUNTS };
      const smallCount = await this.estimate(workspaceId, small);
      if (smallCount !== null && smallCount >= WIDEN_BELOW) {
        search = small;
        estimate = smallCount;
      }
    }
    estimate ??= await this.estimate(workspaceId, search);
    let widened = false;
    for (const wider of widerSearches(search)) {
      if (estimate === null || estimate >= WIDEN_BELOW) break;
      const count = await this.estimate(workspaceId, wider);
      if (count !== null && count > estimate) {
        search = wider;
        estimate = count;
        widened = true;
      }
    }
    return {
      outcome: 'draft',
      ...result.fields,
      subject: plainEnglish(result.fields.subject),
      body: plainEnglish(result.fields.body),
      estimate,
      widened,
      why: result.why,
      searched: {
        industries: search.industries,
        keywords: search.keywords,
        places: [...search.cities, ...search.countries],
      },
    };
  }

  /**
   * Hunter's own exact filters for the plan's search sentence (decided 6 Nov 2026: Claude guessed broad industries
   * such as "Retail" where Hunter picks "Retail Groceries"), with Claude's places when Hunter found none. Claude's own
   * filters when Hunter could not read the sentence or is unreachable.
   */
  private async hunterFilters(
    workspaceId: string,
    result: Extract<NonNullable<ReturnType<typeof readDraftAnswer>>, { outcome: 'draft' }>
  ): Promise<{ filters: DiscoverFilters; fromHunter: boolean }> {
    const claude = { filters: result.filters, fromHunter: false };
    if (!result.search) return claude;
    try {
      const hunter = await this.hunter.searchFor(result.search, { workspaceId });
      if (!hunter) return claude;
      const hasPlace = hunter.cities.length || hunter.countries.length;
      const places = { cities: result.filters.cities, countries: result.filters.countries };
      return { filters: hasPlace ? hunter : { ...hunter, ...places }, fromHunter: true };
    } catch (error) {
      this.logger.warn({ reason: error instanceof Error ? error.name : 'unknown' }, 'Hunter could not read the search');
      return claude;
    }
  }

  /** How many businesses Discover counts for these filters; null rather than a guess when it cannot say. */
  private async estimate(workspaceId: string, filters: DiscoverFilters): Promise<number | null> {
    if (!canCount(filters)) return null;
    try {
      return (await this.hunter.discover(filters, 0, { workspaceId })).results;
    } catch (error) {
      this.logger.warn({ reason: error instanceof Error ? error.name : 'unknown' }, 'Could not count businesses');
      return null;
    }
  }

  /** The sender: the workspace's name, and what it sells from Settings (empty when not said). */
  private async sender(workspaceId: string): Promise<{ name: string; sells: string }> {
    const workspace = await this.db.workspace.findUnique({
      where: { id: workspaceId },
      select: { name: true, sell: true },
    });
    return { name: workspace?.name ?? '', sells: workspace?.sell ?? '' };
  }
}

/**
 * The same question to Claude, word for word, from the same workspace. The whole prompt is the key, so a change to
 * our rules, the business's details or what was said is a new question, never an old answer.
 */
function sameAnswerKey(workspaceId: string, prompt: { system: string; user: string }): string {
  const what = JSON.stringify([prompt.system, prompt.user]);
  return `campaigns:draft:same:${workspaceId}:${createHash('sha256').update(what).digest('hex')}`;
}
