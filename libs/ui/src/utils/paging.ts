/**
 * Lists are read one page at a time, never whole. Every list request sends
 * `limit` (at most 100) and `cursor`; the API answers `{ items, nextCursor }`.
 */

export const PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

/**
 * One page. `total` (rows matching the filter) and `counts` (rows per filter option, before the option is applied)
 * are optional: the screen shows them only when the API sends them.
 */
export type Page<T> = { items: T[]; nextCursor: string | null; total?: number; counts?: Record<string, number> };

/** Filters a list understands, by name. Empty values are left out of the request. */
export type ListFilters = Record<string, string | undefined>;

/** One page request: the filters plus `limit` and `cursor`. */
export type PageParams = {
  limit?: number;
  cursor?: string;
  search?: string;
  status?: string;
  [filter: string]: string | number | undefined;
};

/** `/mailboxes?limit=25&status=ready`: the path with every non-empty param. */
export function listPath(path: string, params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}
