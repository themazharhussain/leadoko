import { isId } from '@leadoko/dal/ids';
import { z } from 'zod';
import { AppError } from '../errors/error-codes.js';

// Every list the API returns is paged the same way: newest first by id, with an opaque cursor naming the last record
// seen. Ids are UUIDv7, so they sort by creation time. Keyset paging stays fast at any depth and never skips or
// repeats a record when new ones arrive.

export const PAGE_SIZE_DEFAULT = 25;
export const PAGE_SIZE_MAX = 100;
const SEARCH_MAX_CHARS = 100;

/** Query string for a paged list. Routes extend it with their own filters. */
export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
  cursor: z.string().max(64).optional().meta({ description: 'nextCursor from the previous page' }),
});

/** Free-text search shared by every list that has one. Blank means "no search". */
export const searchParam = z
  .string()
  .trim()
  .max(SEARCH_MAX_CHARS)
  .optional()
  .transform((value) => value || undefined);

export type PageQuery = z.infer<typeof pageQuerySchema>;
export type Page<T> = { items: T[]; nextCursor: string | null };

type CursorWhere = { id?: { lt: string } };

/** The reply shape of a paged list, for the docs. */
export function pageReply<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}

/**
 * What to ask the database for one page: the cursor as a `where`, the order, and one more record than the page
 * holds, so toPage can tell whether another page follows without a count. Spread into findMany:
 * `const { where, orderBy, take } = pageQuery(page)`.
 */
export function pageQuery(page: PageQuery): { where: CursorWhere; orderBy: { id: 'desc' }; take: number } {
  const where: CursorWhere = page.cursor ? { id: { lt: decodeCursor(page.cursor) } } : {};
  return { where, orderBy: { id: 'desc' }, take: page.limit + 1 };
}

/** Turns the records pageQuery fetched into the reply. */
export function toPage<D extends { id: string }, T>(rows: D[], page: PageQuery, toItem: (row: D) => T): Page<T> {
  const items = rows.slice(0, page.limit);
  const last = items.at(-1);
  const hasMore = rows.length > page.limit && last !== undefined;
  return { items: items.map(toItem), nextCursor: hasMore ? encodeCursor(last.id) : null };
}

/** A case-insensitive "contains" filter for a text column. Prisma escapes the text, so a search is never a pattern. */
export function containsText(text: string): { contains: string; mode: 'insensitive' } {
  return { contains: text, mode: 'insensitive' };
}

/** A "starts with" filter, for dotted names such as audit actions. */
export function startsWithText(text: string): { startsWith: string } {
  return { startsWith: text };
}

export function encodeCursor(id: string): string {
  return Buffer.from(id.replace(/-/g, ''), 'hex').toString('base64url');
}

function decodeCursor(cursor: string): string {
  const hex = Buffer.from(cursor, 'base64url').toString('hex');
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  // Round-tripping catches characters base64url silently drops, so only a cursor we minted is accepted.
  if (hex.length !== 32 || !isId(id) || encodeCursor(id) !== cursor) throw new AppError('INVALID_CURSOR');
  return id;
}
