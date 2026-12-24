import { DB, type Db, isUniqueViolation } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { acrossWorkspaces } from '../db/tenancy.js';
import type { ProviderSplit } from '../warmup/plan/provider-split.js';
import { AuditService } from './audit.service.js';
import type { MemberRole } from './member.schema.js';

export type WorkspaceSummary = {
  id: string;
  name: string;
  role: MemberRole;
  providerSplit?: ProviderSplit;
  // Paused by Leadoko staff: the app shows the customer why nothing is sending.
  paused?: boolean;
};
/** The business details the writing help draws on: the workspace name and what it sells. */
export type WorkspaceBusiness = { name: string; sell: string };
export type ActiveWorkspace = { id: string; role: MemberRole };

@Injectable()
export class WorkspacesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService
  ) {}

  /**
   * Turns a new account's newest open invite into a membership (libs/application-generic/src/workspaces/members.service.ts). One person
   * belongs to one workspace, so older invites from other workspaces are left to expire. Called from the sign-up
   * hook, so it looks across workspaces: the person has no workspace yet to scope by.
   */
  async acceptInvitesFor(userId: string, email: string): Promise<number> {
    const now = new Date();
    const newest = await acrossWorkspaces("a new account's invites, which name the workspace it joins", () =>
      this.db.workspaceInvite.findMany({
        where: { email: email.toLowerCase(), acceptedAt: null, expiresAt: { gt: now } },
        orderBy: { updatedAt: 'desc' },
        take: 1,
      })
    );
    for (const invite of newest) {
      try {
        await this.db.member.create({ data: { workspaceId: invite.workspaceId, userId, role: invite.role } });
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
      await this.db.workspaceInvite.updateMany({
        where: { id: invite.id, workspaceId: invite.workspaceId },
        data: { acceptedAt: now },
      });
    }
    return newest.length;
  }

  /** Creates a workspace with the caller as its owner. */
  async createWithOwner(userId: string, name: string, requestId?: string): Promise<WorkspaceSummary> {
    const workspace = await this.db.workspace.create({ data: { name, createdBy: userId } });
    // Written after the workspace on purpose: if this fails, the workspace has no members, so nobody can reach it.
    await this.db.member.create({ data: { workspaceId: workspace.id, userId, role: 'owner' } });
    await this.audit.record({ workspaceId: workspace.id, userId, action: 'workspace.created', requestId });
    return { id: workspace.id, name: workspace.name, role: 'owner' };
  }

  /** Every workspace the person belongs to, for the workspace switcher after sign-in. */
  async listForUser(userId: string): Promise<WorkspaceSummary[]> {
    const memberships = await acrossWorkspaces("the signed-in person's own memberships", () =>
      this.db.member.findMany({ where: { userId }, orderBy: { id: 'asc' } })
    );
    const workspaces = await this.db.workspace.findMany({
      where: { id: { in: memberships.map((m) => m.workspaceId) } },
    });
    const byId = new Map(workspaces.map((workspace) => [workspace.id, workspace]));

    return memberships.flatMap((membership) => {
      const workspace = byId.get(membership.workspaceId);
      if (!workspace) return [];
      const summary = { id: membership.workspaceId, name: workspace.name, role: membership.role as MemberRole };
      return [workspace.pause ? { ...summary, paused: true } : summary];
    });
  }

  async findMembership(workspaceId: string, userId: string): Promise<ActiveWorkspace | null> {
    const membership = await this.db.member.findFirst({ where: { workspaceId, userId } });
    return membership ? { id: membership.workspaceId, role: membership.role as MemberRole } : null;
  }

  async describe(active: ActiveWorkspace): Promise<WorkspaceSummary> {
    const workspace = await this.db.workspace.findUnique({ where: { id: active.id } });
    // The member guard already proved membership, so a missing workspace means it was deleted meanwhile.
    return {
      id: active.id,
      name: workspace?.name ?? '',
      role: active.role,
      providerSplit: workspace?.providerSplit ? splitShares(workspace.providerSplit) : undefined,
    };
  }

  /** The share of warm-up seeds at each provider (docs/warmup-patterns.md, Provider split), set by hand. */
  async setProviderSplit(
    active: ActiveWorkspace,
    split: ProviderSplit,
    userId: string,
    requestId?: string
  ): Promise<WorkspaceSummary> {
    const providerSplit = { ...splitShares(split), source: 'manual' as const, updatedAt: new Date() };
    await this.db.workspace.updateMany({ where: { id: active.id }, data: { providerSplit } });
    const workspace = await this.db.workspace.findUnique({ where: { id: active.id }, select: { name: true } });
    await this.audit.record({
      workspaceId: active.id,
      userId,
      action: 'workspace.provider_split_set',
      details: splitShares(split),
      requestId,
    });
    return { id: active.id, name: workspace?.name ?? '', role: active.role, providerSplit: splitShares(split) };
  }

  async rename(active: ActiveWorkspace, name: string, userId: string, requestId?: string): Promise<WorkspaceSummary> {
    const previous = await this.db.workspace.findUnique({ where: { id: active.id }, select: { name: true } });
    await this.db.workspace.updateMany({ where: { id: active.id }, data: { name } });
    await this.audit.record({
      workspaceId: active.id,
      userId,
      action: 'workspace.renamed',
      details: { from: previous?.name, to: name },
      requestId,
    });
    return { id: active.id, name, role: active.role };
  }

  /** The sending plan: emails a day the customer aims for, or null before they have set one. */
  async sendingPlan(active: ActiveWorkspace): Promise<{ perDay: number | null }> {
    const workspace = await this.db.workspace.findUnique({
      where: { id: active.id },
      select: { sendPlanPerDay: true },
    });
    return { perDay: workspace?.sendPlanPerDay ?? null };
  }

  async saveSendingPlan(
    active: ActiveWorkspace,
    perDay: number,
    userId: string,
    requestId?: string
  ): Promise<{ perDay: number }> {
    const previous = await this.db.workspace.findUnique({
      where: { id: active.id },
      select: { sendPlanPerDay: true },
    });
    await this.db.workspace.updateMany({ where: { id: active.id }, data: { sendPlanPerDay: perDay } });
    await this.audit.record({
      workspaceId: active.id,
      userId,
      action: 'workspace.plan_saved',
      details: { from: previous?.sendPlanPerDay ?? null, to: perDay },
      requestId,
    });
    return { perDay };
  }

  async describeBusiness(active: ActiveWorkspace): Promise<WorkspaceBusiness> {
    const workspace = await this.db.workspace.findUnique({
      where: { id: active.id },
      select: { name: true, sell: true },
    });
    return { name: workspace?.name ?? '', sell: workspace?.sell ?? '' };
  }

  async saveBusiness(
    active: ActiveWorkspace,
    business: WorkspaceBusiness,
    userId: string,
    requestId?: string
  ): Promise<WorkspaceBusiness> {
    const previous = await this.db.workspace.findUnique({ where: { id: active.id }, select: { name: true } });
    await this.db.workspace.updateMany({
      where: { id: active.id },
      data: { name: business.name, sell: business.sell },
    });
    await this.audit.record({
      workspaceId: active.id,
      userId,
      action: 'workspace.business_saved',
      details: { from: previous?.name, to: business.name },
      requestId,
    });
    return business;
  }
}

function splitShares(split: ProviderSplit): ProviderSplit {
  return { google: split.google, microsoft: split.microsoft, other: split.other };
}
