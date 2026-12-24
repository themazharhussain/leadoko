'use client';

import type { ReactNode } from 'react';
import type { PagedList as PagedListData } from '../../hooks/usePagedList';
import type { EmptyArtName } from '../illustrations/EmptyArt';
import EmptyState from './EmptyState';
import ListSkeleton from './ListSkeleton';
import Pager from './Pager';
import { LoadError } from './QueryState';

export type PagedEmpty = { title: string; text?: ReactNode; action?: ReactNode; art?: EmptyArtName };

type PagedListProps<T> = {
  list: PagedListData<T>;
  /** Shown when the page is empty: a title and one line. */
  empty: PagedEmpty;
  /** Before "Showing…" in the pager, e.g. a "Download this list" link. */
  pagerLead?: ReactNode;
  /** Draws the rows of this page: a table, or a stack of cards. */
  children: (items: T[]) => ReactNode;
};

/** Any list fed by `usePagedList`: loading rows, the empty state, errors and the pager, done once. */
export default function PagedList<T>({ list, empty, pagerLead, children }: PagedListProps<T>) {
  if (list.isLoading) return <ListSkeleton />;

  if (list.error) return <LoadError title="We couldn’t load this list" error={list.error} />;

  if (!list.items.length) {
    return (
      <EmptyState title={empty.title} action={empty.action} art={empty.art}>
        {empty.text}
      </EmptyState>
    );
  }

  const turn = (go: () => void) => () => {
    go();
    window.scrollTo({ top: 0 });
  };

  return (
    <>
      {children(list.items)}
      <Pager
        page={list.page}
        pageSize={list.pageSize}
        shown={list.items.length}
        total={list.total}
        hasPrevious={list.hasPrevious}
        hasNext={list.hasNext}
        onPrevious={turn(list.previous)}
        onNext={turn(list.next)}
        lead={pagerLead}
      />
    </>
  );
}
