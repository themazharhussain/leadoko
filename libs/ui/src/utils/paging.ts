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

/**
 * One page of example rows, cut the way the API cuts them, so the UI pages the
 * same with or without the API. The cursor is simply the offset.
 * TODO: Apply api here. Delete with the example data.
 */
export function examplePage<T>(
  rows: readonly T[],
  { limit = PAGE_SIZE, cursor }: PageParams,
  counts?: Record<string, number>
): Page<T> {
  const size = Math.min(Math.max(1, limit), MAX_PAGE_SIZE);
  const start = cursor ? Number(cursor) : 0;
  const end = start + size;
  return {
    items: rows.slice(start, end),
    nextCursor: end < rows.length ? String(end) : null,
    total: rows.length,
    counts,
  };
}

/**
 * Rows per filter option, plus `all`, for the numbers beside filter pills. For example data only.
 * TODO: Apply api here. Delete with the example data.
 */
export function exampleCounts<T>(rows: readonly T[], optionOf: (row: T) => string | undefined): Record<string, number> {
  const counts: Record<string, number> = { all: rows.length };
  for (const row of rows) {
    const option = optionOf(row);
    if (option) counts[option] = (counts[option] ?? 0) + 1;
  }
  return counts;
}

/** True when `search` is empty or any of `texts` contains it, ignoring case. For example data only. */
export function matchesSearch(search: string | undefined, ...texts: (string | undefined)[]): boolean {
  const needle = search?.trim().toLowerCase();
  if (!needle) return true;
  return texts.some((text) => text?.toLowerCase().includes(needle));
}

/**
 * One page of the rows in the chosen `status`, with a count per status for the filter pills. For example data only.
 * TODO: Apply api here. Delete with the example data.
 */
export function exampleStatusPage<T>(
  rows: readonly T[],
  statusOf: (row: T) => string | undefined,
  params: PageParams
): Page<T> {
  return examplePage(
    rows.filter((row) => !params.status || statusOf(row) === params.status),
    params,
    exampleCounts(rows, statusOf)
  );
}
