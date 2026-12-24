import { Module } from '@nestjs/common';
import { LeadsCoreModule } from '../leads/leads.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { ContactsController } from './contacts.controller.js';
import { ContactsService } from './contacts.service.js';

/** The api's contact routes (docs/contacts.md): the people across campaigns, imports and the CSV download. */
@Module({
  // LeadsCoreModule: the one lead-adding path and the do-not-contact lists; WorkspacesModule: the WorkspaceGuard.
  imports: [LeadsCoreModule, WorkspacesModule],
  controllers: [ContactsController],
  providers: [ContactsService],
})
export class ContactsModule {}
