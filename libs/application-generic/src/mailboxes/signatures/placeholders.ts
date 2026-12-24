import { escapeHtml } from './signature-html.js';

// One signature written once and saved to many mailboxes (docs/signature.md). The sender fields are filled in for
// each mailbox when it is saved, so a stored signature never holds a placeholder.

export const SIGNATURE_PLACEHOLDERS = ['firstName', 'lastName', 'fullName', 'email'] as const;
export type SignaturePlaceholder = (typeof SIGNATURE_PLACEHOLDERS)[number];

export type SignatureSender = { name?: string; address: string };

const TOKEN = /\{\{\s*sender\.(firstName|lastName|fullName|email)\s*\}\}/g;
const ANY_TOKEN = /\{\{[\s\S]*?\}\}/g;

/** The value of each placeholder for one mailbox: its "send from" name split into first and last, and its address. */
export function senderFields(sender: SignatureSender): Record<SignaturePlaceholder, string> {
  const words = (sender.name ?? '').trim().split(/\s+/).filter(Boolean);
  return {
    firstName: words[0] ?? '',
    lastName: words.slice(1).join(' '),
    fullName: words.join(' '),
    email: sender.address,
  };
}

/** The signature with every placeholder filled for this mailbox; values are escaped when the signature is HTML. */
export function fillSignature(template: string, sender: SignatureSender, options: { html: boolean }): string {
  const fields = senderFields(sender);
  return template.replace(TOKEN, (_match, field: SignaturePlaceholder) =>
    options.html ? escapeHtml(fields[field]) : fields[field]
  );
}

/** Any {{...}} we cannot fill, once each, so the customer fixes it rather than strangers reading it. */
export function unknownPlaceholders(template: string): string[] {
  const unknown = (template.match(ANY_TOKEN) ?? []).filter((token) => !new RegExp(TOKEN.source).test(token));
  return [...new Set(unknown)];
}
