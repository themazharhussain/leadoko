import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';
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
  /** `attached`: the footer row of a table card (border above, no gap). `loose` stands alone under a stack of cards. */
  placement?: 'attached' | 'loose';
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
  placement = 'loose',
}: PagerProps) {
  const paged = hasPrevious || hasNext;
  if (!paged && !lead) return null;

  const from = (page - 1) * pageSize + 1;
  const num = (value: number) => <b className="text-ink tabular-nums">{formatNumber(value)}</b>;

  return (
    <nav
      aria-label="Pages"
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted',
        placement === 'attached' && 'rounded-b-xl border-line border-t bg-side px-4 py-2'
      )}
    >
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
        <span className="flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums">Page {formatNumber(page)}</span>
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
