import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export type Fact = { term: string; detail: ReactNode };

type FactListProps = {
  facts: readonly Fact[];
  /** `boxed` draws a bordered card (customer); `plain` is two quiet columns (admin drawers). */
  variant?: 'boxed' | 'plain';
};

/** Label and value pairs, one per line: the details of one thing. */
export default function FactList({ facts, variant = 'boxed' }: FactListProps) {
  return (
    <dl
      className={cn(
        'm-0 grid',
        variant === 'boxed'
          ? 'overflow-hidden rounded-[10px] border border-line'
          : 'gap-x-4 gap-y-2.5 text-[15.5px] min-[761px]:grid-cols-[170px_minmax(0,1fr)]'
      )}
    >
      {facts.map((fact) =>
        variant === 'boxed' ? (
          <div
            key={fact.term}
            className="flex justify-between gap-4 border-line border-t px-4 py-[13px] text-[15px] first:border-t-0"
          >
            <dt className="text-muted">{fact.term}</dt>
            <dd className="m-0 text-right font-bold [overflow-wrap:anywhere]">{fact.detail}</dd>
          </div>
        ) : (
          <div key={fact.term} className="contents">
            <dt className="text-muted">{fact.term}</dt>
            <dd className="m-0 mb-1.5 [overflow-wrap:anywhere] min-[761px]:mb-0">{fact.detail}</dd>
          </div>
        )
      )}
    </dl>
  );
}
