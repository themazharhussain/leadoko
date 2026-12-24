import '@leadoko/application-generic/config/load-env';
import 'reflect-metadata';
import { userInfo } from 'node:os';
import { grantSuperAdmin, planSuperAdmin } from '@leadoko/application-generic/admin/grant-super-admin';
import { createAuth } from '@leadoko/application-generic/auth/auth';
import { askToContinue } from '@leadoko/application-generic/cli/ask-to-continue';
import { databaseName } from '@leadoko/application-generic/cli/database-name';
import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG, ConfigModule } from '@leadoko/application-generic/config/config.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { NotifyModule, SYSTEM_MAILER } from '@leadoko/application-generic/notify/notify.module';
import type { SystemMailer } from '@leadoko/application-generic/notify/system-mailer';
import { AuditService } from '@leadoko/application-generic/workspaces/audit.service';
import { WorkspacesService } from '@leadoko/application-generic/workspaces/workspaces.service';
import { DB, type Db } from '@leadoko/dal/db';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

// Script: gives one person the super_admin role, creating their account if they have none. Usage: npm run script -- make-super-admin <email>
// For the first super admin, or when none can sign in; after that, a super admin can use Admin, Staff (docs/security.md). It shows the change and
// asks you to type "yes" first. A new account signs in later with an emailed link, like anyone else.

@Module({
  imports: [ConfigModule, DbModule, NotifyModule],
  providers: [WorkspacesService, AuditService],
})
class MakeSuperAdminModule {}

const print = (line: string) => process.stdout.write(`${line}\n`);
const email = process.argv[2]?.trim().toLowerCase();
if (!email?.includes('@')) {
  print('Usage: npm run script -- make-super-admin <email>');
  process.exit(1);
}

const app = await NestFactory.createApplicationContext(MakeSuperAdminModule, { logger: ['error'] });
try {
  const config = app.get<AppConfig>(APP_CONFIG);
  const workspaces = app.get(WorkspacesService);
  const auth = createAuth({
    config,
    db: app.get<Db>(DB),
    mailer: app.get<SystemMailer>(SYSTEM_MAILER),
    // Staff accounts are not welcomed, and this script has no queue to put an email on.
    outbox: { queueEmail: async () => undefined },
    workspaces,
  });
  print(`Database: ${databaseName(config.DATABASE_URL)}`);

  const plan = await planSuperAdmin(auth, email);
  const change =
    plan.kind === 'create'
      ? `${email} has no account yet. Will create one as super_admin (no customer workspace).`
      : plan.kind === 'grant'
        ? `Will set ${email} from ${plan.from} to super_admin.`
        : null;

  if (!change) print(`${email} is already super_admin. Nothing to do.`);
  else if (!(await askToContinue(change))) print('Nothing changed.');
  else {
    const by = `scripts/make-super-admin.ts (${userInfo().username})`;
    const result = await grantSuperAdmin({ auth, audit: app.get(AuditService) }, email, { label: by });
    print(
      `Done${result.created ? ': account created' : ''}. Next: they sign in with the emailed link, like everyone (docs/security.md).`
    );
  }
} catch (error) {
  // An expected refusal is one sentence, not a stack trace.
  print(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await app.close();
}
