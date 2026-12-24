'use client';

import { withFilterCounts } from '@leadoko/ui/components/ui/FacetedFilter';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { formatNumber, formatShortDate } from '@leadoko/ui/utils/format';
import { listWorkspaces } from '@/api/adminApi';
import { adminKeys } from '@/api/queryKeys';
import AdminList from '@/components/AdminList';
import { useAdminList } from '@/hooks/useAdminList';
import type { WorkspaceRow } from '@/types/types';
import { tagProps, WORKSPACE_STATE } from '@/utils/words';
import WorkspaceDrawer from './WorkspaceDrawer';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'paused', label: 'Paused', attention: true },
];

// The admin design's Customers columns (leadoko-admin.html, Workspaces).
const COLUMNS: Column<WorkspaceRow>[] = [
  {
    key: 'name',
    header: 'Workspace',
    cell: (w) => <CellText title={w.name} detail={w.domain ?? `Joined ${formatShortDate(w.createdAt)}`} />,
  },
  {
    key: 'owner',
    header: 'Owner',
    wideOnly: true,
    // Their name, and their email under it in small text; just the email when they have no name.
    cell: (w) =>
      w.ownerName && w.ownerEmail ? (
        <span className="grid min-w-0 gap-0.5 leading-tight">
          <span className="truncate">{w.ownerName}</span>
          <span className="truncate text-[0.875em] text-muted">{w.ownerEmail}</span>
        </span>
      ) : (
        (w.ownerEmail ?? 'No owner')
      ),
  },
  { key: 'status', header: 'Status', cell: (w) => <StatusTag {...tagProps(WORKSPACE_STATE[w.state])} /> },
  {
    key: 'interested',
    header: 'Interested',
    align: 'right',
    cell: (w) => (w.interested ? <b className="text-brand-strong">{formatNumber(w.interested)}</b> : '0'),
  },
];

export default function WorkspacesPage() {
  const page = useAdminList({ queryKey: adminKeys.workspaces(), fetchPage: listWorkspaces });

  return (
    <AdminList
      group="customers"
      intro="Every customer. Click one for a quick look, then View details for everything."
      filters={{
        title: 'Account',
        options: withFilterCounts(FILTERS, page.list.counts),
        value: page.status,
        onChange: page.setStatus,
      }}
      search={{ value: page.search, onChange: page.setSearch, label: 'Find a customer' }}
    >
      <PagedTable
        caption="Workspaces"
        density="dense"
        list={page.list}
        columns={COLUMNS}
        rowId={(w) => w.id}
        onOpen={page.setOpen}
        empty={{ title: page.search ? `Nothing matches “${page.search}”.` : 'No workspaces yet.' }}
      />
      {page.open ? <WorkspaceDrawer workspace={page.open} onClose={() => page.setOpen(null)} /> : null}
    </AdminList>
  );
}
