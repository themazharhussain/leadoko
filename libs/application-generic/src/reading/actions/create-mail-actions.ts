import type { AppConfig } from '../../config/config.js';
import { googleDelegation } from '../../mailboxes/connect-methods.js';
import { delegatedTokenSource } from '../../sending/adapters/gmail-api-adapter.js';
import type { GraphTokens } from '../../sending/adapters/graph-tokens.js';
import { createGmailActions } from './gmail-actions.js';
import { createGraphActions } from './graph-actions.js';
import { openImapFlowActionSession } from './imap-action-session.js';
import { createImapActions } from './imap-actions.js';
import type { MailActionSets } from './mail-actions.js';

/** The real seed actions, with the same token sources reading and sending use. Tests pass fakes instead. */
export function createMailActions(config: AppConfig, graphTokens: GraphTokens): MailActionSets {
  return {
    imap: createImapActions({ openSession: openImapFlowActionSession }),
    gmailApi: createGmailActions({ accessToken: delegatedTokenSource(googleDelegation(config)?.keyFile), fetch }),
    graph: createGraphActions({ tokens: graphTokens, fetch }),
  };
}
