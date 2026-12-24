import { Module } from '@nestjs/common';
import { MailboxesCoreModule } from '../mailboxes/mailboxes-core.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { DoNotContactController } from './do-not-contact.controller.js';
import { DoNotContactService } from './do-not-contact.service.js';
import { LeadsController } from './leads.controller.js';
import { LeadsService } from './leads.service.js';
import { SuppressionsService } from './suppressions.service.js';

/** Lead, suppression and do-not-contact services, shared by the api and the engine (the leads.add consumer). No routes here. */
@Module({
  // The mail provider lookup, for the provider saved on each lead.
  imports: [MailboxesCoreModule],
  providers: [LeadsService, SuppressionsService, DoNotContactService],
  exports: [LeadsService, SuppressionsService, DoNotContactService],
})
export class LeadsCoreModule {}

/** The api's lead routes (docs/campaigns.md) and do-not-contact routes (docs/contacts.md). */
@Module({
  // WorkspacesModule: the routes' WorkspaceGuard.
  imports: [LeadsCoreModule, WorkspacesModule],
  controllers: [LeadsController, DoNotContactController],
})
export class LeadsModule {}
