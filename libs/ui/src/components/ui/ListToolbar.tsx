import type { ReactNode } from 'react';
import SearchInput from './SearchInput';

type ListToolbarProps = {
  /** The search box, when the API can search this list. */
  search?: { value: string; onChange: (value: string) => void; label: string };
  /** `FacetedFilter` chips. */
  children?: ReactNode;
  /** True when a filter or the search is in force: shows Reset. */
  active?: boolean;
  onReset?: () => void;
  /** Right edge: the list's own buttons ("Download", "Add"). */
  actions?: ReactNode;
};

/** The row above a list: search, then one dashed chip per filter, a Reset link, and the list's own buttons. */
export default function ListToolbar({ search, children, active = false, onReset, actions }: ListToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {search ? <SearchInput {...search} className="max-w-[260px]" /> : null}
        {children}
        {active && onReset ? (
          <button
            type="button"
            onClick={onReset}
            className="min-h-8 rounded-md px-2 font-medium text-[13px] text-muted hover:bg-hover hover:text-ink"
          >
            Reset
          </button>
        ) : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}
