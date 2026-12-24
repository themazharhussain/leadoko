import type { AppConfig } from '../../config/config.js';
import { googleDelegation } from '../../mailboxes/connect-methods.js';
import { delegatedTokenSource } from '../../sending/adapters/gmail-api-adapter.js';
import type { GraphTokens } from '../../sending/adapters/graph-tokens.js';
import { createGmailReader } from './gmail-reader.js';
import { createGraphReader } from './graph-reader.js';
import { createImapReader } from './imap-reader.js';
import { openImapFlowSession } from './imap-session.js';
import type { MailReaders } from './reader.js';

/** The real readers, with the same token sources sending uses. Tests pass fakes instead. */
export function createMailReaders(config: AppConfig, graphTokens: GraphTokens): MailReaders {
  return {
    imap: createImapReader({ openSession: openImapFlowSession }),
    gmailApi: createGmailReader({ accessToken: delegatedTokenSource(googleDelegation(config)?.keyFile), fetch }),
    graph: createGraphReader({ tokens: graphTokens, fetch }),
  };
}
