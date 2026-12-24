import { Module } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { secretKeyFromBase64 } from '../crypto/secrets.js';
import { HealthModule } from '../health/health.module.js';
import { microsoftApp } from '../mailboxes/connect-methods.js';
import { VALKEY, ValkeyModule } from '../queues/valkey.module.js';
import { createMailAdapters } from './adapters/create-adapters.js';
import { createGraphTokens, GRAPH_TOKENS, type GraphTokens, valkeyTokenStore } from './adapters/graph-tokens.js';
import { ColdLimitsService } from './cold-limits.service.js';
import { OutboundEmailsService } from './outbound-emails.service.js';
import { MAIL_ADAPTERS, SendService } from './send.service.js';
import { SenderMailboxesService } from './sender-mailboxes.service.js';

/** Reserve-then-send for every email from a connected mailbox (docs/sending.md). */
@Module({
  // The Microsoft token cache and renewal lock live in Valkey; cold limits read the mailbox's health events.
  imports: [ValkeyModule, HealthModule],
  providers: [
    OutboundEmailsService,
    SenderMailboxesService,
    SendService,
    ColdLimitsService,
    // One token source for sending, reading and seed actions, so they share one cache and one renewal lock.
    {
      provide: GRAPH_TOKENS,
      inject: [APP_CONFIG, VALKEY],
      useFactory: (config: AppConfig, valkey: Redis) =>
        createGraphTokens({
          app: microsoftApp(config),
          store: valkeyTokenStore(valkey),
          key: secretKeyFromBase64(config.MAILBOX_ENCRYPTION_KEY),
          fetch,
        }),
    },
    {
      provide: MAIL_ADAPTERS,
      inject: [APP_CONFIG, GRAPH_TOKENS],
      useFactory: (config: AppConfig, graphTokens: GraphTokens) => createMailAdapters(config, graphTokens),
    },
  ],
  exports: [OutboundEmailsService, SendService, SenderMailboxesService, ColdLimitsService, GRAPH_TOKENS],
})
export class SendingModule {}
