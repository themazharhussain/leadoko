import SearchInput from '@leadoko/ui/components/ui/SearchInput';
import SegmentedControl, { type SegmentOption } from '@leadoko/ui/components/ui/SegmentedControl';
import Toolbar from '@leadoko/ui/components/ui/Toolbar';
import type { ReactNode } from 'react';
import AdminPageHead from '../shell/AdminPageHead';
import type { AdminGroupKey } from '../shell/adminGroups';

type Filter = { options: readonly SegmentOption<string>[]; value: string; onChange: (value: string) => void };

type AdminListProps = {
  /** The group's title and tabs; left out inside a customer's page, which has its own. */
  group?: AdminGroupKey;
  intro?: ReactNode;
  /** One pill row, or two side by side (e.g. status and kind). */
  filters?: Filter | readonly Filter[];
  search?: { value: string; onChange: (value: string) => void; label: string };
  /** The table (usually a PagedTable) and its drawer. */
  children: ReactNode;
};

/** Every admin list page has this shape: the group's title and tabs, filters and search, then the table. */
export default function AdminList({ group, intro, filters, search, children }: AdminListProps) {
  const rows: readonly Filter[] = filters === undefined ? [] : 'options' in filters ? [filters] : filters;
  return (
    <>
      {group ? <AdminPageHead group={group}>{intro}</AdminPageHead> : null}
      {rows.length || search ? (
        <Toolbar>
          {rows.length ? (
            <span className="flex flex-wrap gap-x-5 gap-y-2">
              {rows.map((filter) => (
                <SegmentedControl
                  key={filter.options.map((option) => option.value).join()}
                  variant="pills"
                  label="Show"
                  {...filter}
                />
              ))}
            </span>
          ) : (
            <span />
          )}
          {search ? <SearchInput {...search} /> : null}
        </Toolbar>
      ) : null}
      {children}
    </>
  );
}
