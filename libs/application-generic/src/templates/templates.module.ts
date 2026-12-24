import { Module } from '@nestjs/common';
import { VersionStatsService } from '../campaigns/version-stats.service.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { TemplatesController } from './templates.controller.js';
import { TemplatesService } from './templates.service.js';

/** The api's saved email routes (docs/contacts.md, Saved emails). */
@Module({
  // WorkspacesModule: the routes' WorkspaceGuard and the audit log.
  imports: [WorkspacesModule],
  controllers: [TemplatesController],
  providers: [TemplatesService, VersionStatsService],
})
export class TemplatesModule {}
