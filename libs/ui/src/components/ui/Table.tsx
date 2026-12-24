'use client';

import type { ReactNode } from 'react';
import type { PageTickState } from '../../hooks/useSelection';
import { cn } from '../../utils/cn';
import { ChevronRightIcon } from '../icons';
import Checkbox from './Checkbox';

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: 'left' | 'right';
  /** Left out on phones so the row stays readable. */
  wideOnly?: boolean;
  /** The column only shows when at least one row on the page has this (a field the API may not send). */
  showIf?: (row: T) => boolean;
};

export type TableTicks = {
  isTicked: (id: string) => boolean;
  onTick: (id: string) => void;
  pageState: PageTickState;
  onTickPage: (on: boolean) => void;
};

export type TableProps<T> = {
  /** Read by screen readers: what the table lists. */
  caption: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowId: (row: T) => string;
  /** Opens a row. The first cell becomes a button stretched over the row, so keyboards reach it too. */
  onOpen?: (row: T) => void;
  /** Tick boxes for bulk actions. */
  ticks?: TableTicks;
  /** `roomy` for customers, `dense` for staff (more rows, uppercase headings). */
  density?: 'roomy' | 'dense';
  hideHeader?: boolean;
};

const DENSITY = {
  roomy: { cell: 'h-[68px] px-5 text-[15px]', head: 'px-5 py-3 text-[13px]' },
  dense: {
    cell: 'h-[52px] px-[18px] text-sm',
    head: 'px-[18px] py-3 text-xs uppercase tracking-[0.06em]',
  },
} as const;

const WIDE_ONLY = 'max-[760px]:hidden';

/** Muted heading cells that stay under the top bar while the rows scroll. */
const HEAD_CELL =
  'sticky top-[var(--sticky-top,0px)] z-[2] whitespace-nowrap border-line border-b bg-field font-medium text-muted first:rounded-tl-2xl last:rounded-tr-2xl';

/** The one table. Takes plain columns and rows; the page decides what goes in each cell. */
export default function Table<T>({
  caption,
  columns: allColumns,
  rows,
  rowId,
  onOpen,
  ticks,
  density = 'roomy',
  hideHeader = false,
}: TableProps<T>) {
  const styles = DENSITY[density];
  const columns = allColumns.filter((column) => !column.showIf || rows.some(column.showIf));

  return (
    // Sideways scroll only on phones: a scrolling box would stop the header sticking to the top of the page.
    <div className="max-[760px]:overflow-x-auto min-[761px]:overflow-x-clip">
      <table className="w-full border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead className={hideHeader ? 'sr-only' : undefined}>
          <tr>
            {ticks ? (
              <th scope="col" className={cn('w-14 pl-[18px]', HEAD_CELL)}>
                <Checkbox
                  aria-label="Tick every row on this page"
                  checked={ticks.pageState === 'all'}
                  indeterminate={ticks.pageState === 'some'}
                  onChange={(event) => ticks.onTickPage(event.target.checked)}
                />
              </th>
            ) : null}
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  'text-left',
                  HEAD_CELL,
                  styles.head,
                  column.align === 'right' && 'text-right',
                  column.wideOnly && WIDE_ONLY
                )}
              >
                {column.header}
              </th>
            ))}
            {onOpen ? <th aria-hidden className={cn('w-10', HEAD_CELL)} /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const id = rowId(row);
            const ticked = ticks?.isTicked(id) ?? false;
            return (
              <tr
                key={id}
                className={cn(
                  'relative border-line border-b transition-colors last:border-b-0 hover:bg-hover',
                  ticked && 'bg-info hover:bg-info'
                )}
              >
                {ticks ? (
                  <td className="relative z-[1] pl-[18px]">
                    <Checkbox aria-label="Tick this row" checked={ticked} onChange={() => ticks.onTick(id)} />
                  </td>
                ) : null}
                {columns.map((column, index) => (
                  <td
                    key={column.key}
                    className={cn(
                      'max-w-[320px] align-middle',
                      styles.cell,
                      column.align === 'right' && 'text-right font-mono tabular-nums',
                      column.wideOnly && WIDE_ONLY
                    )}
                  >
                    {index === 0 && onOpen ? (
                      <OpenButton onClick={() => onOpen(row)}>{column.cell(row)}</OpenButton>
                    ) : (
                      column.cell(row)
                    )}
                  </td>
                ))}
                {onOpen ? (
                  // As narrow as the arrow even when the header row (which sizes it) is hidden, so it sits at the edge.
                  <td aria-hidden className="w-px pr-[18px] text-muted">
                    <ChevronRightIcon />
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function OpenButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="block w-full min-w-0 text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-focus focus-visible:after:-outline-offset-2"
    >
      {children}
    </button>
  );
}

type CellTextProps = { title: ReactNode; detail?: ReactNode };

/** Two lines in one cell: the name in bold, a quiet line under it. Long text is cut with an ellipsis. */
export function CellText({ title, detail }: CellTextProps) {
  return (
    <span className="grid min-w-0 gap-0.5 leading-tight">
      <b className="truncate font-semibold">{title}</b>
      {detail ? <span className="truncate text-[0.875em] text-muted">{detail}</span> : null}
    </span>
  );
}
