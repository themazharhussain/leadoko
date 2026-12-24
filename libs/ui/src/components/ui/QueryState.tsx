import type { ReactNode } from 'react';
import EmptyState from './EmptyState';
import Loading from './Loading';
import Skeleton from './Skeleton';

type QueryStateProps<T> = {
  /** A React Query result, or anything shaped like one. */
  query: { data: T | undefined; error: Error | null };
  /** A content-shaped loading block (`h-24 rounded-xl`) when the shape is known; otherwise a small spinner. */
  skeleton?: string;
  /** Says what failed to load, e.g. "We couldn’t load this workspace". */
  failure?: string;
  children: (data: T) => ReactNode;
};

/** One read that isn't a list: a loading block or spinner, then the API's own message if it failed, else the content. */
export default function QueryState<T>({
  query,
  skeleton,
  failure = 'We couldn’t load this',
  children,
}: QueryStateProps<T>) {
  if (query.error) return <LoadError title={failure} error={query.error} />;
  if (query.data === undefined) return skeleton ? <Skeleton className={skeleton} /> : <Loading />;
  return children(query.data);
}

/** A read that failed. The message is the API's own sentence (or the client's network message), never raw text. */
export function LoadError({ title, error }: { title: string; error: Error }) {
  return <EmptyState title={title}>{error.message}</EmptyState>;
}
