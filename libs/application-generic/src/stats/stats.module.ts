import { Module } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import { MailboxesCoreModule } from '../mailboxes/mailboxes-core.module.js';
import { EmailOutboxModule } from '../notify/email-outbox.module.js';
import { NotifyModule } from '../notify/notify.module.js';
import { StatsController } from './stats.controller.js';
import { StatsService } from './stats.service.js';
import { WeeklyFactsService } from './weekly-facts.service.js';
import { WeeklySummaryService } from './weekly-summary.service.js';

/** The customer portal's numbers, alerts, CSV export and the weekly email (docs/sending.md). */
@Module({
  imports: [EmailOutboxModule, MailboxesCoreModule, NotifyModule],
  controllers: [StatsController],
  providers: [StatsService, WeeklySummaryService, WeeklyFactsService, AdminLookups],
  exports: [StatsService, WeeklySummaryService],
})
export class StatsModule {}
