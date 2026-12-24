import { DB, type Db, type SupportSession } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';
import { AppError } from '../errors/error-codes.js';
import { AuditService } from './audit.service.js';

export const SUPPORT_SESSION_MS = 60 * 60 * 1000;

export type SupportSessionSummary = { workspaceId: string; workspaceName: string; expiresAt: Date };
export type StaffSession = { userId: string; sessionId: string };

/** Staff access to a customer workspace (docs/security.md, Support access). Every start and end is audited. */
@Injectable()
export class SupportSessionsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService
  ) {}

  /** Opens support access to one workspace for an hour. Any access this sign-in already had ends first. */
  async start(
    staff: StaffSession,
    workspaceId: string,
    reason: string | undefined,
    requestId?: string
  ): Promise<SupportSessionSummary> {
    const workspace = await this.db.workspace.findUnique({ where: { id: workspaceId } });
    if (!workspace) throw new AppError('NOT_FOUND');

    await this.end(staff, requestId);
    const expiresAt = new Date(Date.now() + SUPPORT_SESSION_MS);
    const created = await this.db.supportSession.create({
      data: { ...staff, workspaceId, ...(reason ? { reason } : {}), expiresAt },
    });
    await this.audit.record({
      workspaceId,
      userId: staff.userId,
      action: 'support.session.started',
      targetId: created.id,
      details: { ...(reason ? { reason } : {}), expiresAt },
      requestId,
    });
    return { workspaceId, workspaceName: workspace.name, expiresAt };
  }

  /** Ends this sign-in's support access, if it has any. Safe to call twice: only the first call audits. */
  async end(staff: StaffSession, requestId?: string): Promise<void> {
    const active = await this.findActive(staff.sessionId);
    if (!active) return;
    const ended = await this.db.supportSession.updateMany({
      where: { id: active.id, workspaceId: active.workspaceId, endedAt: null },
      data: { endedAt: new Date() },
    });
    if (ended.count === 0) return;
    await this.audit.record({
      workspaceId: active.workspaceId,
      userId: staff.userId,
      action: 'support.session.ended',
      targetId: active.id,
      requestId,
    });
  }

  /** The support session that lets this sign-in into this workspace now, if any. */
  async activeFor(sessionId: string, workspaceId: string): Promise<SupportSession | null> {
    return this.db.supportSession.findFirst({
      where: { workspaceId, sessionId, endedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { id: 'desc' },
    });
  }

  /** For GET /me: where this sign-in currently has support access. */
  async describe(sessionId: string): Promise<SupportSessionSummary | null> {
    const active = await this.findActive(sessionId);
    if (!active) return null;
    const workspace = await this.db.workspace.findUnique({ where: { id: active.workspaceId } });
    return {
      workspaceId: active.workspaceId,
      workspaceName: workspace?.name ?? '',
      expiresAt: active.expiresAt,
    };
  }

  private findActive(sessionId: string): Promise<SupportSession | null> {
    return acrossWorkspaces("a staff member's own support session, found by their sign-in", () =>
      this.db.supportSession.findFirst({
        where: { sessionId, endedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { id: 'desc' },
      })
    );
  }
}
