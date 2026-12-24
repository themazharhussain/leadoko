import type { Auth } from '../auth/auth.js';
import type { PlatformRole } from '../auth/platform-role.js';
import type { AuditService } from '../workspaces/audit.service.js';

const SUPER_ADMIN: PlatformRole = 'super_admin';

export type StaffDeps = { auth: Auth; audit: AuditService };

/** Who made the change: a signed-in super admin (their user id and email), or the script (a label only). */
export type ChangedBy = { userId?: string; label: string };

/** What granting would do, so the script can show it before asking. */
export type GrantPlan = { kind: 'already' } | { kind: 'grant'; userId: string; from: string } | { kind: 'create' };

export type GrantResult = { userId: string; created: boolean };

export async function planSuperAdmin(auth: Auth, email: string): Promise<GrantPlan> {
  const found = await (await auth.$context).internalAdapter.findUserByEmail(email);
  if (!found) return { kind: 'create' };
  const role = (found.user as { role?: string }).role ?? 'user';
  return role === SUPER_ADMIN ? { kind: 'already' } : { kind: 'grant', userId: found.user.id, from: role };
}

/**
 * Makes `email` a super_admin (docs/security.md). Someone without an account gets one now, made a super admin from the
 * start, so the sign-up hook gives them no customer workspace and no welcome email. They sign in with an emailed link.
 */
export async function grantSuperAdmin(deps: StaffDeps, email: string, by: ChangedBy): Promise<GrantResult> {
  const context = await deps.auth.$context;
  const plan = await planSuperAdmin(deps.auth, email);
  if (plan.kind === 'already') throw new Error(`${email} is already ${SUPER_ADMIN}.`);

  // An empty name is filled from the email by the same rule a sign-up uses (createAuth, user.create hook).
  const userId =
    plan.kind === 'create'
      ? (await context.internalAdapter.createUser({ email, name: '', role: SUPER_ADMIN }, { method: 'admin' })).id
      : plan.userId;
  if (plan.kind === 'grant') await context.internalAdapter.updateUser(userId, { role: SUPER_ADMIN });

  await deps.audit.recordStaff({
    userId: by.userId ?? userId,
    action: 'user.role.granted',
    targetId: userId,
    details: { role: SUPER_ADMIN, email, from: plan.kind === 'grant' ? plan.from : 'new account', by: by.label },
  });
  return { userId, created: plan.kind === 'create' };
}

/**
 * Takes the super_admin role back and signs them out everywhere: their sessions are deleted, so their next click
 * lands on the sign-in page instead of a dashboard they no longer belong to. Only this action signs anyone out.
 * A person made a super admin here has no workspace; if they sign in again as a customer, the app lets them make one.
 */
export async function revokeSuperAdmin(deps: StaffDeps, userId: string, email: string, by: ChangedBy): Promise<void> {
  const context = await deps.auth.$context;
  await context.internalAdapter.updateUser(userId, { role: 'user' });
  await context.internalAdapter.deleteUserSessions(userId);
  await deps.audit.recordStaff({
    userId: by.userId ?? userId,
    action: 'user.role.revoked',
    targetId: userId,
    details: { role: SUPER_ADMIN, email, by: by.label, signedOut: true },
  });
}
