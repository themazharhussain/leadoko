import type { ListFilters } from '../utils/paging';

/** What a bulk action acts on: the ticked ids, or every row matching the filter (never a list of every id). */
export type SelectionTarget = { ids: string[] } | { filter: ListFilters };

export type PageTickState = 'all' | 'some' | 'none';
