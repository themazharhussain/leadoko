import { Module } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import { AllowanceModule } from '../allowance/allowance.module.js';
import { HealthModule } from '../health/health.module.js';
import { EmailOutboxModule } from '../notify/email-outbox.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { ColdLimitsService } from '../sending/cold-limits.service.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { BriefsController } from './briefs.controller.js';
import { BriefsService } from './briefs.service.js';
import { DailyNeedService } from './daily-need.service.js';
import { MorningService } from './morning.service.js';
import { WaitlistService } from './waitlist.service.js';

/**
 * Lead finding services (outreach.md), shared by the api and the engine. ColdLimitsService is provided here rather
 * than through SendingModule, so the api does not boot the sender; HealthModule is what it reads. No routes here.
 */
@Module({
  imports: [EmailOutboxModule, AllowanceModule, ProvidersModule, HealthModule, WorkspacesModule],
  providers: [DailyNeedService, ColdLimitsService, MorningService, WaitlistService, BriefsService, AdminLookups],
  exports: [MorningService, WaitlistService, BriefsService],
})
export class BriefsCoreModule {}

/** The api's lead finding routes. WorkspacesModule gives the controller its WorkspaceGuard. */
@Module({
  imports: [BriefsCoreModule, WorkspacesModule],
  controllers: [BriefsController],
})
export class BriefsModule {}
