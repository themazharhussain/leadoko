import '@leadoko/dal/db';
import { defaultSignature, escapeHtml } from './signature-html.js';

// Campaign emails carry the mailbox's full signature under the body (docs/signature.md, Campaign emails). An email
// written as plain text gains an HTML part too, so a signature's links and logo still show.

export type EmailBody = { text: string; html?: string };
export type StoredSignature = { html: string; text: string };

/** The signature a campaign email from this mailbox carries, or null when the customer turned it off. */
export function signatureToAdd(mailbox: {
  displayName?: string | null;
  signature?: PrismaJson.MailboxSignature | null;
}): StoredSignature | null {
  if (!mailbox.signature) return defaultSignature(mailbox.displayName ?? undefined);
  return mailbox.signature.append ? { html: mailbox.signature.html, text: mailbox.signature.text } : null;
}

export function addSignature(body: EmailBody, signature: StoredSignature): EmailBody {
  if (!signature.text && !signature.html) return body;
  const html = body.html ?? textToHtml(body.text);
  return {
    text: signature.text ? `${body.text.trimEnd()}\n\n${signature.text}` : body.text,
    // Its own block with a top margin, not <br><br>: stacked breaks show as extra blank lines in Apple Mail and Outlook.
    html: signature.html ? `${html}<div style="margin-top:16px">${signature.html}</div>` : html,
  };
}

/** A plain-text body as simple HTML: paragraphs at blank lines, line breaks inside them. */
export function textToHtml(text: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}
