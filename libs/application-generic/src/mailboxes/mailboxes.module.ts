import { Module } from '@nestjs/common';
import { DomainsController } from './domains/domains.controller.js';
import { GoogleCallbackController } from './grants/google-callback.controller.js';
import { GrantsController } from './grants/grants.controller.js';
import { MicrosoftCallbackController } from './grants/microsoft-callback.controller.js';
import { MailboxBulkController } from './mailbox-bulk.controller.js';
import { MailboxesController } from './mailboxes.controller.js';
import { MailboxesCoreModule } from './mailboxes-core.module.js';
import { SignaturesController } from './signatures/signatures.controller.js';

/** The api's mailbox routes (docs/connect.md). */
@Module({
  imports: [MailboxesCoreModule],
  controllers: [
    MailboxesController,
    MailboxBulkController,
    SignaturesController,
    GrantsController,
    DomainsController,
    MicrosoftCallbackController,
    GoogleCallbackController,
  ],
})
export class MailboxesModule {}
