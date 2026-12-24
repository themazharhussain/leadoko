import Panel from './Panel';
import Skeleton from './Skeleton';

/**
 * A card of grey rows shaped like a list's rows (a name line and a detail line), shown while it loads, so nothing
 * jumps when the rows arrive. The one loading look for every list.
 */
export default function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <Panel className="overflow-hidden">
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          className="grid min-h-[72px] content-center gap-2 border-line border-b px-5 py-3 last:border-b-0"
        >
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-3 w-1/4" />
        </div>
      ))}
    </Panel>
  );
}
