import '@leadoko/application-generic/config/load-env';
import 'reflect-metadata';
import { askToContinue } from '@leadoko/application-generic/cli/ask-to-continue';
import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { EmailOutboxModule } from '@leadoko/application-generic/notify/email-outbox.module';
import { QueuesModule } from '@leadoko/application-generic/queues/queues.module';
import { ValkeyModule } from '@leadoko/application-generic/queues/valkey.module';
import { LibraryTopUpService } from '@leadoko/application-generic/warmup/library/library-top-up.service';
import { SeedActionsModule } from '@leadoko/application-generic/warmup/seed-actions.module';
import { LIBRARY_RUN_MAX } from '@leadoko/application-generic/warmup/shared/pattern-limits';
import { DB, type Db } from '@leadoko/dal/db';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

// Script: writes warm-up threads with Claude now, then waits while they are checked and reviewed. Usage:
// npm run script -- warmup-library-top-up [--count 20]
// The same steps the engine runs every 15 minutes when WARMUP_LIBRARY_TOP_UP is true (docs/warmup-patterns.md,
// Conversation library), started by hand. It spends money: it shows an estimate and asks you to type "yes".

// Sonnet 5.5 through the batch API (half price), per thread written and reviewed: about 1,500 tokens in and 700 out.
const DOLLARS_PER_THREAD = (1500 * 1 + 700 * 5) / 1_000_000;
const POLL_MS = 30_000;
const GIVE_UP_MS = 2 * 60 * 60_000;

@Module({
  imports: [ConfigModule, DbModule, ValkeyModule, QueuesModule, EmailOutboxModule, SeedActionsModule],
})
class TopUpModule {}

const print = (line: string) => process.stdout.write(`${line}\n`);
const at = process.argv.indexOf('--count');
const count = Math.min(LIBRARY_RUN_MAX, Math.max(1, Number(at > 0 ? process.argv[at + 1] : 20) || 20));

const app = await NestFactory.createApplicationContext(TopUpModule, { logger: ['error', 'warn', 'log'] });
try {
  const config = app.get<AppConfig>(APP_CONFIG);
  const db = app.get<Db>(DB);
  const library = app.get(LibraryTopUpService);
  if (config.PAID_CALLS_DISABLED || !config.ANTHROPIC_API_KEY) {
    throw new Error('Needs ANTHROPIC_API_KEY and PAID_CALLS_DISABLED=false.');
  }
  print(`Model ${config.AI_MODEL_SMART}. ${count} threads, about $${(count * DOLLARS_PER_THREAD).toFixed(2)}.`);
  print(`In use now: ${await db.warmupConversation.count({ where: { checked: true } })}.`);
  if (!(await askToContinue('Write and review them with Claude?'))) {
    print('Nothing was spent.');
  } else {
    const started = await library.run(new Date(), { count });
    print(started.started === 'write' ? 'Write batch started.' : `Not started: ${started.reason}.`);
    const until = Date.now() + GIVE_UP_MS;
    while (!(await library.idle()) && Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      // Collects whatever finished; never starts another write batch while this one is fresh.
      await library.run(new Date(), { count: 0 });
    }
    print(`Done. In use now: ${await db.warmupConversation.count({ where: { checked: true } })}.`);
  }
} finally {
  await app.close();
}
