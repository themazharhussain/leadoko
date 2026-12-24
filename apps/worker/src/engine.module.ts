import { BillingCoreModule } from '@leadoko/application-generic/billing/billing.module';
import { BriefsCoreModule } from '@leadoko/application-generic/briefs/briefs.module';
import { CampaignsCoreModule } from '@leadoko/application-generic/campaigns/campaigns.module';
import { CleanupModule } from '@leadoko/application-generic/cleanup/cleanup.module';
import { ConfigModule } from '@leadoko/application-generic/config/config.module';
import { DbModule } from '@leadoko/application-generic/db/db.module';
import { createLoggerModule } from '@leadoko/application-generic/logger/logger.module';
import { MailboxesCoreModule } from '@leadoko/application-generic/mailboxes/mailboxes-core.module';
import { EmailOutboxModule } from '@leadoko/application-generic/notify/email-outbox.module';
import { SystemEmailSender } from '@leadoko/application-generic/notify/system-email-sender';
import { QueuesModule } from '@leadoko/application-generic/queues/queues.module';
import { ValkeyModule } from '@leadoko/application-generic/queues/valkey.module';
import { ReadingModule } from '@leadoko/application-generic/reading/reading.module';
import { ReplyLabelsModule } from '@leadoko/application-generic/replies/reply-labels.module';
import { CampaignSendingModule } from '@leadoko/application-generic/sending/campaign-sending.module';
import { SendingModule } from '@leadoko/application-generic/sending/sending.module';
import { StatsModule } from '@leadoko/application-generic/stats/stats.module';
import { UsageModule } from '@leadoko/application-generic/usage/usage.module';
import { SeedActionsModule } from '@leadoko/application-generic/warmup/seed-actions.module';
import { Module } from '@nestjs/common';
import { BillingJobs } from './billing-jobs.js';
import { CampaignJobs } from './campaign-jobs.js';
import { CleanupJobs } from './cleanup-jobs.js';
import { EmailJobs } from './email-jobs.js';
import { EngineHeartbeat } from './engine-heartbeat.js';
import { EngineWorkers } from './engine-workers.js';
import { LeadJobs } from './lead-jobs.js';
import { MailboxJobs } from './mailbox-jobs.js';
import { PollJobs } from './poll-jobs.js';
import { SeedJobs } from './seed-jobs.js';
import { SendJobs } from './send-jobs.js';
import { SummaryJobs } from './summary-jobs.js';
import { WarmupJobs } from './warmup-jobs.js';

@Module({
  imports: [
    ConfigModule,
    createLoggerModule('engine'),
    DbModule,
    ValkeyModule,
    QueuesModule,
    EmailOutboxModule,
    UsageModule,
    MailboxesCoreModule,
    SendingModule,
    // PollJobs stops a lead's sequence on a reply or bounce (CampaignStopsService).
    CampaignsCoreModule,
    CampaignSendingModule,
    ReadingModule,
    // PollJobs labels each reply to a campaign email (docs/replies.md, Labels).
    ReplyLabelsModule,
    SeedActionsModule,
    StatsModule,
    BriefsCoreModule,
    BillingCoreModule,
    CleanupModule,
  ],
  providers: [
    EngineHeartbeat,
    EngineWorkers,
    MailboxJobs,
    SendJobs,
    PollJobs,
    SeedJobs,
    WarmupJobs,
    SummaryJobs,
    CampaignJobs,
    LeadJobs,
    EmailJobs,
    BillingJobs,
    CleanupJobs,
    SystemEmailSender,
  ],
})
export class EngineModule {}
