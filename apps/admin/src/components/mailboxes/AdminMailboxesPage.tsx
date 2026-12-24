'use client';

import { withFilterCounts } from '@leadoko/ui/components/ui/FacetedFilter';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { formatNumber } from '@leadoko/ui/utils/format';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { listMailboxes } from '@/api/adminApi';
import { adminKeys } from '@/api/queryKeys';
import AdminList from '@/components/AdminList';
import { useAdminList } from '@/hooks/useAdminList';
import type { AdminMailbox } from '@/types/types';
import { MAILBOX_STATE, tagProps } from '@/utils/words';
import AdminMailboxDrawer from './AdminMailboxDrawer';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'reconnect', label: 'Needs signing in', attention: true },
  { value: 'ready', label: 'Ready' },
  { value: 'sending', label: 'Sending' },
  { value: 'paused', label: 'Paused' },
];

const COLUMNS: Column<AdminMailbox>[] = [
  {
    key: 'address',
    header: 'Address',
    cell: (m) => <CellText title={m.address} detail={m.workspaceName} />,
  },
  {
    key: 'status',
    header: 'Status',
    cell: (m) => (
      <span className="grid justify-items-start gap-0.5">
        <StatusTag {...tagProps(MAILBOX_STATE[m.displayStatus])} />
        {m.failingChecks ? <span className="text-[13.5px] text-warn-ink">failing {m.failingChecks} checks</span> : null}
        {m.health && m.health !== 'normal' ? (
          <span className="text-[13.5px] text-warn-ink">
            {m.healthReason ?? `Sending ${m.health === 'slow' ? 'slowed' : 'paused'}`}
          </span>
        ) : null}
      </span>
    ),
  },
  {
    key: 'sent',
    header: 'Sent today',
    align: 'right',
    wideOnly: true,
    cell: (m) =>
      m.dailyLimit ? `${formatNumber(m.sentToday)} of ${formatNumber(m.dailyLimit)}` : formatNumber(m.sentToday),
  },
];

/**
 * Every customer inbox. ?workspace= narrows it to one customer, ?status= picks the filter. Inside a
 * customer's page, `workspaceId` shows only theirs.
 */
export default function AdminMailboxesPage({ workspaceId: only }: { workspaceId?: string }) {
  const params = useSearchParams();
  const workspaceId = only ?? params.get('workspace') ?? undefined;
  const page = useAdminList({
    queryKey: adminKeys.mailboxes(),
    fetchPage: listMailboxes,
    initialStatus: params.get('status') ?? 'all',
    filters: { workspaceId },
  });
  const shownName = workspaceId ? page.list.items[0]?.workspaceName : undefined;

  return (
    <AdminList
      group={only ? undefined : 'sending'}
      intro={
        <>
          Every inbox customers send from and how much each sent today. “Sending” is a ready inbox that sent campaign
          email today. Customers connect their own domains and email accounts; sending pauses by itself when bounces
          pass 3% or a spam complaint comes in.
          {workspaceId ? (
            <>
              {' '}
              Showing <b className="text-ink">{shownName ?? 'one workspace'}</b> only.{' '}
              <Link href={ROUTES.adminMailboxes}>Show all</Link>
            </>
          ) : null}
        </>
      }
      filters={[{ options: withFilterCounts(FILTERS, page.list.counts), value: page.status, onChange: page.setStatus }]}
      search={{ value: page.search, onChange: page.setSearch, label: 'Find an email account' }}
    >
      <PagedTable
        caption="Email accounts"
        density="dense"
        list={page.list}
        columns={COLUMNS}
        rowId={(m) => m.id}
        onOpen={page.setOpen}
        empty={{ title: page.search ? `Nothing matches “${page.search}”.` : 'No inboxes connected yet.' }}
      />
      {page.open ? <AdminMailboxDrawer mailbox={page.open} onClose={() => page.setOpen(null)} /> : null}
    </AdminList>
  );
}
