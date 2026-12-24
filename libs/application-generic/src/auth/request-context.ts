import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AppError } from '../errors/error-codes.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import type { PlatformRole } from './platform-role.js';

/** The signed-in person, set by SessionGuard. `role` is the platform role, never a workspace role. */
export type Viewer = { userId: string; email: string; name: string; role: PlatformRole };

/** The Better Auth session behind the request, set by SessionGuard. Never sent in a reply. */
export type ViewerSession = { id: string };

declare module 'fastify' {
  interface FastifyRequest {
    viewer?: Viewer;
    viewerSession?: ViewerSession;
    workspace?: ActiveWorkspace;
    // Set when a super_admin reached the workspace through a support session rather than a membership.
    support?: { supportSessionId: string };
  }
}

// Both decorators refuse when the guard did not run, so a route that forgot its guard fails closed.
export const CurrentViewer = createParamDecorator((_data: unknown, context: ExecutionContext): Viewer => {
  const { viewer } = context.switchToHttp().getRequest<FastifyRequest>();
  if (!viewer) throw new AppError('UNAUTHENTICATED');
  return viewer;
});

export const CurrentWorkspace = createParamDecorator((_data: unknown, context: ExecutionContext): ActiveWorkspace => {
  const { workspace } = context.switchToHttp().getRequest<FastifyRequest>();
  if (!workspace) throw new AppError('FORBIDDEN');
  return workspace;
});

export const CurrentSession = createParamDecorator((_data: unknown, context: ExecutionContext): ViewerSession => {
  const { viewerSession } = context.switchToHttp().getRequest<FastifyRequest>();
  if (!viewerSession) throw new AppError('UNAUTHENTICATED');
  return viewerSession;
});

export const RequestId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => context.switchToHttp().getRequest<FastifyRequest>().id
);
