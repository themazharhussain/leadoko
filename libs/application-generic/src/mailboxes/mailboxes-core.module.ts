import { Module } from '@nestjs/common';
import { HealthModule } from '../health/health.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { ConnectLimiter } from './connect-limiter.js';
import { DomainsService } from './domains/domains.service.js';
import { MailProviderLookupService, MX_LOOKUP, realMxLookup } from './domains/mail-provider-lookup.service.js';
import { GrantsService } from './grants/grants.service.js';
import { OAuthStateStore } from './grants/oauth-state.js';
import { ImportsService } from './imports/imports.service.js';
import { LoginChecksService } from './login-checks.service.js';
import { MailboxBulkService } from './mailbox-bulk.service.js';
import { MailboxUsageService } from './mailbox-usage.service.js';
import { MailboxesService } from './mailboxes.service.js';
import { GMAIL_SIGNATURE_READER, readThroughDelegation, SignaturesService } from './signatures/signatures.service.js';

/** Mailbox services shared by the api (routes) and the engine (imports, grant and domain checks). No routes here. */
@Module({
  // HealthModule: the customer's inbox list shows the cold limit, which reads the inbox's health events.
  imports: [WorkspacesModule, HealthModule],
  providers: [
    MailboxesService,
    MailboxBulkService,
    MailboxUsageService,
    GrantsService,
    ImportsService,
    DomainsService,
    MailProviderLookupService,
    { provide: MX_LOOKUP, useValue: realMxLookup },
    LoginChecksService,
    OAuthStateStore,
    ConnectLimiter,
    SignaturesService,
    { provide: GMAIL_SIGNATURE_READER, useValue: readThroughDelegation },
  ],
  exports: [
    MailboxesService,
    MailboxBulkService,
    MailboxUsageService,
    GrantsService,
    ImportsService,
    DomainsService,
    MailProviderLookupService,
    LoginChecksService,
    OAuthStateStore,
    ConnectLimiter,
    SignaturesService,
    WorkspacesModule,
  ],
})
export class MailboxesCoreModule {}
