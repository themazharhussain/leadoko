import { ROUTES } from '../../constants/routes';
import { apiRequest } from '../../utils/apiClient';

export type MemberRole = 'owner' | 'admin' | 'member';

export type SupportSession = { workspaceId: string; workspaceName: string; expiresAt: string };

/** GET /me: the signed-in person, their workspaces, and (staff only) an open support session. */
export type Me = {
  user: { userId: string; email: string; name: string; role: 'user' | 'super_admin' };
  // paused: Leadoko staff paused this workspace, so nothing is sent.
  workspaces: { id: string; name: string; role: MemberRole; paused?: boolean }[];
  supportSession: SupportSession | null;
};

export function getMe(): Promise<Me> {
  return apiRequest<Me>('/me');
}

/**
 * Is anyone signed in? Better Auth answers 200 with null when not, so the sign-in pages can ask without
 * a 401 in the browser's network log.
 */
export async function hasSession(): Promise<boolean> {
  return (await apiRequest<unknown>('/auth/get-session')) !== null;
}

export const isStaff = (me: Me) => me.user.role === 'super_admin';

/** Where someone lands after signing in: staff on the admin dashboard, everyone else on their inbox. */
export function homeFor(me: Me): string {
  return isStaff(me) ? ROUTES.admin : ROUTES.interested;
}

/** The workspace the customer dashboard acts on: the support session's while one is open, else their first. */
export function activeWorkspaceOf(me: Me): { id: string; name: string; paused?: boolean } | null {
  if (me.supportSession) return { id: me.supportSession.workspaceId, name: me.supportSession.workspaceName };
  return me.workspaces[0] ?? null;
}

/** Staff open a customer's dashboard in one click. It is audited, and runs out by itself after an hour. */
export function startSupportSession(workspace: { id: string; name: string }): Promise<SupportSession> {
  const path = `/admin/workspaces/${encodeURIComponent(workspace.id)}/support-session`;
  return apiRequest<SupportSession>(path, { method: 'POST', body: {} });
}

export function endSupportSession(): Promise<void> {
  return apiRequest<void>('/admin/support-session', { method: 'DELETE' });
}
