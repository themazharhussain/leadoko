import { isId } from '@leadoko/dal/ids';
import { type CanActivate, type ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { AppError } from '../errors/error-codes.js';
import { AuditService } from './audit.service.js';
import type { MemberRole } from './member.schema.js';
import { SupportSessionsService } from './support-sessions.service.js';
import { type ActiveWorkspace, WorkspacesService } from './workspaces.service.js';

// The frontend sends the workspace the person is working in. It is a choice, never proof: membership is checked.
export const WORKSPACE_HEADER = 'x-workspace-id';
const REQUIRED_ROLES = 'leadoko:requiredRoles';
const READ_METHODS = new Set(['GET', 'HEAD']);
// A download takes customer data out of the platform, so staff reads of it are recorded like a change (export.csv).
const EXPORT_ROUTE = /\/export(\.[a-z]+)?$/;

/** Limits a route to members with one of these roles. Only takes effect together with WorkspaceGuard. */
export const RequireRole = (...roles: MemberRole[]) => SetMetadata(REQUIRED_ROLES, roles);

/**
 * For every customer route: resolves the active workspace and proves the caller is a member of it, or a super_admin
 * with an open support session for it (docs/security.md).
 */
@Injectable()
export class WorkspaceGuard implements CanActivate {
  constructor(
    private readonly workspaces: WorkspacesService,
    private readonly supportSessions: SupportSessionsService,
    private readonly audit: AuditService,
    private readonly reflector: Reflector
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    if (!request.viewer) throw new AppError('UNAUTHENTICATED');

    const workspace = await this.resolve(request);
    const roles = this.reflector.getAllAndOverride<MemberRole[] | undefined>(REQUIRED_ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles && !roles.includes(workspace.role)) throw new AppError('FORBIDDEN');

    request.workspace = workspace;
    return true;
  }

  private async resolve(request: FastifyRequest): Promise<ActiveWorkspace> {
    const header = request.headers[WORKSPACE_HEADER];
    const userId = request.viewer?.userId ?? '';
    if (typeof header === 'string') {
      // A workspace that exists but is not yours answers exactly like one that does not exist.
      if (!isId(header)) throw new AppError('NOT_FOUND');
      const workspaceId = header;
      const membership = await this.workspaces.findMembership(workspaceId, userId);
      return membership ?? this.resolveSupport(request, workspaceId);
    }

    // No choice sent: fine when there is only one workspace to choose.
    const all = await this.workspaces.listForUser(userId);
    const only = all.length === 1 ? all[0] : undefined;
    if (!only) throw new AppError('VALIDATION_FAILED', 'Choose a workspace to continue.');
    return { id: only.id, role: only.role };
  }

  private async resolveSupport(request: FastifyRequest, workspaceId: string): Promise<ActiveWorkspace> {
    const { viewer, viewerSession } = request;
    if (!viewer || !viewerSession || viewer.role !== 'super_admin') throw new AppError('NOT_FOUND');
    const support = await this.supportSessions.activeFor(viewerSession.id, workspaceId);
    if (!support) throw new AppError('NOT_FOUND');

    request.support = { supportSessionId: support.id };
    // Recorded before the change runs, so an attempt that fails halfway is still on record. Never the body.
    if (!READ_METHODS.has(request.method) || EXPORT_ROUTE.test(request.routeOptions.url ?? '')) {
      await this.audit.record({
        workspaceId,
        userId: viewer.userId,
        action: 'support.request',
        targetId: support.id,
        details: { method: request.method, route: request.routeOptions.url },
        requestId: request.id,
      });
    }
    // Staff act with an owner's rights during support: the privacy policy says so, and every change is audited.
    return { id: workspaceId, role: 'owner' };
  }
}
