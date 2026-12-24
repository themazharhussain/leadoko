'use client';

import { useId, useState } from 'react';
import { cn } from '../../utils/cn';
import { formatNumber } from '../../utils/format';
import { ChevronDownIcon, CloseIcon, PlusIcon, TickIcon } from '../icons';
import Popover from './Popover';

export type FilterOption = {
  value: string;
  label: string;
  /** A quiet number after the label, when the API sent counts. */
  count?: number | string;
  /** Amber label: this choice needs a look. */
  attention?: boolean;
};

type FacetedFilterProps = {
  /** The field the filter narrows: "Status", "Campaign". */
  title: string;
  options: readonly FilterOption[];
  /** The chosen option's value, or '' for no filter. */
  value: string;
  onChange: (value: string) => void;
  /** Shows a box above long lists that finds an option by its label. */
  searchable?: boolean;
};

const CHIP =
  'inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 font-medium text-[13px] transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-soft';

/**
 * One filter in a list's toolbar. A dashed "+ Status" chip until something is chosen; then a solid chip
 * showing the choice, with a cross to clear it. Click opens the choices as a checklist (one on at a time).
 */
export default function FacetedFilter({ title, options, value, onChange, searchable = false }: FacetedFilterProps) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState('');
  const listId = useId();
  const chosen = options.find((option) => option.value === value);
  const shown = searchable ? options.filter((o) => o.label.toLowerCase().includes(find.trim().toLowerCase())) : options;

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
    setFind('');
  };

  return (
    <span className="inline-flex items-center">
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        className="min-w-[200px] max-w-[280px]"
        trigger={
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            onClick={() => setOpen(!open)}
            className={cn(
              CHIP,
              chosen ? 'border-line pr-8 text-ink' : 'border-line border-dashed text-muted hover:text-ink'
            )}
          >
            {chosen ? null : <PlusIcon className="size-3.5" />}
            {title}
            {chosen ? (
              <>
                <span aria-hidden className="h-3.5 w-px bg-line" />
                <span className="max-w-[160px] truncate rounded-[4px] bg-brand-soft px-1.5 text-brand-strong text-xs leading-5">
                  {chosen.label}
                </span>
              </>
            ) : (
              <ChevronDownIcon className="size-3.5" />
            )}
          </button>
        }
      >
        {searchable ? (
          <input
            type="search"
            aria-label={`Find in ${title}`}
            placeholder={`Find ${title.toLowerCase()}`}
            value={find}
            onChange={(event) => setFind(event.target.value)}
            className="mb-1 h-8 w-full rounded-md border border-line bg-field px-2.5 text-[13px] focus:border-brand focus:outline-none"
          />
        ) : null}
        <ul id={listId} aria-label={title} className="m-0 grid max-h-64 list-none gap-px overflow-y-auto p-0">
          {shown.length ? (
            shown.map((option) => {
              const on = option.value === value;
              return (
                <li key={option.value}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => pick(on ? '' : option.value)}
                    className="flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-hover"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'grid size-4 shrink-0 place-items-center rounded-[4px] border',
                        on ? 'border-brand bg-brand text-white' : 'border-line-focus'
                      )}
                    >
                      {on ? <TickIcon className="size-3 stroke-[2.4]" /> : null}
                    </span>
                    <span className={cn('min-w-0 flex-1 truncate', option.attention && !on && 'text-warn-ink')}>
                      {option.label}
                    </span>
                    {option.count !== undefined ? (
                      <span className="font-mono text-muted text-xs tabular-nums">{option.count}</span>
                    ) : null}
                  </button>
                </li>
              );
            })
          ) : (
            <li className="px-2 py-2 text-muted text-xs">Nothing matches</li>
          )}
        </ul>
        {chosen ? (
          <button
            type="button"
            onClick={() => pick('')}
            className="mt-1 w-full rounded-md border-line border-t px-2 py-1.5 text-center text-muted text-xs hover:bg-hover hover:text-ink"
          >
            Clear filter
          </button>
        ) : null}
      </Popover>
      {chosen ? (
        <button
          type="button"
          aria-label={`Clear ${title}`}
          onClick={() => pick('')}
          className="-ml-7 grid size-6 place-items-center rounded-md text-muted hover:text-ink"
        >
          <CloseIcon className="size-3.5" />
        </button>
      ) : null}
    </span>
  );
}

/** Puts a count after every option once the API sent counts (0 included), so options never appear or vanish as numbers change. */
export function withFilterCounts(
  options: readonly FilterOption[],
  counts: Record<string, number> | undefined
): FilterOption[] {
  if (!counts) return [...options];
  return options.map((option) => ({ ...option, count: formatNumber(counts[option.value] ?? 0) }));
}
