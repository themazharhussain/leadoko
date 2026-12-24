import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath, type Page, type PageParams } from '@leadoko/ui/utils/paging';
import type {
  AdminAlerts,
  AdminDomain,
  AdminInboxStatsReply,
  AdminInvoice,
  AdminMailbox,
  AdminMailboxDetail,
  AdminSignature,
  AdminSignatureImport,
  AuditEntry,
  Overview,
  WorkspaceDetail,
  WorkspaceRow,
} from '@/types/types';

/** GET /admin/overview: headline counts across every customer. */
export function getOverview(): Promise<Overview> {
  return apiRequest<Overview>('/admin/overview');
}

/** GET /admin/workspaces?search=: every customer, newest first. */
export function listWorkspaces(params: PageParams): Promise<Page<WorkspaceRow>> {
  return apiRequest<Page<WorkspaceRow>>(listPath('/admin/workspaces', params));
}

/** Pauses a customer: nothing is sent or looked up until started again. The reason goes in the audit log. */
export function pauseWorkspace(workspaceId: string, reason: string) {
  return apiRequest<{ ok: true }>(`/admin/workspaces/${encodeURIComponent(workspaceId)}/pause`, {
    method: 'POST',
    body: { reason },
  });
}

/** Starts a paused customer again. */
export function resumeWorkspace(workspaceId: string) {
  return apiRequest<{ ok: true }>(`/admin/workspaces/${encodeURIComponent(workspaceId)}/resume`, {
    method: 'POST',
    body: {},
  });
}

/** GET /admin/workspaces/:id: one customer, with its members. */
export function getWorkspace(workspaceId: string): Promise<WorkspaceDetail> {
  return apiRequest<WorkspaceDetail>(`/admin/workspaces/${encodeURIComponent(workspaceId)}`);
}

/** GET /admin/workspaces/:id/invoices: a customer's invoices, read from Stripe by our server. */
export function listWorkspaceInvoices(workspaceId: string, cursor?: string): Promise<Page<AdminInvoice>> {
  const path = `/admin/workspaces/${encodeURIComponent(workspaceId)}/invoices`;
  return apiRequest<Page<AdminInvoice>>(cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : path);
}

/** GET /admin/mailboxes?search=&status=&kind=&workspaceId=: every inbox. */
export function listMailboxes(params: PageParams): Promise<Page<AdminMailbox>> {
  return apiRequest<Page<AdminMailbox>>(listPath('/admin/mailboxes', params));
}

/** GET /admin/mailboxes/:id: one inbox with its health and last 30 days. */
export function getMailbox(mailboxId: string): Promise<AdminMailboxDetail> {
  return apiRequest<AdminMailboxDetail>(`/admin/mailboxes/${encodeURIComponent(mailboxId)}`);
}

/** Pause or start one customer inbox from admin (super_admin). */
export function setMailboxPaused(mailboxId: string, paused: boolean): Promise<{ ok: true }> {
  return apiRequest(`/admin/mailboxes/${encodeURIComponent(mailboxId)}/paused`, { method: 'PUT', body: { paused } });
}

/** Disconnect one customer inbox from admin: its sign-in is deleted at once (super_admin). */
export function removeMailbox(mailboxId: string): Promise<{ ok: true }> {
  return apiRequest(`/admin/mailboxes/${encodeURIComponent(mailboxId)}`, { method: 'DELETE' });
}

/** One customer inbox's real numbers over the last `days` days (super_admin). */
export function getMailboxStats(mailboxId: string, days: number): Promise<AdminInboxStatsReply> {
  return apiRequest<AdminInboxStatsReply>(
    `/admin/mailboxes/${encodeURIComponent(mailboxId)}/stats?days=${encodeURIComponent(days)}`
  );
}

/** Change the name people see on emails from one customer inbox (super_admin). */
export function renameMailbox(mailboxId: string, displayName: string): Promise<{ displayName?: string }> {
  return apiRequest(`/admin/mailboxes/${encodeURIComponent(mailboxId)}`, {
    method: 'PATCH',
    body: { displayName },
  });
}

/** One customer inbox's email signature (super_admin). */
export function getMailboxSignature(mailboxId: string): Promise<AdminSignature> {
  return apiRequest<AdminSignature>(`/admin/mailboxes/${encodeURIComponent(mailboxId)}/signature`);
}

/** Change one customer inbox's email signature (super_admin). */
export function saveMailboxSignature(
  mailboxId: string,
  input: { html: string; append: boolean }
): Promise<AdminSignature> {
  return apiRequest<AdminSignature>(`/admin/mailboxes/${encodeURIComponent(mailboxId)}/signature`, {
    method: 'PUT',
    body: input,
  });
}

/** Bring in one customer inbox's Gmail signature (super_admin). */
export function importMailboxSignature(mailboxId: string): Promise<AdminSignatureImport> {
  return apiRequest<AdminSignatureImport>(`/admin/mailboxes/${encodeURIComponent(mailboxId)}/signature/import`, {
    method: 'POST',
  });
}

/** GET /admin/alerts: held inboxes, reputation bounces and failing domains, newest first. */
export function getAlerts(): Promise<AdminAlerts> {
  return apiRequest<AdminAlerts>('/admin/alerts');
}

/** GET /admin/domains?search=&status=&workspaceId=: every sending domain and its records. */
export function listDomains(params: PageParams): Promise<Page<AdminDomain>> {
  return apiRequest<Page<AdminDomain>>(listPath('/admin/domains', params));
}

/** GET /admin/audit-log?workspaceId=&action=: every change, newest first. `action` is a prefix. */
export function listAuditLog(params: PageParams): Promise<Page<AuditEntry>> {
  return apiRequest<Page<AuditEntry>>(listPath('/admin/audit-log', params));
}
