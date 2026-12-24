import { Module } from '@nestjs/common';
import { CampaignsCoreModule } from '../campaigns/campaigns.module.js';
import { CampaignEmailBuilder } from './campaign-email-builder.js';
import { CampaignPlannerService } from './campaign-planner.service.js';
import { CampaignSendService } from './campaign-send.service.js';
import { CampaignSendsService } from './campaign-sends.service.js';
import { CampaignVersionsService } from './campaign-versions.service.js';
import { SendingModule } from './sending.module.js';

/** Cold sending (docs/sending.md): the planner, the campaign.send job and the `sends` rows. Engine only. */
@Module({
  imports: [SendingModule, CampaignsCoreModule],
  providers: [
    CampaignSendsService,
    CampaignVersionsService,
    CampaignEmailBuilder,
    CampaignPlannerService,
    CampaignSendService,
  ],
  exports: [CampaignPlannerService, CampaignSendService, CampaignSendsService],
})
export class CampaignSendingModule {}
