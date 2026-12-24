import { Module } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import { MembersController } from './members.controller.js';
import { MembersService } from './members.service.js';
import { WorkspacesModule } from './workspaces.module.js';

/** Team routes (docs/sending.md, Team). Api only: invites send sign-in links through AUTH, which the engine has not. */
@Module({
  imports: [WorkspacesModule],
  controllers: [MembersController],
  providers: [MembersService, AdminLookups],
})
export class MembersModule {}
