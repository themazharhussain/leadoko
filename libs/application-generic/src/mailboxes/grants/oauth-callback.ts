import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyRequest } from 'fastify';
import type { Auth } from '../../auth/auth.js';
import { AppError } from '../../errors/error-codes.js';
import type { ActiveWorkspace, WorkspacesService } from '../../workspaces/workspaces.service.js';
import type { OAuthState } from './oauth-state.js';

/**
 * A seed connect's redirect back to us (docs/admin.md, Seed accounts): the browser must still be signed in as the
 * super admin who started. Seeds are Leadoko's own, so this authorises by platform role, not workspace membership,
 * and returns a handle to the one Leadoko-owned seed workspace the state names.
 */
export async function signedInSuperAdmin(
  auth: Auth,
  request: FastifyRequest,
  state: OAuthState
): Promise<ActiveWorkspace> {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
  if (!session) throw new AppError('CONNECT_EXPIRED', undefined, 'this browser is not signed in to Leadoko');
  if (session.user.id !== state.userId) {
    throw new AppError('CONNECT_EXPIRED', undefined, 'signed in as a different person from the one who started');
  }
  if (session.user.role !== 'super_admin') {
    throw new AppError('CONNECT_EXPIRED', undefined, 'no longer a super admin');
  }
  return { id: state.workspaceId, role: 'owner' };
}

/** A provider's redirect back to us: the browser must still be signed in as the person who started, still a member. */
export async function signedInMember(
  auth: Auth,
  workspaces: WorkspacesService,
  request: FastifyRequest,
  state: OAuthState
) {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
  if (!session) throw new AppError('CONNECT_EXPIRED', undefined, 'this browser is not signed in to Leadoko');
  if (session.user.id !== state.userId) {
    throw new AppError('CONNECT_EXPIRED', undefined, 'signed in as a different person from the one who started');
  }
  const membership = await workspaces.findMembership(state.workspaceId, state.userId);
  if (!membership) throw new AppError('CONNECT_EXPIRED', undefined, 'no longer a member of the workspace');
  return membership;
}
