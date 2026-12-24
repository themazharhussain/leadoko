import { addSignature, type StoredSignature } from '../mailboxes/signatures/add-signature.js';
import { replyToFor } from '../reading/reply-threading.js';
import type { ConnectionKind } from '../sending/adapters/adapter.js';
import type { OutboundEmail, ReplyTo } from '../sending/outbound-email.js';
import type { StoredReply } from './reply-view.js';

// The answer a customer sends to a reply, as the email to reserve (docs/sending.md, Answering). Pure, so the shape
// of every answer is tested without a mailbox: it threads under the person's reply, signs with the mailbox's
// signature, and carries no opt-out line, because it is a personal email to someone who asked for it.

const KEY_PREFIX = 'reply-answer';

export type AnswerInput = {
  to: string;
  fromName?: string;
  subject: string;
  body: string;
  signature: StoredSignature | null;
  replyTo?: ReplyTo;
};

/** The outbound_emails key of the answer to one reply: the same reply always maps to the same key, so it is sent once. */
export function answerKey(replyId: string): string {
  return `${KEY_PREFIX}:${replyId}`;
}

export function buildAnswerEmail(input: AnswerInput): OutboundEmail {
  const signed = input.signature ? addSignature({ text: input.body }, input.signature) : { text: input.body };
  return {
    to: input.to,
    ...(input.fromName ? { fromName: input.fromName } : {}),
    subject: input.subject,
    text: signed.text,
    ...(signed.html ? { html: signed.html } : {}),
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
  };
}

/**
 * What the answer threads on: the person's reply itself, or, when their mail client sent no Message-ID, the campaign
 * email they answered, so the conversation still groups in their inbox.
 */
export function answerReplyTo(reply: StoredReply, connection: ConnectionKind): ReplyTo | undefined {
  const onReply = replyToFor(reply, connection);
  if (onReply) return onReply;
  if (!reply.matchedMessageId) return undefined;
  return { parentMessageId: reply.matchedMessageId, references: [] };
}
