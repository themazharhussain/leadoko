'use client';

import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import { withCounts } from '@leadoko/ui/components/ui/SegmentedControl';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { formatNumber } from '@leadoko/ui/utils/format';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { listMailboxes } from '../data/adminApi';
import { adminKeys } from '../data/queryKeys';
import type { AdminMailbox } from '../data/types';
import AdminList from '../shared/AdminList';
import { useAdminList } from '../shared/useAdminList';
import { MAILBOX_STATE, tagProps } from '../shared/words';
import AdminMailboxDrawer from './AdminMailboxDrawer';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'reconnect', label: 'Needs signing in', attention: true },
  { value: 'warming', label: 'Warming up' },
  { value: 'ready', label: 'Ready' },
  { value: 'sending', label: 'Sending' },
  { value: 'paused', label: 'Paused' },
];

const KINDS = [
  { value: 'all', label: 'Everyone' },
  { value: 'client', label: 'Customers' },
  { value: 'seed', label: 'Seeds' },
];

const LOW_INBOX_RATE = 70;

const COLUMNS: Column<AdminMailbox>[] = [
  {
    key: 'address',
    header: 'Address',
    cell: (m) => <CellText title={m.address} detail={m.kind === 'seed' ? 'Seed inbox' : m.workspaceName} />,
  },
  {
    key: 'status',
    header: 'Status',
    cell: (m) => (
      <span className="grid justify-items-start gap-0.5">
        <StatusTag {...tagProps(MAILBOX_STATE[m.displayStatus])} />
        {m.failingChecks ? <span className="text-[13.5px] text-warn">failing {m.failingChecks} checks</span> : null}
        {m.health && m.health !== 'normal' ? (
          <span className="text-[13.5px] text-warn">{m.healthReason ?? `Warm-up ${m.health}`}</span>
        ) : null}
      </span>
    ),
  },
  {
    key: 'warmup',
    header: 'Warm-up',
    wideOnly: true,
    showIf: (m) => m.score !== undefined,
    cell: (m) =>
      m.kind === 'seed' ? (
        // Seeds never warm up themselves; they receive to help other inboxes warm.
        <span className="text-muted">receive-only</span>
      ) : m.status === 'testing' ? (
        // The placement test is the first part of warm-up; the ramp day only starts after it.
        <span className="text-muted">placement test</span>
      ) : m.warmupDay ? (
        <span className="tabular-nums">Day {formatNumber(m.warmupDay)}</span>
      ) : m.status === 'warming' ? (
        <span className="text-muted">warming up</span>
      ) : (
        <span className="text-muted">{m.status === 'ready' ? 'done' : 'not warming'}</span>
      ),
  },
  {
    key: 'inbox',
    header: 'In inbox',
    align: 'right',
    showIf: (m) => m.score !== undefined,
    cell: (m) =>
      m.score === null || m.score === undefined ? (
        '–'
      ) : m.score < LOW_INBOX_RATE ? (
        <b className="text-warn">{m.score}%</b>
      ) : (
        `${m.score}%`
      ),
  },
  {
    key: 'sent',
    header: 'Sent today',
    align: 'right',
    wideOnly: true,
    showIf: (m) => m.kind === 'client',
    cell: (m) =>
      m.kind === 'client' && m.dailyLimit
        ? `${formatNumber(m.sentToday)} of ${formatNumber(m.dailyLimit)}`
        : formatNumber(m.sentToday),
  },
];

/**
 * Every inbox, seeds and customers'. ?workspace= narrows it to one customer, ?status= picks the filter. Inside a
 * customer's page, `workspaceId` shows only theirs.
 */
export default function AdminMailboxesPage({ workspaceId: only }: { workspaceId?: string }) {
  const params = useSearchParams();
  const workspaceId = only ?? params.get('workspace') ?? undefined;
  const [kind, setKind] = useState('all');
  const page = useAdminList({
    queryKey: adminKeys.mailboxes(),
    fetchPage: listMailboxes,
    initialStatus: params.get('status') ?? 'all',
    filters: { workspaceId, kind: kind === 'all' ? undefined : kind },
  });
  const shownName = workspaceId ? page.list.items[0]?.workspaceName : undefined;

  return (
    <AdminList
      group={only ? undefined : 'sending'}
      intro={
        <>
          Every inbox we send from, our seeds and every customer’s, how far through warm up it is, and how much lands in
          the inbox. “Sending” is a ready inbox that sent campaign email today. Customers connect their own domains and
          email accounts; sending pauses by itself when bounces pass 3% or a spam complaint comes in.
          {workspaceId ? (
            <>
              {' '}
              Showing <b className="text-ink">{shownName ?? 'one workspace'}</b> only.{' '}
              <Link href={ROUTES.adminMailboxes}>Show all</Link>
            </>
          ) : null}
        </>
      }
      filters={[
        { options: withCounts(FILTERS, page.list.counts), value: page.status, onChange: page.setStatus },
        // A customer has only their own inboxes, never seeds.
        ...(only ? [] : [{ options: KINDS, value: kind, onChange: setKind }]),
      ]}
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
