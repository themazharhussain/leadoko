'use client';

import type { ReactNode } from 'react';
import type { PagedList as PagedListData } from '../../hooks/usePagedList';
import PagedList, { type PagedEmpty } from './PagedList';
import Panel from './Panel';
import Table, { type TableProps } from './Table';

type PagedTableProps<T> = Omit<TableProps<T>, 'rows'> & {
  list: PagedListData<T>;
  empty: PagedEmpty;
  /** Before "Showing…" in the pager, e.g. a "Download this list" link. */
  pagerLead?: ReactNode;
};

/** A table fed by `usePagedList`, in a card, with the pager under it. */
export default function PagedTable<T>({ list, empty, pagerLead, ...table }: PagedTableProps<T>) {
  return (
    <PagedList list={list} empty={empty} pagerLead={pagerLead} pagerInside>
      {(rows, pager) => (
        <Panel>
          <Table {...table} rows={rows} />
          {pager}
        </Panel>
      )}
    </PagedList>
  );
}
