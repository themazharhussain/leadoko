import '@leadoko/application-generic/config/load-env';
import 'reflect-metadata';
import { askToContinue } from '@leadoko/application-generic/cli/ask-to-continue';
import { databaseName } from '@leadoko/application-generic/cli/database-name';
import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { acrossWorkspaces } from '@leadoko/application-generic/db/tenancy';
import { DB, type Db, Prisma } from '@leadoko/dal/db';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

// Script: starts warm-up on connected test mailboxes. Usage:
//   npm run script -- warmup-start --clients a@x.com[,b@y.com] --seeds c@z.com[,d@w.com]
// Clients go to "warming" from day 0; seeds become seed inboxes that receive, read, rescue and reply. Until the app's
// own warm-up start exists, this is how a real test begins (docs/warmup-patterns.md). Shows the change and asks
// "yes". Safe to run twice: mailboxes already set up are left as they are.

@Module({ imports: [ConfigModule, DbModule] })
class WarmupStartModule {}

const print = (line: string) => process.stdout.write(`${line}\n`);
const list = (flag: string) => {
  const at = process.argv.indexOf(flag);
  return at > 0
    ? (process.argv[at + 1] ?? '')
        .split(',')
        .map((a) => a.trim().toLowerCase())
        .filter(Boolean)
    : [];
};
const clients = list('--clients');
const seeds = list('--seeds');
if (!clients.length || !seeds.length || clients.some((address) => seeds.includes(address))) {
  print('Usage: npm run script -- warmup-start --clients a@x.com[,b@y.com] --seeds c@z.com[,d@w.com]');
  print('A mailbox is either a client or a seed, never both.');
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(WarmupStartModule, { logger: ['error'] });
try {
  const db = app.get<Db>(DB);
  print(`Database: ${databaseName(app.get<AppConfig>(APP_CONFIG).DATABASE_URL)}`);
  const found = await acrossWorkspaces('a dev script picks test mailboxes by address', () =>
    db.mailbox.findMany({
      where: { address: { in: [...clients, ...seeds] } },
      select: { address: true, kind: true, status: true },
    })
  );
  const missing = [...clients, ...seeds].filter((address) => !found.some((m) => m.address === address));
  if (missing.length) throw new Error(`Not connected: ${missing.join(', ')}`);
  const blocked = found.filter((m) => m.status === 'paused' || m.status === 'reconnect');
  if (blocked.length) throw new Error(`Needs reconnecting first: ${blocked.map((m) => m.address).join(', ')}`);

  for (const address of clients) print(`  client → warming from day 0: ${address}`);
  for (const address of seeds) print(`  seed inbox: ${address}`);
  if (!(await askToContinue('Start warm-up on these mailboxes?'))) {
    print('Nothing changed.');
  } else {
    const now = new Date();
    await acrossWorkspaces('a dev script sets up test mailboxes by address', async () => {
      const starting = Prisma.sql`"address" = ANY(${clients}) AND "kind" = 'client' AND "status" NOT IN ('warming', 'ready')`;
      // One statement, so the status and the warm-up start change together.
      await db.$executeRaw`UPDATE "mailboxes" SET "status" = 'warming',
        "warmup" = ("warmup" || ${JSON.stringify({ startedAt: now, day: 0 })}::jsonb) - 'plannedDay', "updatedAt" = now()
        WHERE ${starting}`;
      await db.mailbox.updateMany({ where: { address: { in: seeds } }, data: { kind: 'seed', status: 'ready' } });
    });
    print('Done. An engine with the scheduler, sender and worker roles takes it from here.');
  }
} finally {
  await app.close();
}
