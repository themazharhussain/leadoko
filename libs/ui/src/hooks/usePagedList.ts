'use client';

import { keepPreviousData, type QueryKey, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { type ListFilters, PAGE_SIZE, type Page, type PageParams } from '../utils/paging';
import { useDebouncedValue } from './useDebouncedValue';

type PagedListOptions<T> = {
  /** The area's key for this list, e.g. `workspaceKeys.mailboxes()`. Refetching it refreshes every page. */
  queryKey: QueryKey;
  fetchPage: (params: PageParams) => Promise<Page<T>>;
  filters?: ListFilters;
  /** Raw text from the search box; it is sent once typing pauses. */
  search?: string;
  limit?: number;
};

export type PagedList<T> = {
  items: T[];
  /** True only before the first page arrives. Later pages keep showing the previous one while loading. */
  isLoading: boolean;
  error: Error | null;
  /** Asks again after a failed read. */
  retry: () => void;
  /** 1-based. */
  page: number;
  pageSize: number;
  hasPrevious: boolean;
  hasNext: boolean;
  next: () => void;
  previous: () => void;
  /** The filter in force (search included): what an "all matching" action sends instead of ids. */
  filter: ListFilters;
  /** Rows matching the filter, when the API says. */
  total?: number;
  /** Rows per filter option, when the API says. */
  counts?: Record<string, number>;
};

const SEARCH_DELAY_MS = 300;

/**
 * The one way to read a list. Keeps the cursors seen so Previous works, and
 * goes back to page 1 whenever a filter or the search changes.
 */
export function usePagedList<T>({
  queryKey,
  fetchPage,
  filters,
  search = '',
  limit = PAGE_SIZE,
}: PagedListOptions<T>): PagedList<T> {
  const settledSearch = useDebouncedValue(search.trim(), SEARCH_DELAY_MS);
  const filter: ListFilters = { ...filters, search: settledSearch || undefined };
  const filterKey = JSON.stringify(filter);

  // Cursors belong to one filter; a different filter starts again from page 1.
  const [trail, setTrail] = useState<{ key: string; cursors: (string | undefined)[] }>({
    key: filterKey,
    cursors: [undefined],
  });
  const cursors = trail.key === filterKey ? trail.cursors : [undefined];
  const cursor = cursors[cursors.length - 1];

  const query = useQuery({
    queryKey: [...queryKey, 'page', filter, limit, cursor ?? null],
    queryFn: () => fetchPage({ ...filter, limit, cursor }),
    placeholderData: keepPreviousData,
  });

  const nextCursor = query.isPlaceholderData ? null : (query.data?.nextCursor ?? null);

  return {
    items: query.data?.items ?? [],
    isLoading: query.isPending,
    error: query.error,
    retry: () => void query.refetch(),
    page: cursors.length,
    pageSize: limit,
    hasPrevious: cursors.length > 1,
    hasNext: nextCursor !== null,
    next: () => {
      if (nextCursor) setTrail({ key: filterKey, cursors: [...cursors, nextCursor] });
    },
    previous: () => setTrail({ key: filterKey, cursors: cursors.slice(0, -1) }),
    filter,
    total: query.data?.total,
    counts: query.data?.counts,
  };
}
