'use client';

import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import type { ListFilters, Page, PageParams } from '@leadoko/ui/utils/paging';
import type { QueryKey } from '@tanstack/react-query';
import { useState } from 'react';

type AdminListOptions<T> = {
  queryKey: QueryKey;
  fetchPage: (params: PageParams) => Promise<Page<T>>;
  /** The filter pill to start on; `all` sends no status. */
  initialStatus?: string;
  /** The API's name for the pill filter (`status`, or `action` for the audit log). */
  statusParam?: string;
  /** Fixed filters, e.g. one workspace. */
  filters?: ListFilters;
};

/** Every admin list: a filter pill, a search box, the paged rows and the row whose drawer is open. */
export function useAdminList<T>({
  queryKey,
  fetchPage,
  initialStatus = 'all',
  statusParam = 'status',
  filters,
}: AdminListOptions<T>) {
  const [status, setStatus] = useState(initialStatus);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<T | null>(null);
  const list = usePagedList({
    queryKey,
    fetchPage,
    filters: { ...filters, [statusParam]: status === 'all' ? undefined : status },
    search,
  });

  return { status, setStatus, search, setSearch, open, setOpen, list };
}
