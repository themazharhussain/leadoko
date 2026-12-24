import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { AdminLookups } from '../admin/admin-lookups.js';
import type { Auth } from '../auth/auth.js';
import { AUTH } from '../auth/auth.tokens.js';
import { INVITE_EMAIL_METADATA, LINK_EMAIL_METADATA_KEY } from '../auth/link-email.js';
import { isOverLimit } from '../auth/link-rate-limit.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { acrossWorkspaces } from '../db/tenancy.js';
import { AppError } from '../errors/error-codes.js';
import { VALKEY } from '../queues/valkey.module.js';
import { AuditService } from './audit.service.js';
import type { MemberRole } from './member.schema.js';
import { INVITE_DAYS } from './workspace-invite.schema.js';
import type { ActiveWorkspace } from './workspaces.service.js';

// Invites send mail, so a workspace may send at most this many an hour: plenty for a team, too few to spam.
export const INVITES_PER_HOUR = 20;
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

/** The people in a workspace (docs/portal.md, Team): list, invite by email, make an owner, remove. */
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
   * Adds a person by email. Someone with an account becomes a member at once, unless they already belong to another
   * workspace (one person, one workspace); anyone else gets an invite that their sign-in link turns into a membership. Both are told by email, through the same sign-in link path as the sign-in
   * page, so the invite email is the only way in and nothing else about the account is revealed.
   */
  async invite(
    workspace: ActiveWorkspace,
    inviter: { userId: string; name: string },
    input: InviteInput,
    headers: Headers,
    requestId?: string
  ): Promise<TeamRow> {
    const email = input.email.trim().toLowerCase();
    if (await isOverLimit(this.valkey, `invites:${workspace.id}`, INVITES_PER_HOUR, INVITE_WINDOW_SECONDS)) {
      throw new AppError('RATE_LIMITED');
    }
    const named = await this.db.workspace.findUnique({ where: { id: workspace.id }, select: { name: true } });
    const workspaceName = named?.name ?? 'Leadoko';
    const user = await this.findUser(email);
    // Leadoko staff never join a customer's team: they open a workspace only through an audited support session
    // (docs/admin.md). The reply does not say why, so a customer cannot use invites to find out who is staff.
    if (user?.role === 'super_admin') throw new AppError('MEMBER_NOT_INVITABLE');
    if (user && (await this.inAnotherWorkspace(workspace, user.id))) throw new AppError('MEMBER_HAS_WORKSPACE');
    const row = user
      ? await this.addMember(workspace, user, input.role)
      : await this.storeInvite(workspace, email, input.role, inviter.userId);
    await this.audit.record({
      workspaceId: workspace.id,
      userId: inviter.userId,
      action: user ? 'member.added' : 'member.invited',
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

  private async addMember(workspace: ActiveWorkspace, user: FoundUser, role: MemberRole): Promise<TeamRow> {
    // Already a member: their role is left alone, and the email below is just a fresh sign-in link.
    const member = await this.db.member.upsert({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: user.id }, workspaceId: workspace.id },
      create: { workspaceId: workspace.id, userId: user.id, role },
      update: {},
    });
    return {
      id: member.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      role: member.role as MemberRole,
      status: 'active',
    };
  }

  // A membership of this workspace is fine (the invite just sends a fresh link); any other one is not.
  private async inAnotherWorkspace(workspace: ActiveWorkspace, userId: string): Promise<boolean> {
    const elsewhere = await acrossWorkspaces(
      'one person belongs to one workspace, so an invite checks the others',
      () => this.db.member.findFirst({ where: { userId, NOT: { workspaceId: workspace.id } }, select: { id: true } })
    );
    return elsewhere !== null;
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

  private async findUser(email: string): Promise<FoundUser | null> {
    const context = await this.auth.$context;
    const found = await context.internalAdapter.findUserByEmail(email);
    if (!found) return null;
    const role = (found.user as { role?: string }).role;
    return { id: found.user.id, email: found.user.email, name: found.user.name, role };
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

type FoundUser = { id: string; email: string; name: string; role?: string };

const ROLE_ORDER: Record<MemberRole, number> = { owner: 0, admin: 1, member: 2 };
