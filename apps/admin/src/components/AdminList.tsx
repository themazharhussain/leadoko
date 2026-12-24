import FacetedFilter, { type FilterOption } from '@leadoko/ui/components/ui/FacetedFilter';
import ListToolbar from '@leadoko/ui/components/ui/ListToolbar';
import type { ReactNode } from 'react';
import AdminPageHead from './layout/AdminPageHead';
import type { AdminGroupKey } from './layout/adminGroups';

type Filter = {
  /** The field it narrows: "Status". */
  title?: string;
  /** Every choice; an `all` option is the same as no filter and is not drawn. */
  options: readonly FilterOption[];
  value: string;
  onChange: (value: string) => void;
};

type AdminListProps = {
  /** The group's page title; left out inside a customer's page, which has its own. */
  group?: AdminGroupKey;
  intro?: ReactNode;
  filters?: Filter | readonly Filter[];
  search?: { value: string; onChange: (value: string) => void; label: string };
  /** The list's own buttons, on the right of the toolbar. */
  actions?: ReactNode;
  /** The table (usually a PagedTable) and its drawer. */
  children: ReactNode;
};

/** Every admin list page has this shape: the page title, a toolbar of search and filter chips, then the table. */
export default function AdminList({ group, intro, filters, search, actions, children }: AdminListProps) {
  const rows: readonly Filter[] = filters === undefined ? [] : 'options' in filters ? [filters] : filters;
  const active = rows.some((filter) => filter.value !== 'all') || Boolean(search?.value);

  const reset = () => {
    for (const filter of rows) filter.onChange('all');
    search?.onChange('');
  };

  return (
    <>
      {group ? <AdminPageHead group={group}>{intro}</AdminPageHead> : null}
      {rows.length || search || actions ? (
        <ListToolbar search={search} active={active} onReset={reset} actions={actions}>
          {rows.map((filter) => (
            <FacetedFilter
              key={filter.options.map((option) => option.value).join()}
              title={filter.title ?? 'Status'}
              options={filter.options.filter((option) => option.value !== 'all')}
              value={filter.value === 'all' ? '' : filter.value}
              onChange={(value) => filter.onChange(value || 'all')}
            />
          ))}
        </ListToolbar>
      ) : null}
      {children}
    </>
  );
}
