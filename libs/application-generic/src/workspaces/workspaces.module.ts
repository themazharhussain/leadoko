import { Module } from '@nestjs/common';
import { AuditService } from './audit.service.js';
import { SupportSessionsService } from './support-sessions.service.js';
import { WorkspaceGuard } from './workspace.guard.js';
import { WorkspacesController } from './workspaces.controller.js';
import { WorkspacesService } from './workspaces.service.js';

// Team routes live in MembersModule (api only): they send invite links through AUTH, which itself takes
// WorkspacesService from here to accept invites, so a provider loop never starts.
@Module({
  controllers: [WorkspacesController],
  providers: [WorkspacesService, AuditService, SupportSessionsService, WorkspaceGuard],
  exports: [WorkspacesService, AuditService, SupportSessionsService, WorkspaceGuard],
})
export class WorkspacesModule {}
