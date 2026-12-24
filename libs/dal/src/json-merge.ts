import type { Db } from './db.js';
import { Prisma } from './generated/prisma/client.js';

type MergeJson = {
  // The table and jsonb column, as named in schema.prisma's @@map and the model (e.g. "mailboxes", "sync").
  table: string;
  column: string;
  // Top-level keys to set. A nested object is replaced whole. Dates are written as ISO strings, as everywhere.
  set?: Record<string, unknown>;
  // Top-level keys to remove.
  unset?: string[];
  // Which rows, e.g. Prisma.sql`"id" = ${id}::uuid AND "workspaceId" = ${workspaceId}::uuid`. Raw SQL skips the
  // tenancy guard, so on a workspace table it must name the workspace (or run inside acrossWorkspaces).
  where: Prisma.Sql;
};

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Changes some keys of a jsonb column in one atomic UPDATE, so two writers touching different keys never undo each
 * other, and a condition on the same row (e.g. "this id is not already set") holds for the change. Returns how many
 * rows changed.
 */
export function mergeJson(db: Pick<Db, '$executeRaw'>, { table, column, set, unset, where }: MergeJson) {
  if (!IDENTIFIER.test(table)) throw new Error('mergeJson needs plain names');
  return db.$executeRaw`UPDATE ${Prisma.raw(`"${table}"`)}
    SET ${jsonMerged(column, set, unset)}, "updatedAt" = now()
    WHERE ${where}`;
}

/**
 * One `"column" = merged value` assignment, for an UPDATE that changes more than one column at once:
 * Prisma.sql`UPDATE "mailboxes" SET ${jsonMerged('health', {...})}, ${jsonMerged('sync', {...})} WHERE ...`.
 */
export function jsonMerged(column: string, set: Record<string, unknown> = {}, unset: string[] = []): Prisma.Sql {
  if (!IDENTIFIER.test(column)) throw new Error('jsonMerged needs plain names');
  const target = Prisma.raw(`"${column}"`);
  const removed = unset.length ? Prisma.sql` - ${unset}::text[]` : Prisma.empty;
  return Prisma.sql`${target} = (COALESCE(${target}, '{}'::jsonb) || ${JSON.stringify(set)}::jsonb)${removed}`;
}

/** The SQL condition for one key of a jsonb column, compared as text: `jsonText('sync', 'gmailHistoryId')`. */
export function jsonText(column: string, key: string): Prisma.Sql {
  if (!IDENTIFIER.test(column) || !IDENTIFIER.test(key)) throw new Error('jsonText needs plain names');
  return Prisma.raw(`("${column}"->>'${key}')`);
}
