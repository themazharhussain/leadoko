import { Module } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import { EmailOutboxModule } from '../notify/email-outbox.module.js';
import { NotifyModule } from '../notify/notify.module.js';
import { HealthStateService } from './health-state.service.js';
import { MailboxDaysService } from './mailbox-days.service.js';
import { MailboxNewsService } from './mailbox-news.service.js';

/**
 * Mailbox health (docs/warmup-patterns.md, Health): the day rows placements are counted in, and the stored verdict
 * with its alerts. The database comes from the global DbModule; AdminLookups is here for the owners' email addresses.
 */
@Module({
  imports: [EmailOutboxModule, NotifyModule],
  providers: [MailboxDaysService, HealthStateService, MailboxNewsService, AdminLookups],
  exports: [MailboxDaysService, HealthStateService, MailboxNewsService],
})
export class HealthModule {}
