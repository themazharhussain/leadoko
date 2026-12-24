import type { AppConfig } from '../../config/config.js';
import { googleDelegation } from '../../mailboxes/connect-methods.js';
import type { MailAdapters } from './adapter.js';
import { createGmailApiAdapter, delegatedTokenSource } from './gmail-api-adapter.js';
import { createGraphAdapter } from './graph-adapter.js';
import type { GraphTokens } from './graph-tokens.js';
import { createSmtpAdapter } from './smtp-adapter.js';
import { openNodemailerSession } from './smtp-session.js';

/** The real adapters, talking to real providers. Tests pass fakes instead. */
export function createMailAdapters(config: AppConfig, graphTokens: GraphTokens): MailAdapters {
  return {
    smtp: createSmtpAdapter({ openSession: openNodemailerSession }),
    gmailApi: createGmailApiAdapter({ accessToken: delegatedTokenSource(googleDelegation(config)?.keyFile), fetch }),
    graph: createGraphAdapter({ tokens: graphTokens, fetch }),
  };
}
