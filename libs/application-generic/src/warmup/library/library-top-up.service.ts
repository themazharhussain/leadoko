import { DB, type Db, isUniqueViolation, type WarmupLibraryBatch } from '@leadoko/dal/db';
import { isId } from '@leadoko/dal/ids';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { acrossWorkspaces } from '../../db/tenancy.js';
import { claudeCostMicroUsd } from '../../usage/costs.js';
import { UsageService } from '../../usage/usage.service.js';
import {
  LIBRARY_DAY_MAX,
  LIBRARY_MAX_ACTIVE,
  LIBRARY_MIN_ACTIVE,
  LIBRARY_REPEAT_DAYS,
  LIBRARY_RUN_MAX,
  LIBRARY_TOP_UP_EVERY_HOURS,
} from '../shared/pattern-limits.js';
import { type DraftConversation, threadKeys, wordTriples } from './check-conversation.js';
import { LIBRARY_AI, type LibraryAi, type LibraryRequest } from './library-ai.js';
import {
  OPENING_TAKEN,
  pickThread,
  reasonCounts,
  reasonKey,
  type TakenKeys,
  takeKeys,
  UNREADABLE,
} from './pick-thread.js';
import { REVIEW_SYSTEM, reviewProblems, reviewRequest, reviewVerdict } from './review.js';
import { drawStyle } from './themes.js';
import { WRITE_SYSTEM, writeRequest, writtenAnswer } from './write-prompt.js';

// Keeps the warm-up library topped up (docs/warmup-patterns.md, Conversation library): Claude writes
// threads in a batch, our checks run, a second batch reviews what passed, and only approved threads are used. Each
// run first collects finished batches, then starts a new write batch when the bank is short. Every batch is reserved
// in warmup_library_batches before it is started, so two engines never start one twice.

const HOUR_MS = 3_600_000;
// A batch left "starting" or "collecting" this long was abandoned by a crashed engine.
const STALE_MS = HOUR_MS;

type BatchDoc = WarmupLibraryBatch;
export type TopUpOutcome = { collected: number; started: 'write' | 'none'; reason?: string };

@Injectable()
export class LibraryTopUpService {
  private readonly logger = new Logger(LibraryTopUpService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional() @Inject(LIBRARY_AI) private readonly ai: LibraryAi | null,
    @Optional() private readonly usage: UsageService | null = null
  ) {}

  /**
   * One step: collect finished batches, then start a write batch if one is due. `count` is a person running the
   * script: it writes that many now (up to the run limit), whether or not the switch is on or 6 hours have passed.
   */
  async run(now = new Date(), options: { count?: number } = {}): Promise<TopUpOutcome> {
    const manual = options.count !== undefined;
    if ((!manual && !this.config.WARMUP_LIBRARY_TOP_UP) || this.config.PAID_CALLS_DISABLED || !this.ai) {
      return { collected: 0, started: 'none', reason: 'off' };
    }
    await this.recoverStale(now);
    let collected = 0;
    for (const batch of await this.db.warmupLibraryBatch.findMany({ where: { state: 'running' } })) {
      if (batch.batchId && (await this.ai.ended(batch.batchId)) && (await this.collect(batch, now))) collected += 1;
    }
    const reason = await this.startWrite(now, options.count);
    return { collected, started: reason ? 'none' : 'write', ...(reason ? { reason } : {}) };
  }

  /** True when no batch is starting, running or being collected. */
  async idle(): Promise<boolean> {
    const open = await this.db.warmupLibraryBatch.findFirst({
      where: { state: { in: ['starting', 'running', 'collecting'] } },
      select: { id: true },
    });
    return !open;
  }

  /** How many approved threads the bank should hold: enough for the busiest inbox to go 30 days without a repeat. */
  async targetSize(): Promise<number> {
    // The target is a key inside the warmup column, so the busiest inbox is found in SQL.
    const [busiest] = await acrossWorkspaces(
      'the library serves every workspace',
      () =>
        this.db.$queryRaw<{ target: number | null }[]>`SELECT MAX(("warmup"->>'target')::int) AS "target"
        FROM "mailboxes" WHERE "kind" = 'client' AND "status" IN ('warming', 'ready')`
    );
    const wanted = (busiest?.target ?? 0) * LIBRARY_REPEAT_DAYS;
    return Math.min(LIBRARY_MAX_ACTIVE, Math.max(LIBRARY_MIN_ACTIVE, wanted));
  }

  // Answers why nothing was started, or undefined when a write batch was started.
  private async startWrite(now: Date, manualCount?: number): Promise<string | undefined> {
    const running = await this.db.warmupLibraryBatch.findFirst({
      where: { kind: 'write', state: { in: ['starting', 'running', 'collecting'] } },
      select: { id: true },
    });
    if (running) return 'a write batch is running';
    const last = await this.db.warmupLibraryBatch.findFirst({
      where: { kind: 'write', state: { not: 'failed' } },
      select: { startedAt: true },
      orderBy: { startedAt: 'desc' },
    });
    const tooSoon = last && now.getTime() - last.startedAt.getTime() < LIBRARY_TOP_UP_EVERY_HOURS * HOUR_MS;
    if (tooSoon && manualCount === undefined) return 'too soon';
    const [active, pending, target, writtenToday] = await Promise.all([
      this.db.warmupConversation.count({ where: { checked: true } }),
      this.db.warmupConversation.count({ where: { reviewState: 'pending' } }),
      this.targetSize(),
      this.writtenSince(new Date(now.getTime() - 24 * HOUR_MS)),
    ]);
    if (manualCount === 0) return 'none asked for';
    const wanted = manualCount ?? target - active - pending;
    const count = Math.min(wanted, LIBRARY_RUN_MAX, LIBRARY_DAY_MAX - writtenToday);
    if (count <= 0) return active + pending >= target ? 'the library is full enough' : 'the daily limit is reached';

    const slot = `write:${now.toISOString().slice(0, 13)}`;
    const requests: LibraryRequest[] = Array.from({ length: count }, (_, index) => ({
      customId: `t${index}`,
      job: 'write',
      system: WRITE_SYSTEM,
      user: writeRequest(drawStyle(`${slot}:${index}`)),
    }));
    const started = await this.startBatch(slot, 'write', requests, now);
    return started === 'started' ? undefined : started === 'taken' ? 'this hour already has a write batch' : 'failed';
  }

  /** Reserves the slot, then starts the batch. "taken" when another engine reserved it first. */
  private async startBatch(slot: string, kind: 'write' | 'review', requests: LibraryRequest[], now: Date) {
    try {
      await this.db.warmupLibraryBatch.create({
        data: { slot, kind, state: 'starting', requested: requests.length, startedAt: now },
      });
    } catch (error) {
      if (isUniqueViolation(error)) return 'taken';
      throw error;
    }
    return this.launch(slot, requests);
  }

  private async launch(slot: string, requests: LibraryRequest[]): Promise<'started' | 'failed'> {
    try {
      const batchId = await (this.ai as LibraryAi).start(requests);
      await this.db.warmupLibraryBatch.updateMany({ where: { slot }, data: { state: 'running', batchId } });
      this.logger.log({ slot, requests: requests.length }, 'Warm-up library batch started');
      return 'started';
    } catch (error) {
      // The provider's own words stay in our records only, never in a reply to anyone.
      const failure = error instanceof Error ? error.message.slice(0, 300) : 'unknown';
      await this.db.warmupLibraryBatch.updateMany({
        where: { slot },
        data: { state: 'failed', failure, finishedAt: new Date() },
      });
      this.logger.error({ slot, failure }, 'Warm-up library batch could not start');
      return 'failed';
    }
  }

  // One engine claims a finished batch; another finding it claimed leaves it alone.
  private async collect(batch: BatchDoc, now: Date): Promise<boolean> {
    const claimed = await this.db.warmupLibraryBatch.updateMany({
      where: { id: batch.id, state: 'running' },
      data: { state: 'collecting' },
    });
    if (!claimed.count) return false;
    const tally = batch.kind === 'write' ? await this.collectWrites(batch) : await this.collectReviews(batch);
    await this.db.warmupLibraryBatch.updateMany({
      where: { id: batch.id },
      data: { ...tally, state: 'done', finishedAt: now },
    });
    await this.usage?.record({
      provider: 'claude',
      op: batch.kind === 'write' ? 'library_write' : 'library_review',
      costMicroUsd: claudeCostMicroUsd(this.config.AI_MODEL_SMART, tally, true),
      result: `${tally.kept} kept, ${tally.rejected} rejected`,
      inputTokens: tally.inputTokens,
      outputTokens: tally.outputTokens,
    });
    this.logger.log({ slot: batch.slot, ...tally }, 'Warm-up library batch collected');
    if (batch.kind === 'write') await this.startReview(batch.slot, now);
    return true;
  }

  /** Our checks on every written thread; the ones that pass are stored for review, and why the rest did not is counted. */
  private async collectWrites(batch: BatchDoc) {
    const fingerprints = await this.libraryFingerprints();
    const taken = await this.takenKeys();
    const tally = { kept: 0, rejected: 0, inputTokens: 0, outputTokens: 0 };
    const reasons = new Map<string, number>();
    const reject = (why: string[]) => {
      tally.rejected += 1;
      for (const reason of new Set(why.map(reasonKey))) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
    };
    for await (const result of (this.ai as LibraryAi).results(batch.batchId ?? '')) {
      tally.inputTokens += result.inputTokens;
      tally.outputTokens += result.outputTokens;
      const thread = parseJson(result.text, writtenAnswer);
      if (!thread) {
        reject([UNREADABLE]);
        continue;
      }
      const draw = drawStyle(`${batch.slot}:${result.customId.slice(1)}`);
      const picked = pickThread(thread, draw, taken, fingerprints);
      if (!picked.ok) {
        reject(picked.reasons);
        continue;
      }
      // The keys are taken either way: stored now, or already in the library under a race with another engine.
      takeKeys(taken, picked.draft);
      if (!(await this.storeDraft(picked.draft, draw.theme, batch.slot))) {
        reject([OPENING_TAKEN]);
        continue;
      }
      fingerprints.push(picked.fingerprint);
      tally.kept += 1;
    }
    return { ...tally, reasons: reasonCounts(reasons) };
  }

  /** Every subject and opening in the library, whatever its state: the unique indexes refuse a repeat of any. */
  private async takenKeys(): Promise<TakenKeys> {
    const threads = await this.db.warmupConversation.findMany({ select: { subjectKey: true, openingKey: true } });
    return {
      subjects: new Set(threads.flatMap((thread) => (thread.subjectKey ? [thread.subjectKey] : []))),
      openings: new Set(threads.flatMap((thread) => (thread.openingKey ? [thread.openingKey] : []))),
    };
  }

  private async storeDraft(draft: DraftConversation, theme: string, slot: string): Promise<boolean> {
    try {
      await this.db.warmupConversation.create({
        data: {
          ...draft,
          ...threadKeys(draft),
          theme,
          checked: false,
          reviewState: 'pending',
          batchSlot: slot,
        },
      });
      return true;
    } catch (error) {
      // The same subject or opening as a thread already in the library.
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  private async startReview(writeSlot: string, now: Date): Promise<void> {
    const pending = await this.db.warmupConversation.findMany({
      where: { batchSlot: writeSlot, reviewState: 'pending' },
      select: { id: true, topic: true, turns: true },
    });
    if (!pending.length) return;
    const requests: LibraryRequest[] = pending.map((thread) => ({
      customId: thread.id,
      job: 'review',
      system: REVIEW_SYSTEM,
      user: reviewRequest(thread),
    }));
    await this.startBatch(`review:${writeSlot}`, 'review', requests, now);
  }

  /** Approves the threads the reviewer passed; anything else, an unclear or missing answer included, is rejected. */
  private async collectReviews(batch: BatchDoc) {
    const writeSlot = batch.slot.replace(/^review:/, '');
    const tally = { kept: 0, rejected: 0, inputTokens: 0, outputTokens: 0 };
    const reasons = new Map<string, number>();
    for await (const result of (this.ai as LibraryAi).results(batch.batchId ?? '')) {
      tally.inputTokens += result.inputTokens;
      tally.outputTokens += result.outputTokens;
      if (!isId(result.customId)) continue;
      const verdict = parseJson(result.text, reviewVerdict);
      const problems = verdict ? reviewProblems(verdict) : [UNREADABLE];
      const passed = problems.length === 0;
      const updated = await this.db.warmupConversation.updateMany({
        where: { id: result.customId, batchSlot: writeSlot, reviewState: 'pending' },
        data: {
          reviewState: passed ? 'passed' : 'rejected',
          checked: passed,
          ...(verdict ? { review: verdict } : {}),
        },
      });
      if (!updated.count) continue;
      tally[passed ? 'kept' : 'rejected'] += 1;
      for (const reason of problems) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
    }
    const missing = await this.db.warmupConversation.updateMany({
      where: { batchSlot: writeSlot, reviewState: 'pending' },
      data: { reviewState: 'rejected' },
    });
    tally.rejected += missing.count;
    if (missing.count) reasons.set('review: no answer', missing.count);
    return { ...tally, reasons: reasonCounts(reasons) };
  }

  // A crashed engine can leave a batch half-way: collecting goes back to running, and a write batch never started is
  // failed (the next run starts a fresh one). A review that never started is started again from its pending threads.
  private async recoverStale(now: Date): Promise<void> {
    const before = new Date(now.getTime() - STALE_MS);
    await this.db.warmupLibraryBatch.updateMany({
      where: { state: 'collecting', updatedAt: { lt: before } },
      data: { state: 'running' },
    });
    await this.db.warmupLibraryBatch.updateMany({
      where: { kind: 'write', state: 'starting', updatedAt: { lt: before } },
      data: { state: 'failed', failure: 'never started', finishedAt: now },
    });
    const reviews = await this.db.warmupLibraryBatch.findMany({
      where: { kind: 'review', state: 'starting', updatedAt: { lt: before } },
      select: { slot: true },
    });
    for (const review of reviews) {
      const writeSlot = review.slot.replace(/^review:/, '');
      const pending = await this.db.warmupConversation.findMany({
        where: { batchSlot: writeSlot, reviewState: 'pending' },
      });
      await this.launch(
        review.slot,
        pending.map((thread) => ({
          customId: thread.id,
          job: 'review' as const,
          system: REVIEW_SYSTEM,
          user: reviewRequest(thread),
        }))
      );
    }
  }

  private async writtenSince(since: Date): Promise<number> {
    const total = await this.db.warmupLibraryBatch.aggregate({
      where: { kind: 'write', startedAt: { gte: since }, state: { not: 'failed' } },
      _sum: { requested: true },
    });
    return total._sum.requested ?? 0;
  }

  // The duplicate check needs every thread in use or waiting for review.
  private async libraryFingerprints(): Promise<string[][]> {
    const threads = await this.db.warmupConversation.findMany({
      where: { OR: [{ checked: true }, { reviewState: 'pending' }] },
      select: { turns: true },
      take: LIBRARY_MAX_ACTIVE * 2,
    });
    return threads.map((thread) => wordTriples(thread.turns.map((turn) => turn.body).join(' ')));
  }
}

function parseJson<T>(text: string | null, schema: { safeParse: (value: unknown) => { success: boolean; data?: T } }) {
  if (!text) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(text));
    return parsed.success ? (parsed.data ?? null) : null;
  } catch {
    return null;
  }
}
