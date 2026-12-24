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
  roomy: { cell: 'h-[72px] px-5 text-base', head: 'px-5 py-3 text-[13px]' },
  dense: {
    cell: 'h-[58px] px-[18px] text-[15.5px]',
    head: 'px-[18px] py-[13px] text-[13px] uppercase tracking-[0.08em]',
  },
} as const;

const WIDE_ONLY = 'max-[760px]:hidden';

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
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead className={hideHeader ? 'sr-only' : undefined}>
          <tr className="border-line border-b">
            {ticks ? (
              <th scope="col" className="w-14 pl-[18px]">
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
                  'whitespace-nowrap text-left font-bold text-muted',
                  styles.head,
                  column.align === 'right' && 'text-right',
                  column.wideOnly && WIDE_ONLY
                )}
              >
                {column.header}
              </th>
            ))}
            {onOpen ? <th aria-hidden className="w-10" /> : null}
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
                  'relative border-line border-b last:border-b-0',
                  onOpen && 'hover:bg-hover',
                  ticked && 'bg-welcome'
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
                      column.align === 'right' && 'text-right tabular-nums',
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
      <b className="truncate">{title}</b>
      {detail ? <span className="truncate text-[0.875em] text-muted">{detail}</span> : null}
    </span>
  );
}
