import type { SelectionTarget } from '@leadoko/ui/hooks/useSelection';
import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath, type Page, type PageParams } from '@leadoko/ui/utils/paging';
import type { ConnectMethods, DetectedHost, Mailbox, MailboxBulkAction, ServerConnect } from '@/types/types';

const mailboxPath = (mailboxId: string, rest = '') => `/mailboxes/${encodeURIComponent(mailboxId)}${rest}`;

/** GET /mailboxes?search=&status=: this workspace's inboxes, newest first. */
export function listMailboxes(params: PageParams): Promise<Page<Mailbox>> {
  return apiRequest<Page<Mailbox>>(listPath('/mailboxes', params));
}

/** DELETE /mailboxes/:id: stops sending and deletes its login at once. */
export function removeMailbox(mailboxId: string): Promise<void> {
  return apiRequest<void>(mailboxPath(mailboxId), { method: 'DELETE' });
}

/** PATCH /mailboxes/:id: the name people see on emails from this inbox (owner or admin). */
export function renameMailbox(mailboxId: string, displayName: string): Promise<Mailbox> {
  return apiRequest<Mailbox>(mailboxPath(mailboxId), { method: 'PATCH', body: { displayName } });
}

/** POST /mailboxes/bulk: pause, start or remove many at once (owner or admin). "All that match" sends the filter. */
export function bulkMailboxes(action: MailboxBulkAction, target: SelectionTarget): Promise<{ count: number }> {
  return apiRequest<{ count: number }>('/mailboxes/bulk', { method: 'POST', body: { action, ...target } });
}

/** A new password for an inbox that stopped working; its history is kept. */
export function reconnectWithPassword(mailbox: Mailbox, password: string): Promise<Mailbox> {
  const google = mailbox.auth === 'app_password';
  const path = mailboxPath(mailbox.id, google ? '/app-password' : '/password');
  return apiRequest<Mailbox>(path, { method: 'PUT', body: google ? { appPassword: password } : { password } });
}

/** GET /mailboxes/connect/methods: which ways of connecting are switched on. */
export function getConnectMethods(): Promise<ConnectMethods> {
  return apiRequest<ConnectMethods>('/mailboxes/connect/methods');
}

export type AppPasswordConnect = { address: string; appPassword: string; displayName?: string };

/** POST /mailboxes/google/app-password: tested with Google before anything is saved. */
export function connectAppPassword(input: AppPasswordConnect): Promise<Mailbox> {
  return apiRequest<Mailbox>('/mailboxes/google/app-password', { method: 'POST', body: input });
}

/** GET /mailboxes/server/settings: who hosts an address, and their servers when we know them. */
export function detectHost(address: string): Promise<DetectedHost> {
  return apiRequest<DetectedHost>(listPath('/mailboxes/server/settings', { address }));
}

/** POST /mailboxes/server: any other provider over IMAP and SMTP, tested first. */
export function connectServer(input: ServerConnect): Promise<Mailbox> {
  return apiRequest<Mailbox>('/mailboxes/server', { method: 'POST', body: input });
}

/** Where to send the browser. Null only from a service still on example data (there is nowhere to go). */
export type RedirectReply = { url: string | null };

/** POST /mailboxes/microsoft/start. With a mailbox id it signs that inbox in again. */
export function startMicrosoft(mailboxId?: string): Promise<RedirectReply> {
  return apiRequest<RedirectReply>('/mailboxes/microsoft/start', { method: 'POST', body: { mailboxId } });
}

/** GET /mailboxes/microsoft/admin-approval-link: for when Microsoft says "Need admin approval". */
export function getAdminApprovalLink(): Promise<RedirectReply> {
  return apiRequest<RedirectReply>('/mailboxes/microsoft/admin-approval-link');
}
