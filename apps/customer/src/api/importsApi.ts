import { apiRequest } from '@leadoko/ui/utils/apiClient';
import type { ImportCheck, MailboxImport } from '@/types/types';

/** POST /mailboxes/imports/check: which rows of a CSV are ready to import and why the others are not. Saves nothing. */
export function checkImport(csv: string): Promise<ImportCheck> {
  return apiRequest<ImportCheck>('/mailboxes/imports/check', { method: 'POST', body: { csv } });
}

/** POST /mailboxes/imports: imports the ready rows of a CSV of up to 500 inboxes. Runs in the background. */
export function startImport(csv: string): Promise<MailboxImport> {
  return apiRequest<MailboxImport>('/mailboxes/imports', { method: 'POST', body: { csv } });
}

/** GET /mailboxes/imports/:id: progress and per-row results. */
export function getImport(importId: string): Promise<MailboxImport> {
  return apiRequest<MailboxImport>(`/mailboxes/imports/${encodeURIComponent(importId)}`);
}
