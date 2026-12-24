import type { ConnectionKind } from '../sending/adapters/adapter.js';
import type { ReplyTo } from '../sending/outbound-email.js';

// docs/sending.md, Providers, "Threading a reply": what a later reply from the same mailbox needs to land in the
// same conversation. Reading stores these ids, so answering an inbound message never has to look it up again.

type Parent = {
  messageId?: string | null;
  references?: string[] | null;
  threadId?: string | null;
  providerMessageId: string;
};

/** The replyTo for answering this inbound message from the mailbox that received it; null without a Message-ID. */
export function replyToFor(parent: Parent, connection: ConnectionKind): ReplyTo | null {
  if (!parent.messageId) return null;
  return {
    parentMessageId: parent.messageId,
    references: parent.references ?? [],
    // Gmail files a reply in the thread only with its threadId; Outlook only when built from the parent's Graph id.
    ...(connection === 'gmailApi' && parent.threadId ? { gmailThreadId: parent.threadId } : {}),
    ...(connection === 'graph' ? { graphMessageId: parent.providerMessageId } : {}),
  };
}
