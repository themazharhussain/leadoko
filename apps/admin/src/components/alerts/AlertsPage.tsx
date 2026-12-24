'use client';

import EmptyState from '@leadoko/ui/components/ui/EmptyState';
import FacetedFilter, { withFilterCounts } from '@leadoko/ui/components/ui/FacetedFilter';
import ListToolbar from '@leadoko/ui/components/ui/ListToolbar';
import Panel from '@leadoko/ui/components/ui/Panel';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import Table, { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { formatDateTime } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { getAlerts } from '@/api/adminApi';
import { adminKeys } from '@/api/queryKeys';
import AdminPageHead from '@/components/layout/AdminPageHead';
import type { AdminAlert, AdminAlerts } from '@/types/types';
import { ALERT_KIND, tagProps } from '@/utils/words';

const FILTERS = [
  { value: 'mailbox_paused', label: 'Paused', attention: true },
  { value: 'mailbox_slowed', label: 'Slowed' },
  { value: 'blocklisted', label: 'Blocklisted', attention: true },
  { value: 'reputation_block', label: 'Reputation bounces' },
  { value: 'dns_failing', label: 'DNS failing' },
];

const COLUMNS: Column<AdminAlert>[] = [
  {
    key: 'what',
    header: 'What',
    cell: (a) => (
      <CellText
        title={
          a.mailboxId ? (
            <Link href={ROUTES.adminMailbox(a.mailboxId)}>{a.address ?? a.mailboxId}</Link>
          ) : (
            <Link href={ROUTES.adminDomainsFailing}>{a.domain}</Link>
          )
        }
        detail={a.workspaceName}
      />
    ),
  },
  { key: 'kind', header: 'Kind', cell: (a) => <StatusTag {...tagProps(ALERT_KIND[a.kind])} /> },
  { key: 'reason', header: 'Why', cell: (a) => <span className="text-[15px]">{a.reason}</span> },
  { key: 'at', header: 'When', align: 'right', wideOnly: true, cell: (a) => formatDateTime(a.at) },
];

const counts = (alerts: AdminAlerts) => ({ all: alerts.items.length, ...alerts.counts });

/** Everything across every customer that a person should look at, newest first. */
export default function AlertsPage() {
  const query = useQuery({ queryKey: adminKeys.alerts(), queryFn: getAlerts });
  const [kind, setKind] = useState('');

  return (
    <>
      <AdminPageHead group="today">
        Inboxes the brakes slowed or paused, bounces that blame the sender’s reputation or a blocklist, and website
        addresses failing their DNS checks. Each says why in the words the customer was given.
      </AdminPageHead>
      <QueryState query={query} failure="We couldn’t load the alerts">
        {(alerts) => {
          const rows = alerts.items.filter((alert) => kind === '' || alert.kind === kind);
          return (
            <>
              <ListToolbar active={kind !== ''} onReset={() => setKind('')}>
                <FacetedFilter
                  title="Kind"
                  options={withFilterCounts(FILTERS, counts(alerts))}
                  value={kind}
                  onChange={setKind}
                />
              </ListToolbar>
              {rows.length ? (
                <Panel className="overflow-hidden">
                  <Table
                    caption="Alerts"
                    density="dense"
                    columns={COLUMNS}
                    rows={rows}
                    rowId={(a) => `${a.kind}-${a.mailboxId ?? a.domainId}-${a.at}`}
                  />
                </Panel>
              ) : (
                <EmptyState title="Nothing needs a look.">Every inbox and domain is running by itself.</EmptyState>
              )}
            </>
          );
        }}
      </QueryState>
    </>
  );
}
