import { z } from 'zod';

// One email in the same shape for every way a mailbox can be connected. The adapters turn it into SMTP, a Gmail
// API call or Microsoft Graph calls (docs/sending.md).

// The only extra headers a caller may add. Warm-up puts its one-time token in the first (warmup.md §3). The name
// is deliberately plain: a name that says "warm-up" would teach filters to spot warm-up email.
// Campaign emails add the one-click unsubscribe pair (RFC 8058), on connections whose provider accepts them.
export const EXTRA_HEADER_NAMES = ['X-Ref-Code', 'List-Unsubscribe', 'List-Unsubscribe-Post'] as const;
export type ExtraHeaderName = (typeof EXTRA_HEADER_NAMES)[number];

const MAX_SUBJECT_CHARS = 250;
const MAX_TEXT_CHARS = 100_000;
const MAX_HEADER_VALUE_CHARS = 200;
// References can grow with every reply; the newest ids matter most for threading, so older ones are dropped.
export const MAX_REFERENCES = 20;

// A header value or Message-ID must stay on one line, or it could add headers of its own.
const oneLine = /^[^\r\n]*$/;
const messageId = z
  .string()
  .max(998)
  .regex(/^<[^<>\s]+@[^<>\s]+>$/, 'must look like <id@domain>');
const headerValue = z
  .string()
  .max(MAX_HEADER_VALUE_CHARS)
  .regex(/^[\x20-\x7e]*$/, 'printable ASCII on one line');

export const replyToSchema = z.object({
  // The Message-ID of the email being answered, and the References chain it carried.
  parentMessageId: messageId,
  references: z
    .array(messageId)
    .max(MAX_REFERENCES * 5)
    .default([]),
  // Gmail's thread id, so Gmail files the reply in the same conversation.
  gmailThreadId: z.string().max(100).optional(),
  // The parent's Graph id in this mailbox; Outlook threads a reply only when it is built from the parent.
  graphMessageId: z.string().max(500).optional(),
});

export const outboundEmailSchema = z.object({
  to: z.email().max(320),
  // Already cleaned when the mailbox was connected (cleanDisplayName); it is the "from" name people see.
  fromName: z.string().max(100).regex(oneLine).optional(),
  subject: z.string().min(1).max(MAX_SUBJECT_CHARS).regex(oneLine),
  text: z.string().min(1).max(MAX_TEXT_CHARS),
  html: z.string().max(MAX_TEXT_CHARS).optional(),
  replyTo: replyToSchema.optional(),
  headers: z.partialRecord(z.enum(EXTRA_HEADER_NAMES), headerValue).optional(),
});

/** What to send. The sending mailbox is the reservation's, never part of the message. */
export type OutboundEmail = z.infer<typeof outboundEmailSchema>;
export type ReplyTo = z.infer<typeof replyToSchema>;

/** What the provider gave back once it accepted the email. */
export type SentEmail = {
  // The RFC 5322 Message-ID the recipient sees, which a reply's In-Reply-To will name.
  messageId: string;
  // The provider's own id for the message: Gmail message id, Graph immutable id, or the SMTP server's queue reply.
  providerMessageId: string;
  // Gmail threadId or Graph conversationId; SMTP has none.
  threadId?: string;
};

/** The References chain for a reply: the parent's chain plus the parent, newest last, bounded. */
export function replyReferences(replyTo: ReplyTo): string[] {
  const chain = [...replyTo.references.filter((id) => id !== replyTo.parentMessageId), replyTo.parentMessageId];
  return chain.slice(-MAX_REFERENCES);
}

/** "Re: " once, the way every mail client does it, so the subject matches and Gmail keeps the thread. */
export function replySubject(subject: string): string {
  return /^re:/i.test(subject.trim()) ? subject : `Re: ${subject}`;
}
