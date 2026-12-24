import type { SelectionTarget } from '@leadoko/ui/hooks/useSelection';
import { apiRequest } from '@leadoko/ui/utils/apiClient';
import type { MailboxSignature } from '@/types/types';

// Signatures (docs/signature.md in the backend).

const path = (mailboxId: string, rest = '') => `/mailboxes/${encodeURIComponent(mailboxId)}/signature${rest}`;

/** GET /mailboxes/:id/signature */
export function getSignature(mailboxId: string): Promise<MailboxSignature> {
  return apiRequest<MailboxSignature>(path(mailboxId));
}

/** PUT /mailboxes/:id/signature: the server fills placeholders and cleans the HTML, and answers what it kept. */
export function saveSignature(mailboxId: string, input: { html: string; append: boolean }): Promise<MailboxSignature> {
  return apiRequest<MailboxSignature>(path(mailboxId), { method: 'PUT', body: input });
}

/** PUT /mailboxes/signatures: one signature for the ticked accounts, or every account matching the filter. */
export function saveSignatures(html: string, target: SelectionTarget): Promise<{ count: number }> {
  return apiRequest<{ count: number }>('/mailboxes/signatures', { method: 'PUT', body: { html, ...target } });
}

export type SignatureImport = { result: 'imported' | 'empty'; signature: MailboxSignature };

/** POST /mailboxes/:id/signature/import: whole company Google accounts only. */
export function importSignature(mailboxId: string): Promise<SignatureImport> {
  return apiRequest<SignatureImport>(path(mailboxId, '/import'), { method: 'POST' });
}
