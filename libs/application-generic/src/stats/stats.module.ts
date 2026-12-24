import { Module } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import { AllowanceModule } from '../allowance/allowance.module.js';
import { MailboxesCoreModule } from '../mailboxes/mailboxes-core.module.js';
import { EmailOutboxModule } from '../notify/email-outbox.module.js';
import { NotifyModule } from '../notify/notify.module.js';
import { StatsController } from './stats.controller.js';
import { StatsService } from './stats.service.js';
import { WeeklyFactsService } from './weekly-facts.service.js';
import { WeeklySummaryService } from './weekly-summary.service.js';

/** The customer portal's numbers, alerts, CSV export and the weekly email (docs/portal.md). */
@Module({
  imports: [EmailOutboxModule, AllowanceModule, MailboxesCoreModule, NotifyModule],
  controllers: [StatsController],
  providers: [StatsService, WeeklySummaryService, WeeklyFactsService, AdminLookups],
  exports: [StatsService, WeeklySummaryService],
})
export class StatsModule {}
