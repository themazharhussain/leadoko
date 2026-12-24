import { Module } from '@nestjs/common';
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
 * the gate and called with the workspace's own key. The database is global (DbModule), the ledger comes from UsageModule.
 */
@Module({
  providers: [
    PaidCallGate,
    { provide: HTTP_FETCH, useValue: realFetch },
    { provide: LEAD_AI, useValue: anthropicLeadAi },
    HunterClient,
    MillionVerifierClient,
    LeadAiService,
    { provide: RESOLVE_HOST, useValue: resolveHost },
    { provide: PIN_CONNECTION, useValue: pinConnection },
    WebsiteCheckService,
  ],
  exports: [PaidCallGate, LEAD_AI, HunterClient, MillionVerifierClient, LeadAiService, WebsiteCheckService],
})
export class ProvidersModule {}
