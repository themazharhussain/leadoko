'use client';

import { type QueryKey, useQuery } from '@tanstack/react-query';
import { formatNumber } from '../utils/format';
import type { ListFilters, Page, PageParams } from '../utils/paging';

const PEEK_SIZE = 25;

/**
 * "How many need a look?" from one small page, never the whole list: "3", or
 * "25+" when there are more. `count` is 0 when there are none.
 * The API's lists send no totals, so a peek is the cheapest honest number; use a counts endpoint if one is added.
 */
export function usePeekCount<T>(
  queryKey: QueryKey,
  fetchPage: (params: PageParams) => Promise<Page<T>>,
  filters: ListFilters
): { count: number; label: string | null } {
  const { data } = useQuery({
    queryKey: [...queryKey, 'peek', filters],
    queryFn: () => fetchPage({ ...filters, limit: PEEK_SIZE }),
  });

  const count = data?.items.length ?? 0;
  if (!count) return { count: 0, label: null };
  return { count, label: data?.nextCursor ? `${formatNumber(PEEK_SIZE)}+` : formatNumber(count) };
}
