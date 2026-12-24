import { randomBytes } from 'node:crypto';
import MailComposer from 'nodemailer/lib/mail-composer';
import { type OutboundEmail, replyReferences, replySubject } from './outbound-email.js';

// Builds the RFC 5322 message used by SMTP and the Gmail API, so both send byte-for-byte the same shape.

/**
 * A Message-ID on the sending mailbox's own domain, minted before sending so the reservation knows it even if the
 * provider's answer is lost. A Message-ID on someone else's domain is a spam signal.
 */
export function mintMessageId(fromAddress: string): string {
  const domain = fromAddress.split('@')[1]?.toLowerCase();
  if (!domain) throw new Error('A sending address needs a domain');
  return `<${randomBytes(16).toString('hex')}@${domain}>`;
}

/** The headers and fields MailComposer needs; threading headers only for a reply. */
export function composerOptions(fromAddress: string, email: OutboundEmail, messageId: string) {
  const reply = email.replyTo;
  return {
    from: email.fromName ? { name: email.fromName, address: fromAddress } : fromAddress,
    to: email.to,
    subject: reply ? replySubject(email.subject) : email.subject,
    messageId,
    text: email.text,
    ...(email.html ? { html: email.html } : {}),
    ...(reply ? { inReplyTo: reply.parentMessageId, references: replyReferences(reply) } : {}),
    ...(email.headers ? { headers: { ...email.headers } } : {}),
  };
}

/** The whole message as bytes, ready for SMTP DATA or Gmail's `raw`. */
export async function buildRawMessage(fromAddress: string, email: OutboundEmail, messageId: string): Promise<Buffer> {
  const composer = new MailComposer({
    ...composerOptions(fromAddress, email, messageId),
    // Our content is plain text we wrote; nothing in it may make the builder read a file or fetch a URL.
    disableFileAccess: true,
    disableUrlAccess: true,
    newline: 'windows',
  });
  return composer.compile().build();
}
