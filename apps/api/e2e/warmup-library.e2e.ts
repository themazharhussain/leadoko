import 'reflect-metadata';
import { loadConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { EmailOutboxModule } from '@leadoko/application-generic/notify/email-outbox.module';
import { QueuesModule } from '@leadoko/application-generic/queues/queues.module';
import {
  LIBRARY_AI,
  type LibraryAi,
  type LibraryRequest,
} from '@leadoko/application-generic/warmup/library/library-ai';
import { LibraryTopUpService } from '@leadoko/application-generic/warmup/library/library-top-up.service';
import { SeedActionsModule } from '@leadoko/application-generic/warmup/seed-actions.module';
import { DB, type Db } from '@leadoko/dal/db';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// docs/warmup-patterns.md, Conversation library: the top-up against the test database with a fake Claude, so nothing
// is spent. Writes, our checks, the review, approval and the guards against starting twice.

const THREADS: Record<string, unknown> = {
  // Passes our checks and the review.
  t0: thread('Walk at the weekend', 'Did you ever try that coastal walk you mentioned? Thinking of Saturday.'),
  t1: thread('Notes from the course', 'How did you find that writing course in the end? I keep meaning to book it.'),
  // Passes our checks, the reviewer says it reads like a template.
  t2: thread('Quick question on planning', 'Do you plan the quarter in one go or week by week? Curious what works.'),
  // Fails our checks: the last message asks something.
  t3: { ...thread('Lunch spot', 'Any decent lunch places near the station these days?'), replies: ['Try the deli?'] },
  // The same opening as t0: the library never holds two.
  t4: thread('Walking plans', 'Did you ever try that coastal walk you mentioned? Thinking of Saturday.'),
  // Not JSON at all.
  t5: 'sorry, I cannot help with that',
};

function thread(subject: string, opening: string) {
  return { subject, opening, replies: ['Yes, a while back. Worth it, though start early as it gets busy.'] };
}

class FakeClaude implements LibraryAi {
  readonly started: LibraryRequest[][] = [];
  // False: every batch is still running at Anthropic.
  finished = true;
  failNext = false;

  async start(requests: LibraryRequest[]) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('overloaded');
    }
    this.started.push(requests);
    return `batch-${this.started.length}`;
  }
  async ended(batchId: string) {
    return batchId.length > 0 && this.finished;
  }
  async *results(batchId: string) {
    const requests = this.started[Number(batchId.split('-')[1]) - 1] ?? [];
    for (const request of requests) {
      const text = request.job === 'write' ? answerWrite(request.customId) : answerReview(request.user);
      yield { customId: request.customId, text, inputTokens: 100, outputTokens: 50 };
    }
  }
}

function answerWrite(customId: string): string | null {
  const answer = THREADS[customId];
  if (answer === undefined) return null;
  return typeof answer === 'string' ? answer : JSON.stringify(answer);
}

function answerReview(user: string): string {
  const template = user.includes('Quick question on planning');
  return JSON.stringify({
    tooPushy: 0.02,
    readsAsTemplate: template ? 0.9 : 0.05,
    naturalness: 'natural',
    confidence: 0.92,
    reason: template ? 'generic' : 'reads like two people',
  });
}

let app: INestApplicationContext;
let library: LibraryTopUpService;
let claude: FakeClaude;
let db: Db;
// A year of its own, so this file's batches never meet another run's.
const NOW = new Date('2031-03-04T09:10:00Z');

beforeAll(async () => {
  claude = new FakeClaude();
  const config = { ...loadConfig(process.env), WARMUP_LIBRARY_TOP_UP: true, PAID_CALLS_DISABLED: false };
  const moduleRef = await Test.createTestingModule({
    imports: [ConfigModule, DbModule, QueuesModule, EmailOutboxModule, SeedActionsModule],
  })
    .overrideProvider(APP_CONFIG)
    .useValue(config)
    .overrideProvider(LIBRARY_AI)
    .useValue(claude)
    .compile();
  app = await moduleRef.init();
  library = app.get(LibraryTopUpService);
  db = app.get<Db>(DB);
});

beforeEach(async () => {
  await db.warmupLibraryBatch.deleteMany({ where: { slot: { contains: '2031-' } } });
  await db.warmupConversation.deleteMany({ where: { batchSlot: { contains: '2031-' } } });
  claude.started.length = 0;
  claude.finished = true;
});

afterAll(async () => {
  await db?.warmupLibraryBatch.deleteMany({ where: { slot: { contains: '2031-' } } });
  await db?.warmupConversation.deleteMany({ where: { batchSlot: { contains: '2031-' } } });
  await app?.close();
});

const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe('LibraryTopUpService', () => {
  it('writes, checks, reviews and approves: only threads that pass both are used', async () => {
    expect(await library.run(NOW, { count: 6 })).toMatchObject({ started: 'write' });
    expect(claude.started[0]).toHaveLength(6);
    expect(claude.started[0]?.[0]).toMatchObject({ job: 'write', customId: 't0' });

    // The write batch is collected: t0, t1 and t2 pass our checks; t3 to t5 do not. A review batch starts.
    await library.run(later(15), { count: 0 });
    const write = await db.warmupLibraryBatch.findFirst({ where: { slot: 'write:2031-03-04T09' } });
    expect(write).toMatchObject({ state: 'done', kept: 3, rejected: 3, inputTokens: 600, outputTokens: 300 });
    expect(write?.reasons?.reduce((sum, row) => sum + row.count, 0)).toBe(3);
    expect(await db.warmupConversation.count({ where: { batchSlot: write?.slot, reviewState: 'pending' } })).toBe(3);
    expect(claude.started[1]).toHaveLength(3);

    // The review is collected: two approved, the template-like one rejected, nothing left pending.
    await library.run(later(30), { count: 0 });
    const kept = await db.warmupConversation.findMany({ where: { batchSlot: write?.slot, checked: true } });
    expect(kept.map((c) => c.turns[0]?.subject).sort()).toEqual(['Notes from the course', 'Walk at the weekend']);
    expect(kept[0]).toMatchObject({ reviewState: 'passed', review: { naturalness: 'natural' } });
    expect(kept[0]?.openingKey).not.toBeNull();
    expect(await db.warmupConversation.count({ where: { batchSlot: write?.slot, reviewState: 'pending' } })).toBe(0);
    expect(await db.warmupLibraryBatch.findFirst({ where: { slot: `review:${write?.slot}` } })).toMatchObject({
      state: 'done',
      kept: 2,
    });
    expect(await library.idle()).toBe(true);
  });

  it('waits for a running batch, and never starts the same slot twice', async () => {
    claude.finished = false;
    await Promise.all([library.run(NOW, { count: 2 }), library.run(NOW, { count: 2 })]);
    expect(claude.started).toHaveLength(1);
    expect(await library.run(later(20), { count: 2 })).toMatchObject({ reason: 'a write batch is running' });
    expect(await library.idle()).toBe(false);
    claude.finished = true;
  });

  it('records a batch that could not start, and starts a fresh one next time', async () => {
    claude.failNext = true;
    expect(await library.run(NOW, { count: 2 })).toMatchObject({ started: 'none', reason: 'failed' });
    expect(await db.warmupLibraryBatch.findFirst({ where: { slot: 'write:2031-03-04T09' } })).toMatchObject({
      state: 'failed',
      failure: 'overloaded',
    });
    expect(await library.run(later(60), { count: 2 })).toMatchObject({ started: 'write' });
  });

  it('starts automatic top-ups at most every 6 hours', async () => {
    await library.run(NOW, { count: 1 });
    await library.run(later(15), { count: 0 });
    await library.run(later(30), { count: 0 });
    expect(await library.run(later(60))).toMatchObject({ reason: 'too soon' });
  });
});
