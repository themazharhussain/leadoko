import type { ReactNode } from 'react';
import { errorMessage } from '../../utils/apiClient';
import Button from './Button';
import EmptyState from './EmptyState';
import Loading from './Loading';
import Skeleton from './Skeleton';

type QueryStateProps<T> = {
  /** A React Query result, or anything shaped like one. */
  query: { data: T | undefined; error: Error | null };
  /** A content-shaped loading block (`h-24 rounded-xl`) when the shape is known; otherwise a small spinner. */
  skeleton?: string;
  /** Any other loading block (a `ListSkeleton`); wins over `skeleton`. */
  loading?: ReactNode;
  /** Says what failed to load, e.g. "We couldn’t load this workspace". */
  failure?: string;
  children: (data: T) => ReactNode;
};

/** One read that isn't a list: a loading block or spinner, then the API's own message if it failed, else the content. */
export default function QueryState<T>({
  query,
  skeleton,
  loading,
  failure = 'We couldn’t load this',
  children,
}: QueryStateProps<T>) {
  if (query.error) return <LoadError title={failure} error={query.error} />;
  if (query.data === undefined) {
    if (loading) return loading;
    return skeleton ? <Skeleton className={skeleton} /> : <Loading />;
  }
  return children(query.data);
}

/**
 * A read that failed. The message is the API's own sentence (or the client's network message), never raw text.
 * `onRetry` adds a "Try again" button.
 */
export function LoadError({ title, error, onRetry }: { title: string; error: Error; onRetry?: () => void }) {
  return (
    <div role="alert">
      <EmptyState
        title={title}
        action={
          onRetry ? (
            <Button variant="ghost" size="sm" onClick={onRetry}>
              Try again
            </Button>
          ) : undefined
        }
      >
        {errorMessage(error, 'Please try again in a moment.')}
      </EmptyState>
    </div>
  );
}
