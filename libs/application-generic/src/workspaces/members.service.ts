import { DB, type Db } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { AdminLookups } from '../admin/admin-lookups.js';
import type { Auth } from '../auth/auth.js';
import { AUTH } from '../auth/auth.tokens.js';
import { INVITE_EMAIL_METADATA, LINK_EMAIL_METADATA_KEY } from '../auth/link-email.js';
import { isOverLimit } from '../auth/link-rate-limit.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AppError } from '../errors/error-codes.js';
import { VALKEY } from '../queues/valkey.module.js';
import { AuditService } from './audit.service.js';
import type { MemberRole } from './member.schema.js';
import { INVITE_DAYS } from './workspace-invite.schema.js';
import type { ActiveWorkspace } from './workspaces.service.js';

// Invites send mail, so a workspace may send at most this many an hour: plenty for a team, too few to spam.
export const INVITES_PER_HOUR = 20;
// A person who runs several workspaces' invites still sends at most this many an hour in all.
export const INVITES_PER_PERSON_PER_HOUR = 40;
const INVITE_WINDOW_SECONDS = 60 * 60;
const DAY_MS = 86_400_000;
// Where an invited person lands once their link is opened.
const LANDING_PATH = '/interested';
const SIGN_IN_PATH = '/login';

/** One row of the team list: a member, or someone invited who has not signed in yet. */
export type TeamRow = {
  id: string;
  userId?: string;
  name: string;
  email: string;
  role: MemberRole;
  status: 'active' | 'invited';
};

export type InviteInput = { email: string; role: Exclude<MemberRole, 'owner'> };

/** The people in a workspace (docs/sending.md, Team): list, invite by email, make an owner, remove. */
@Injectable()
export class MembersService {
  private readonly logger = new Logger(MembersService.name);

  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly lookups: AdminLookups,
    private readonly audit: AuditService,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(VALKEY) private readonly valkey: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  /** Members first (owners, admins, members), then open invites. A team is small, so it is not paged. */
  async list(workspace: ActiveWorkspace): Promise<TeamRow[]> {
    const [members, invites] = await Promise.all([
      this.db.member.findMany({ where: { workspaceId: workspace.id }, orderBy: { id: 'asc' } }),
      this.db.workspaceInvite.findMany({
        where: { workspaceId: workspace.id, acceptedAt: null },
        orderBy: { id: 'asc' },
      }),
    ]);
    const users = await this.lookups.usersById(members.map((member) => member.userId));
    const rows: TeamRow[] = members.map((member) => {
      const user = users.get(member.userId);
      return {
        id: member.id,
        userId: member.userId,
        name: user?.name ?? '',
        email: user?.email ?? '',
        role: member.role as MemberRole,
        status: 'active',
      };
    });
    rows.sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name));
    for (const invite of invites) {
      rows.push({ id: invite.id, name: '', email: invite.email, role: invite.role as MemberRole, status: 'invited' });
    }
    return rows;
  }

  /**
   * Invites a person by email. Every address gets the same reply and the same emailed sign-in link whether or not it
   * has an account, so an invite never reveals who has one; the person joins by signing in (acceptInvitesFor).
   */
  async invite(
    workspace: ActiveWorkspace,
    inviter: { userId: string; name: string },
    input: InviteInput,
    headers: Headers,
    requestId?: string
  ): Promise<TeamRow> {
    const email = input.email.trim().toLowerCase();
    await this.enforceInviteLimits(workspace.id, inviter.userId);
    const named = await this.db.workspace.findUnique({ where: { id: workspace.id }, select: { name: true } });
    const workspaceName = named?.name ?? 'Leadoko';
    // Leadoko staff never join a customer team: they open a workspace only through an audited support session
    // (docs/security.md). The reply is the same as for anyone, so a customer cannot use invites to find out who is staff.
    if (await this.isStaff(email)) return { id: newId(), name: '', email, role: input.role, status: 'invited' };
    // The team list already shows who is in this workspace, so saying so reveals nothing new.
    if (await this.isMemberHere(workspace.id, email)) {
      throw new AppError('VALIDATION_FAILED', 'That person is already on your team.');
    }
    const row = await this.storeInvite(workspace, email, input.role, inviter.userId);
    await this.audit.record({
      workspaceId: workspace.id,
      userId: inviter.userId,
      action: 'member.invited',
      targetId: row.id,
      details: { email, role: input.role },
      requestId,
    });
    await this.sendInviteLink(email, headers, { workspaceName, invitedBy: inviter.name });
    return row;
  }

  /** Removes a member. The last owner stays, and only an owner may remove another owner. */
  async remove(workspace: ActiveWorkspace, actorId: string, memberId: string, requestId?: string) {
    const member = await this.db.member.findFirst({ where: { id: memberId, workspaceId: workspace.id } });
    if (!member) throw new AppError('NOT_FOUND');
    if (member.role === 'owner') {
      if (workspace.role !== 'owner') throw new AppError('FORBIDDEN');
      const owners = await this.db.member.count({ where: { workspaceId: workspace.id, role: 'owner' } });
      if (owners <= 1) {
        throw new AppError(
          'VALIDATION_FAILED',
          'A workspace needs at least one owner. Make someone else an owner first.'
        );
      }
    }
    await this.db.member.deleteMany({ where: { id: memberId, workspaceId: workspace.id } });
    await this.audit.record({
      workspaceId: workspace.id,
      userId: actorId,
      action: 'member.removed',
      targetId: memberId,
      details: { userId: member.userId, role: member.role },
      requestId,
    });
  }

  /** Makes an existing member an owner too (owners only). Ownership is never handed out by invite. */
  async makeOwner(workspace: ActiveWorkspace, actorId: string, memberId: string, requestId?: string) {
    const member = await this.db.member.findFirst({ where: { id: memberId, workspaceId: workspace.id } });
    if (!member) throw new AppError('NOT_FOUND');
    await this.db.member.updateMany({ where: { id: memberId, workspaceId: workspace.id }, data: { role: 'owner' } });
    if (member.role !== 'owner') {
      await this.audit.record({
        workspaceId: workspace.id,
        userId: actorId,
        action: 'member.made_owner',
        targetId: memberId,
        details: { userId: member.userId, from: member.role },
        requestId,
      });
    }
    const user = (await this.lookups.usersById([member.userId])).get(member.userId);
    return {
      id: member.id,
      userId: member.userId,
      name: user?.name ?? '',
      email: user?.email ?? '',
      role: 'owner' as const,
      status: 'active' as const,
    };
  }

  async removeInvite(workspace: ActiveWorkspace, actorId: string, inviteId: string, requestId?: string) {
    const invite = await this.db.workspaceInvite.findFirst({ where: { id: inviteId, workspaceId: workspace.id } });
    if (!invite) throw new AppError('NOT_FOUND');
    const removed = await this.db.workspaceInvite.deleteMany({ where: { id: inviteId, workspaceId: workspace.id } });
    if (removed.count === 0) throw new AppError('NOT_FOUND');
    await this.audit.record({
      workspaceId: workspace.id,
      userId: actorId,
      action: 'member.invite_removed',
      targetId: inviteId,
      details: { email: invite.email },
      requestId,
    });
  }

  private async enforceInviteLimits(workspaceId: string, userId: string): Promise<void> {
    const overWorkspace = await isOverLimit(
      this.valkey,
      `invites:${workspaceId}`,
      INVITES_PER_HOUR,
      INVITE_WINDOW_SECONDS
    );
    const overPerson = await isOverLimit(
      this.valkey,
      `invites:user:${userId}`,
      INVITES_PER_PERSON_PER_HOUR,
      INVITE_WINDOW_SECONDS
    );
    if (overWorkspace || overPerson) throw new AppError('RATE_LIMITED');
  }

  private async storeInvite(
    workspace: ActiveWorkspace,
    email: string,
    role: MemberRole,
    invitedBy: string
  ): Promise<TeamRow> {
    const expiresAt = new Date(Date.now() + INVITE_DAYS * DAY_MS);
    const invite = await this.db.workspaceInvite.upsert({
      where: { workspaceId_email: { workspaceId: workspace.id, email }, workspaceId: workspace.id },
      create: { workspaceId: workspace.id, email, role, invitedBy, expiresAt },
      update: { role, invitedBy, expiresAt, acceptedAt: null },
    });
    return { id: invite.id, name: '', email, role, status: 'invited' };
  }

  private async isMemberHere(workspaceId: string, email: string): Promise<boolean> {
    const context = await this.auth.$context;
    const found = await context.internalAdapter.findUserByEmail(email);
    if (!found) return false;
    return (await this.db.member.count({ where: { workspaceId, userId: found.user.id } })) > 0;
  }

  private async isStaff(email: string): Promise<boolean> {
    const context = await this.auth.$context;
    const found = await context.internalAdapter.findUserByEmail(email);
    return (found?.user as { role?: string } | undefined)?.role === 'super_admin';
  }

  // Better Auth mints and checks the token; the metadata picks the invite email (libs/application-generic/src/auth/auth.ts).
  private async sendInviteLink(email: string, headers: Headers, invite: { workspaceName: string; invitedBy: string }) {
    const webUrl = this.config.CUSTOMER_URL.replace(/\/+$/, '');
    try {
      await this.auth.api.signInMagicLink({
        headers,
        body: {
          email,
          callbackURL: `${webUrl}${LANDING_PATH}`,
          errorCallbackURL: `${webUrl}${SIGN_IN_PATH}`,
          metadata: { [LINK_EMAIL_METADATA_KEY]: INVITE_EMAIL_METADATA, invite },
        },
      });
    } catch (error) {
      // The membership or invite is already stored; the person can ask for a sign-in link themselves.
      this.logger.error({ err: error }, 'Could not send the invite email');
    }
  }
}

const ROLE_ORDER: Record<MemberRole, number> = { owner: 0, admin: 1, member: 2 };
