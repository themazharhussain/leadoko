import { apiRequest } from '@leadoko/ui/utils/apiClient';
import type { Grant, GrantProvider, GrantUser, PickResult } from '@/types/types';
import type { RedirectReply } from './mailboxesApi';

const grantPath = (grantId: string, rest = '') => `/mailbox-grants/${encodeURIComponent(grantId)}${rest}`;

export type NewGrant = { provider: GrantProvider; domain: string; adminEmail?: string };

/** POST /mailbox-grants: starts a whole-company connection and returns the DNS record that proves the domain. */
export function createGrant(input: NewGrant): Promise<Grant> {
  return apiRequest<Grant>('/mailbox-grants', { method: 'POST', body: input });
}

/** GET /mailbox-grants/:id: one company connection, with its status and DNS record. */
export function getGrant(grantId: string): Promise<Grant> {
  return apiRequest<Grant>(grantPath(grantId));
}

/** POST /mailbox-grants/:id/check: checks the DNS proof and the admin's approval; active when both pass. */
export function checkGrant(grantId: string): Promise<Grant> {
  return apiRequest<Grant>(grantPath(grantId, '/check'), { method: 'POST' });
}

/** POST /mailbox-grants/:id/microsoft-consent: the link a Global Administrator opens to approve. */
export function microsoftConsent(grantId: string): Promise<RedirectReply> {
  return apiRequest<RedirectReply>(grantPath(grantId, '/microsoft-consent'), { method: 'POST' });
}

/**
 * POST /mailbox-grants/google-sign-in: "Sign in with Google" as a super admin; their domain is the one connected.
 * With a connection id, the admin must be on that connection's domain.
 */
export function googleSignIn(grantId?: string): Promise<RedirectReply> {
  return apiRequest<RedirectReply>('/mailbox-grants/google-sign-in', {
    method: 'POST',
    body: grantId ? { grantId } : {},
  });
}

/** GET /mailbox-grants/:id/users: staff on the domain, to pick inboxes from. */
export function listGrantUsers(grantId: string): Promise<GrantUser[]> {
  return apiRequest<GrantUser[]>(grantPath(grantId, '/users'));
}

/** POST /mailbox-grants/:id/mailboxes: connects the picked inboxes (up to 50); each one is tested. */
export function connectGrantUsers(grantId: string, addresses: string[]): Promise<PickResult[]> {
  return apiRequest<PickResult[]>(grantPath(grantId, '/mailboxes'), { method: 'POST', body: { addresses } });
}
