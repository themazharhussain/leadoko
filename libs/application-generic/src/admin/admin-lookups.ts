import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';

export type UserCard = { email: string; name: string };

/** A groupBy({ by: ['workspaceId'], _count: { _all: true } }) result. */
export type WorkspaceCount = { workspaceId: string; _count: { _all: number } };

/** Names and emails that admin lists show next to ids. Reads only the fields listed, never a whole user. */
@Injectable()
export class AdminLookups {
  constructor(@Inject(DB) private readonly db: Db) {}

  async usersById(userIds: string[]): Promise<Map<string, UserCard>> {
    const ids = [...new Set(userIds)];
    if (ids.length === 0) return new Map();
    const users = await this.db.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, email: true, name: true },
    });
    return new Map(users.map((user) => [user.id, { email: user.email, name: user.name }]));
  }

  /**
   * When each person last signed in, for staff only. Accounts from before the time was stamped fall back to their
   * newest session still stored; absent when neither is known.
   */
  async lastSignIns(userIds: string[]): Promise<Map<string, Date>> {
    const ids = [...new Set(userIds)];
    if (ids.length === 0) return new Map();
    const users = await this.db.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, lastSignInAt: true },
    });
    const found = new Map<string, Date>();
    for (const user of users) if (user.lastSignInAt) found.set(user.id, user.lastSignInAt);
    const missing = ids.filter((id) => !found.has(id));
    if (missing.length === 0) return found;
    const sessions = await this.db.session.groupBy({
      by: ['userId'],
      where: { userId: { in: missing } },
      _max: { createdAt: true },
    });
    for (const session of sessions) if (session._max.createdAt) found.set(session.userId, session._max.createdAt);
    return found;
  }

  async workspaceNames(workspaceIds: string[]): Promise<Map<string, string>> {
    if (workspaceIds.length === 0) return new Map();
    const workspaces = await this.db.workspace.findMany({
      where: { id: { in: workspaceIds } },
      select: { id: true, name: true },
    });
    return new Map(workspaces.map((workspace) => [workspace.id, workspace.name]));
  }
}

export function toCountMap(counts: WorkspaceCount[]): Map<string, number> {
  return new Map(counts.map((row) => [row.workspaceId, row._count._all]));
}
