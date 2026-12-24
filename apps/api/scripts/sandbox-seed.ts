import '@leadoko/application-generic/config/load-env';
import 'reflect-metadata';
import { askToContinue } from '@leadoko/application-generic/cli/ask-to-continue';
import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { secretKeyFromBase64 } from '@leadoko/application-generic/crypto/secrets';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { acrossWorkspaces } from '@leadoko/application-generic/db/tenancy';
import { mailHostRules } from '@leadoko/application-generic/mailboxes/imap/mail-host-rules';
import { sealMailboxSecret } from '@leadoko/application-generic/mailboxes/mailbox-secret';
import {
  SANDBOX_CLIENTS,
  SANDBOX_DATABASE,
  SANDBOX_HOST,
  SANDBOX_IMAP_PORT,
  SANDBOX_PASSWORD,
  SANDBOX_SEEDS,
  SANDBOX_SMTP_PORT,
} from '@leadoko/application-generic/sandbox/sandbox-mail';
import { DB, type Db } from '@leadoko/dal/db';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

// Script: fills the leadoko_sandbox database with fake mailboxes on the local sandbox mail servers (docs/sandbox.md):
// 20 client inboxes at Sunrise Labs, warming, and 10 seed inboxes. Usage:
//   npm run script -- sandbox-seed [--reset] [--day N]
// --reset first empties leadoko_sandbox; --day starts the clients that far into the ramp (default 0). Refuses any other database, and refuses unless MAIL_ALLOW_PRIVATE_HOSTS
// is on. Shows the change and asks "yes". Safe to run twice: existing mailboxes are left as they are.

@Module({ imports: [ConfigModule, DbModule] })
class SandboxSeedModule {}

const print = (line: string) => process.stdout.write(`${line}\n`);
const reset = process.argv.includes('--reset');
const dayAt = process.argv.indexOf('--day');
const startDay = dayAt > 0 ? Number(process.argv[dayAt + 1]) : 0;
const CREATED_BY = 'scripts/sandbox-seed.ts';
const DAY_MS = 86_400_000;

const app = await NestFactory.createApplicationContext(SandboxSeedModule, { logger: ['error'] });
try {
  const db = app.get<Db>(DB);
  const config = app.get<AppConfig>(APP_CONFIG);
  const database = new URL(config.DATABASE_URL).pathname.replace(/^\//, '');
  print(`Database: ${database}`);
  if (database !== SANDBOX_DATABASE) {
    throw new Error(`The sandbox only writes to ${SANDBOX_DATABASE}. Point DATABASE_URL at it (docs/sandbox.md).`);
  }
  if (!Number.isInteger(startDay) || startDay < 0) throw new Error('--day takes a whole number, e.g. --day 3.');
  if (!mailHostRules().allowPrivateHosts) {
    throw new Error('Set MAIL_ALLOW_PRIVATE_HOSTS=true and MAIL_TLS_INSECURE=true first (docs/sandbox.md).');
  }

  print(reset ? `  empties ${SANDBOX_DATABASE} first` : '  keeps what is already there');
  for (const client of SANDBOX_CLIENTS) print(`  client, warming from day ${startDay}: ${client.address}`);
  for (const seed of SANDBOX_SEEDS) print(`  seed inbox: ${seed.address}`);
  if (!(await askToContinue('Create these sandbox mailboxes?'))) {
    print('Nothing changed.');
  } else {
    if (reset) await emptyEveryTable(db);
    const secret = sealMailboxSecret(
      { kind: 'server_password', imapPassword: SANDBOX_PASSWORD, smtpPassword: SANDBOX_PASSWORD },
      secretKeyFromBase64(config.MAILBOX_ENCRYPTION_KEY)
    );
    const sunrise = await workspaceNamed(db, 'Sunrise Labs');
    const seedNetwork = await workspaceNamed(db, 'Leadoko seed network');
    const now = new Date();
    await acrossWorkspaces('a sandbox script creates fake mailboxes in two workspaces', async () => {
      for (const client of SANDBOX_CLIENTS) {
        await addMailbox(db, sunrise, client, secret, {
          kind: 'client',
          status: 'warming',
          warmup: { startedAt: new Date(now.getTime() - startDay * DAY_MS), day: startDay, target: 0, mode: 'normal' },
        });
      }
      for (const seed of SANDBOX_SEEDS) {
        await addMailbox(db, seedNetwork, seed, secret, { kind: 'seed', status: 'ready' });
      }
    });
    print('Done. Next: the warm-up library (docs/sandbox.md, Run it).');
  }
} catch (error) {
  print(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await app.close();
}

// Every table but Prisma's record of migrations, so the schema stays as the migrations made it.
async function emptyEveryTable(db: Db): Promise<void> {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((table) => `"${table.tablename}"`).join(', ')}`);
}

async function workspaceNamed(db: Db, name: string): Promise<string> {
  const found = await db.workspace.findFirst({ where: { name, createdBy: CREATED_BY }, select: { id: true } });
  if (found) return found.id;
  const created = await db.workspace.create({
    data: { name, createdBy: CREATED_BY, status: 'active', timezone: 'Europe/London' },
  });
  return created.id;
}

async function addMailbox(
  db: Db,
  workspaceId: string,
  who: { address: string; displayName: string },
  secretSealed: string,
  role: { kind: string; status: string; warmup?: PrismaJson.WarmupState }
): Promise<void> {
  await db.mailbox.upsert({
    where: { address: who.address },
    update: {},
    create: {
      workspaceId,
      address: who.address,
      displayName: who.displayName,
      provider: 'imap',
      auth: 'password',
      secretSealed,
      server: {
        imapHost: SANDBOX_HOST,
        imapPort: SANDBOX_IMAP_PORT,
        imapSecurity: 'starttls',
        smtpHost: SANDBOX_HOST,
        smtpPort: SANDBOX_SMTP_PORT,
        smtpSecurity: 'starttls',
        username: who.address,
      },
      connectedBy: CREATED_BY,
      ...role,
    },
  });
}
