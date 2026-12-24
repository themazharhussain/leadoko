import { Module } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import { EmailOutboxModule } from '../notify/email-outbox.module.js';
import { NotifyModule } from '../notify/notify.module.js';
import { HealthEvaluatorService } from './health-evaluator.service.js';
import { HealthStateService } from './health-state.service.js';
import { MailboxNewsService } from './mailbox-news.service.js';

/**
 * Mailbox health (docs/outreach.md, Health): the stored verdict with its alerts and the ready news. The database comes from the global DbModule; AdminLookups is here for the owners' email addresses.
 */
@Module({
  imports: [EmailOutboxModule, NotifyModule],
  providers: [HealthStateService, HealthEvaluatorService, MailboxNewsService, AdminLookups],
  exports: [HealthStateService, HealthEvaluatorService, MailboxNewsService],
})
export class HealthModule {}
