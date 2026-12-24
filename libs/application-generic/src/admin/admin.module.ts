import { Module } from '@nestjs/common';
import { AllowanceModule } from '../allowance/allowance.module.js';
import { BillingCoreModule } from '../billing/billing.module.js';
import { CampaignsCoreModule } from '../campaigns/campaigns.module.js';
import { MailboxesCoreModule } from '../mailboxes/mailboxes-core.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { StatsModule } from '../stats/stats.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { AdminController } from './admin.controller.js';
import { AdminAccessController } from './admin-access.controller.js';
import { AdminAlertsService } from './admin-alerts.service.js';
import { AdminBillingService } from './admin-billing.service.js';
import { AdminCampaignsService } from './admin-campaigns.service.js';
import { AdminCreditsService } from './admin-credits.service.js';
import { AdminHealthController } from './admin-health.controller.js';
import { AdminInboxesService } from './admin-inboxes.service.js';
import { AdminJobsService } from './admin-jobs.service.js';
import { AdminLookups } from './admin-lookups.js';
import { AdminOpsController } from './admin-ops.controller.js';
import { AdminRecordsService } from './admin-records.service.js';
import { AdminSeedZapmailService } from './admin-seed-zapmail.service.js';
import { AdminSeedsController } from './admin-seeds.controller.js';
import { AdminSeedsService } from './admin-seeds.service.js';
import { AdminStaffController } from './admin-staff.controller.js';
import { AdminWorkspaceFactsService } from './admin-workspace-facts.service.js';
import { AdminWorkspacesService } from './admin-workspaces.service.js';
import { SeedLoadService } from './seed-load.service.js';
import { SuperAdminGuard } from './super-admin.guard.js';

/** Platform staff routes under /admin (docs/admin.md). Api process only. */
@Module({
  imports: [
    WorkspacesModule,
    AllowanceModule,
    BillingCoreModule,
    ProvidersModule,
    MailboxesCoreModule,
    StatsModule,
    CampaignsCoreModule,
  ],
  controllers: [
    AdminController,
    AdminHealthController,
    AdminAccessController,
    AdminOpsController,
    AdminStaffController,
    AdminSeedsController,
  ],
  providers: [
    AdminLookups,
    AdminWorkspacesService,
    AdminWorkspaceFactsService,
    AdminInboxesService,
    AdminRecordsService,
    AdminAlertsService,
    AdminBillingService,
    AdminCampaignsService,
    AdminCreditsService,
    AdminJobsService,
    SeedLoadService,
    AdminSeedsService,
    AdminSeedZapmailService,
    SuperAdminGuard,
  ],
})
export class AdminModule {}
