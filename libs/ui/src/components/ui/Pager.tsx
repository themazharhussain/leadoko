import type { ReactNode } from 'react';
import { formatNumber } from '../../utils/format';
import Button from './Button';

type PagerProps = {
  /** 1-based. */
  page: number;
  pageSize: number;
  /** Rows on this page. */
  shown: number;
  /** Every row that matches, when the API says. */
  total?: number;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  /** Before "Showing…", e.g. a "Download this list" link. Keeps the pager visible on a single page. */
  lead?: ReactNode;
};

/** "Showing 26 to 50 of 132" with Previous and Next. Hidden when everything fits on one page. */
export default function Pager({
  page,
  pageSize,
  shown,
  total,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
  lead,
}: PagerProps) {
  const paged = hasPrevious || hasNext;
  if (!paged && !lead) return null;

  const from = (page - 1) * pageSize + 1;
  const num = (value: number) => <b className="text-ink tabular-nums">{formatNumber(value)}</b>;

  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 text-[15px] text-muted">
      <span>
        {lead}
        {lead && paged ? ' · ' : null}
        {paged ? (
          <>
            Showing {num(from)} to {num(from + shown - 1)}
            {total !== undefined ? <> of {num(total)}</> : null}
          </>
        ) : null}
      </span>
      {paged ? (
        <span className="flex gap-2">
          <Button variant="ghost" size="sm" disabled={!hasPrevious} onClick={onPrevious}>
            Previous
          </Button>
          <Button variant="ghost" size="sm" disabled={!hasNext} onClick={onNext}>
            Next
          </Button>
        </span>
      ) : null}
    </nav>
  );
}
