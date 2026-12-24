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
  SeedLoad,
  WorkspaceDetail,
  WorkspaceRow,
} from './types';

/** GET /admin/overview: headline counts across every customer. */
export function getOverview(): Promise<Overview> {
  return apiRequest<Overview>('/admin/overview');
}

/** GET /admin/workspaces?search=: every customer, newest first. */
export function listWorkspaces(params: PageParams): Promise<Page<WorkspaceRow>> {
  return apiRequest<Page<WorkspaceRow>>(listPath('/admin/workspaces', params));
}

/** Pauses a customer: nothing is sent, warmed up or looked up until started again. The reason goes in the audit log. */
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

/** GET /admin/mailboxes?search=&status=&kind=&workspaceId=: every inbox, seeds and clients. */
export function listMailboxes(params: PageParams): Promise<Page<AdminMailbox>> {
  return apiRequest<Page<AdminMailbox>>(listPath('/admin/mailboxes', params));
}

/** GET /admin/mailboxes/:id: one inbox with its warm-up state and last 30 days. */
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

/** Disconnect one seed inbox: its sign-in is deleted at once (super_admin). */
export function disconnectSeed(seedId: string): Promise<{ ok: true }> {
  return apiRequest(`/admin/seeds/${encodeURIComponent(seedId)}`, { method: 'DELETE' });
}

/** GET /admin/alerts: held inboxes, reputation bounces and failing domains, newest first. */
export function getAlerts(): Promise<AdminAlerts> {
  return apiRequest<AdminAlerts>('/admin/alerts');
}

/** GET /admin/seed-load: seeds per provider and what each receives a day. */
export function getSeedLoad(): Promise<SeedLoad> {
  return apiRequest<SeedLoad>('/admin/seed-load');
}

/** GET /admin/domains?search=&status=&workspaceId=: every sending domain and its records. */
export function listDomains(params: PageParams): Promise<Page<AdminDomain>> {
  return apiRequest<Page<AdminDomain>>(listPath('/admin/domains', params));
}

/** GET /admin/audit-log?workspaceId=&action=: every change, newest first. `action` is a prefix. */
export function listAuditLog(params: PageParams): Promise<Page<AuditEntry>> {
  return apiRequest<Page<AuditEntry>>(listPath('/admin/audit-log', params));
}

export type SeedRow = {
  id: string;
  address: string;
  provider: string;
  status: string;
  domain: string;
  /** The Google Workspace admin mailbox of its domain, as Zapmail tags it. */
  isAdmin: boolean;
};

/** A seed as Zapmail holds it. Never a secret: the password and the code each have their own call. */
export type SeedZapmail =
  | { found: false }
  | {
      found: true;
      firstName: string;
      lastName: string;
      username: string;
      isAdmin: boolean;
      hasPassword: boolean;
      hasLoginCode: boolean;
    };

/** GET /admin/seeds/:id/zapmail: called when a seed's panel opens (super_admin). */
export function getSeedZapmail(seedId: string): Promise<SeedZapmail> {
  return apiRequest<SeedZapmail>(`/admin/seeds/${encodeURIComponent(seedId)}/zapmail`);
}

/** POST /admin/seeds/:id/zapmail/password: only on a press of the eye; each read is in the staff audit log. */
export function revealSeedPassword(seedId: string): Promise<{ password: string }> {
  return apiRequest<{ password: string }>(`/admin/seeds/${encodeURIComponent(seedId)}/zapmail/password`, {
    method: 'POST',
  });
}

/** GET /admin/seeds/:id/zapmail/code: the current two-step sign-in code and the seconds it has left. */
export function getSeedLoginCode(seedId: string): Promise<{ code: string; expiresInS: number }> {
  return apiRequest<{ code: string; expiresInS: number }>(`/admin/seeds/${encodeURIComponent(seedId)}/zapmail/code`);
}
export type SeedSetup = { clientId: string | null; scopes: string };
export type SeedUser = { address: string; name: string };
export type SeedConnectResult = { address: string; result: 'connected' | 'failed'; reason?: string };

/** The seed inboxes Leadoko owns (super_admin). */
export function listSeeds(): Promise<{ seeds: SeedRow[]; setup: SeedSetup }> {
  return apiRequest<{ seeds: SeedRow[]; setup: SeedSetup }>('/admin/seeds');
}

/** Google mailboxes on a seed domain we could add, read through delegation (super_admin). */
export function availableSeeds(domain: string, adminEmail: string): Promise<{ users: SeedUser[] }> {
  return apiRequest<{ users: SeedUser[] }>('/admin/seeds/available', { method: 'POST', body: { domain, adminEmail } });
}

/** Connect Google addresses as seed inboxes through delegation (super_admin). */
export function connectSeeds(
  domain: string,
  adminEmail: string,
  addresses: string[]
): Promise<{ results: SeedConnectResult[] }> {
  return apiRequest<{ results: SeedConnectResult[] }>('/admin/seeds/connect', {
    method: 'POST',
    body: { domain, adminEmail, addresses },
  });
}

/** Pause or resume one seed. A paused seed is skipped by warm-up until it is resumed (super_admin). */
export function setSeedPaused(seedId: string, paused: boolean): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>(`/admin/seeds/${encodeURIComponent(seedId)}/paused`, {
    method: 'PUT',
    body: { paused },
  });
}

export type SeedGrant = { id: string; provider: string; domain: string; status: string; lastError?: string };
export type SeedGrantUser = { address: string; name: string; connected: boolean };

/** Connect one Google seed inbox with an app password (super_admin). */
export function connectSeedAppPassword(input: {
  address: string;
  appPassword: string;
  displayName?: string;
}): Promise<{ result: SeedConnectResult }> {
  return apiRequest('/admin/seeds/app-password', { method: 'POST', body: input });
}

/** Connect one seed inbox over IMAP/SMTP (super_admin). */
export function connectSeedServer(input: {
  address: string;
  password: string;
  displayName?: string;
  smtpPassword?: string;
}): Promise<{ result: SeedConnectResult }> {
  return apiRequest('/admin/seeds/server', { method: 'POST', body: input });
}

/** Start "Sign in with Microsoft" for one seed inbox; send the browser to the url (super_admin). */
export function startSeedMicrosoft(): Promise<{ url: string }> {
  return apiRequest('/admin/seeds/microsoft/start', { method: 'POST', body: {} });
}

/** Start a Microsoft whole-company seed connection; returns the pending grant (super_admin). */
export function createSeedGrant(domain: string): Promise<SeedGrant> {
  return apiRequest('/admin/seeds/grants', { method: 'POST', body: { domain } });
}

/** The link a Global Administrator opens to sign in and approve for a seed grant (super_admin). */
export function startSeedMicrosoftConsent(grantId: string): Promise<{ url: string }> {
  return apiRequest(`/admin/seeds/grants/${encodeURIComponent(grantId)}/microsoft-consent`, {
    method: 'POST',
    body: {},
  });
}

/** Staff on a seed grant domain, to pick inboxes from (super_admin). */
export function listSeedGrantUsers(grantId: string): Promise<{ users: SeedGrantUser[] }> {
  return apiRequest(`/admin/seeds/grants/${encodeURIComponent(grantId)}/users`);
}

/** Connect picked inboxes through a seed grant; each becomes a seed (super_admin). */
export function connectSeedGrantUsers(grantId: string, addresses: string[]): Promise<{ results: SeedConnectResult[] }> {
  return apiRequest(`/admin/seeds/grants/${encodeURIComponent(grantId)}/mailboxes`, {
    method: 'POST',
    body: { addresses },
  });
}
