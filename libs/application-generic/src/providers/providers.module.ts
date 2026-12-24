import { Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { anthropicLeadAi, LEAD_AI } from './ai/lead-ai.js';
import { LeadAiService } from './ai/lead-ai.service.js';
import { HTTP_FETCH, realFetch } from './http-fetch.js';
import { HunterClient } from './hunter/hunter.client.js';
import { MillionVerifierClient } from './millionverifier/millionverifier.client.js';
import { PaidCallGate } from './paid-call-gate.js';
import {
  PIN_CONNECTION,
  pinConnection,
  RESOLVE_HOST,
  resolveHost,
  WebsiteCheckService,
} from './website/website-check.service.js';

/**
 * The paid providers lead finding uses (CLAUDE.md, Paid Providers): Hunter, MillionVerifier and Claude, each behind
 * the gate and the shared store. The database is global (DbModule), the ledger comes from UsageModule.
 */
@Module({
  providers: [
    PaidCallGate,
    { provide: HTTP_FETCH, useValue: realFetch },
    {
      provide: LEAD_AI,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.ANTHROPIC_API_KEY ? anthropicLeadAi(config.ANTHROPIC_API_KEY, config.AI_MODEL_SMART) : null,
    },
    HunterClient,
    MillionVerifierClient,
    LeadAiService,
    { provide: RESOLVE_HOST, useValue: resolveHost },
    { provide: PIN_CONNECTION, useValue: pinConnection },
    WebsiteCheckService,
  ],
  exports: [PaidCallGate, HunterClient, MillionVerifierClient, LeadAiService, WebsiteCheckService],
})
export class ProvidersModule {}
