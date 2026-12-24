import type { FastifyRequest } from 'fastify';
import type { Auth } from '../../auth/auth.js';
import { trustedHeaders } from '../../auth/web-request.js';
import { AppError } from '../../errors/error-codes.js';
import type { WorkspacesService } from '../../workspaces/workspaces.service.js';
import type { OAuthState } from './oauth-state.js';

/** A provider's redirect back to us: the browser must still be signed in as the person who started, still a member. */
export async function signedInMember(
  auth: Auth,
  workspaces: WorkspacesService,
  request: FastifyRequest,
  state: OAuthState
) {
  const session = await auth.api.getSession({ headers: trustedHeaders(request) });
  if (!session) throw new AppError('CONNECT_EXPIRED', undefined, 'this browser is not signed in to Leadoko');
  if (session.user.id !== state.userId) {
    throw new AppError('CONNECT_EXPIRED', undefined, 'signed in as a different person from the one who started');
  }
  const membership = await workspaces.findMembership(state.workspaceId, state.userId);
  if (!membership) throw new AppError('CONNECT_EXPIRED', undefined, 'no longer a member of the workspace');
  // Connecting an inbox is for owners and admins, so the role is checked again here, not only when the link was made.
  if (membership.role !== 'owner' && membership.role !== 'admin') {
    throw new AppError('CONNECT_EXPIRED', undefined, 'no longer an owner or admin of the workspace');
  }
  return membership;
}
