import { type Db, Prisma } from '@leadoko/dal/db';

// Pausing a customer (docs/security.md): staff stop everything a workspace sends. Every planner skips the paused
// workspaces, and the sender refuses their emails, so an email queued just before the pause never goes either.

type Workspaces = Pick<Db, 'workspace'>;

// A workspace is paused while its `pause` column holds a value.
const PAUSED = { NOT: { pause: { equals: Prisma.AnyNull } } } satisfies Prisma.WorkspaceWhereInput;

/** The ids of every paused workspace, for a planner that works across workspaces. Usually none, so it is cheap. */
export async function pausedWorkspaceIds(db: Workspaces): Promise<Set<string>> {
  const paused = await db.workspace.findMany({ where: PAUSED, select: { id: true } });
  return new Set(paused.map((workspace) => workspace.id));
}

export async function isWorkspacePaused(db: Workspaces, workspaceId: string): Promise<boolean> {
  return (await db.workspace.findFirst({ where: { id: workspaceId, ...PAUSED }, select: { id: true } })) !== null;
}
