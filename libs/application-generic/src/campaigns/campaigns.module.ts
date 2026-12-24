import { Module } from '@nestjs/common';
import { LeadsCoreModule } from '../leads/leads.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { ValkeyModule } from '../queues/valkey.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { CampaignDraftService } from './campaign-draft.service.js';
import { CampaignStatsService } from './campaign-stats.service.js';
import { CampaignStopsService } from './campaign-stops.service.js';
import { CampaignsController } from './campaigns.controller.js';
import { CampaignsService } from './campaigns.service.js';
import { OpenTrackingController } from './open-tracking.controller.js';
import { OpenTrackingService } from './open-tracking.service.js';
import { VersionStatsService } from './version-stats.service.js';

/** Campaign services shared by the api (routes) and the engine (stops). No routes here. */
@Module({
  imports: [LeadsCoreModule, WorkspacesModule],
  providers: [CampaignsService, CampaignStatsService, VersionStatsService, CampaignStopsService, OpenTrackingService],
  exports: [CampaignsService, CampaignStopsService, OpenTrackingService, LeadsCoreModule],
})
export class CampaignsCoreModule {}

/** The api's campaign and open-pixel routes (docs/sending.md). */
@Module({
  // WorkspacesModule: the routes' WorkspaceGuard; Valkey: the pixel's and the draft's rate limits;
  // Providers: the paid-call gate and the Discover count behind the draft.
  imports: [CampaignsCoreModule, WorkspacesModule, ValkeyModule, ProvidersModule],
  controllers: [CampaignsController, OpenTrackingController],
  providers: [CampaignDraftService],
})
export class CampaignsModule {}
