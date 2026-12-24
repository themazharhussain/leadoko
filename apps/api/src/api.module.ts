import { AdminModule } from '@leadoko/application-generic/admin/admin.module';
import { AuthModule } from '@leadoko/application-generic/auth/auth.module';
import { SessionGuard } from '@leadoko/application-generic/auth/session.guard';
import { BriefsModule } from '@leadoko/application-generic/briefs/briefs.module';
import { CampaignsModule } from '@leadoko/application-generic/campaigns/campaigns.module';
import { ConfigModule } from '@leadoko/application-generic/config/config.module';
import { ContactsModule } from '@leadoko/application-generic/contacts/contacts.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { IpRateGuard, PersonRateGuard } from '@leadoko/application-generic/http/api-rate-limit.guard';
import { LeadsModule } from '@leadoko/application-generic/leads/leads.module';
import { createLoggerModule } from '@leadoko/application-generic/logger/logger.module';
import { MailboxesModule } from '@leadoko/application-generic/mailboxes/mailboxes.module';
import { EmailOutboxModule } from '@leadoko/application-generic/notify/email-outbox.module';
import { NotifyModule } from '@leadoko/application-generic/notify/notify.module';
import {
  ProviderKeysCoreModule,
  ProviderKeysModule,
} from '@leadoko/application-generic/provider-keys/provider-keys.module';
import { QueuesModule } from '@leadoko/application-generic/queues/queues.module';
import { ValkeyModule } from '@leadoko/application-generic/queues/valkey.module';
import { RepliesModule } from '@leadoko/application-generic/replies/replies.module';
import { StatsModule } from '@leadoko/application-generic/stats/stats.module';
import { TemplatesModule } from '@leadoko/application-generic/templates/templates.module';
import { UsageModule } from '@leadoko/application-generic/usage/usage.module';
import { MembersModule } from '@leadoko/application-generic/workspaces/members.module';
import { WritingModule } from '@leadoko/application-generic/writing/writing.module';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { HealthController } from './health.controller.js';

@Module({
  imports: [
    ConfigModule,
    createLoggerModule('api'),
    DbModule,
    ValkeyModule,
    QueuesModule,
    EmailOutboxModule,
    UsageModule,
    ProviderKeysCoreModule,
    ProviderKeysModule,
    NotifyModule,
    AuthModule,
    MembersModule,
    MailboxesModule,
    CampaignsModule,
    LeadsModule,
    ContactsModule,
    TemplatesModule,
    StatsModule,
    BriefsModule,
    RepliesModule,
    WritingModule,
    AdminModule,
  ],
  controllers: [HealthController],
  // Every call is counted per address, then needs a signed-in session unless it is marked @Public, then is counted per
  // person. The order here is the order they run.
  providers: [
    IpRateGuard,
    PersonRateGuard,
    { provide: APP_GUARD, useExisting: IpRateGuard },
    { provide: APP_GUARD, useExisting: SessionGuard },
    { provide: APP_GUARD, useExisting: PersonRateGuard },
  ],
})
export class ApiModule {}
