'use client';

import Drawer from '@leadoko/ui/components/ui/Drawer';
import { withFilterCounts } from '@leadoko/ui/components/ui/FacetedFilter';
import FactList from '@leadoko/ui/components/ui/FactList';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { formatDateTime } from '@leadoko/ui/utils/format';
import { useSearchParams } from 'next/navigation';
import { listDomains } from '@/api/adminApi';
import { adminKeys } from '@/api/queryKeys';
import AdminList from '@/components/AdminList';
import { useAdminList } from '@/hooks/useAdminList';
import type { AdminDomain } from '@/types/types';
import { DOMAIN_STATE, tagProps } from '@/utils/words';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'failing', label: 'Failing', attention: true },
  { value: 'passing', label: 'Passing' },
];

const STOP_AFTER_DAYS = 3;
const daysSince = (iso: string) => Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000));

const records = (d: AdminDomain) => (
  <span className="inline-flex gap-1">
    <StatusTag tone={d.dns.spf ? 'good' : 'waiting'}>SPF</StatusTag>
    <StatusTag tone={d.dns.dkim ? 'good' : 'neutral'}>DKIM</StatusTag>
    <StatusTag tone={d.dns.dmarc ? 'good' : 'waiting'}>
      DMARC{d.dns.dmarcPolicy ? ` ${d.dns.dmarcPolicy}` : ''}
    </StatusTag>
  </span>
);

const COLUMNS: Column<AdminDomain>[] = [
  { key: 'name', header: 'Domain', cell: (d) => <CellText title={d.name} detail={d.workspaceName} /> },
  {
    key: 'state',
    header: 'State',
    cell: (d) => (
      <span className="grid justify-items-start gap-0.5">
        <StatusTag {...tagProps(DOMAIN_STATE[d.dns.state])} />
        {d.dns.failingSince ? (
          <span className="text-[13.5px] text-warn-ink">
            {daysSince(d.dns.failingSince)} d, stops at {STOP_AFTER_DAYS}
          </span>
        ) : null}
      </span>
    ),
  },
  { key: 'records', header: 'Records', wideOnly: true, cell: records },
  {
    key: 'blocklists',
    header: 'Blocklists',
    wideOnly: true,
    showIf: (d) => d.blocklists !== undefined,
    cell: (d) =>
      d.blocklists?.length ? (
        <StatusTag tone="critical">{d.blocklists.join(', ')}</StatusTag>
      ) : (
        <span className="text-muted">clear</span>
      ),
  },
  {
    key: 'checked',
    header: 'Checked',
    align: 'right',
    wideOnly: true,
    cell: (d) => (d.dns.checkedAt ? formatDateTime(d.dns.checkedAt) : '–'),
  },
];

/** SPF and DMARC decide passing or failing; DKIM is advisory because selectors can't be listed. */
export default function AdminDomainsPage() {
  const params = useSearchParams();
  const page = useAdminList({
    queryKey: adminKeys.domains(),
    fetchPage: listDomains,
    initialStatus: params.get('status') ?? 'all',
    filters: { workspaceId: params.get('workspace') ?? undefined },
  });
  const open = page.open;

  return (
    <AdminList
      group="sending"
      intro="Owned by the customer, checked every day. Sending stops for a domain after 3 days failing."
      filters={{
        title: 'DNS checks',
        options: withFilterCounts(FILTERS, page.list.counts),
        value: page.status,
        onChange: page.setStatus,
      }}
      search={{ value: page.search, onChange: page.setSearch, label: 'Find a website address' }}
    >
      <PagedTable
        caption="Domains"
        density="dense"
        list={page.list}
        columns={COLUMNS}
        rowId={(d) => d.id}
        onOpen={page.setOpen}
        empty={{ title: page.search ? `Nothing matches “${page.search}”.` : 'No domains yet.' }}
      />
      {open ? (
        <Drawer title={open.name} subtitle={open.workspaceName} onClose={() => page.setOpen(null)}>
          {records(open)}
          <FactList
            variant="plain"
            facts={[
              { term: 'State', detail: DOMAIN_STATE[open.dns.state].label },
              { term: 'Problems', detail: open.dns.problems.length ? open.dns.problems.join('. ') : 'None' },
              ...(open.blocklists
                ? [{ term: 'Blocklists', detail: open.blocklists.length ? open.blocklists.join(', ') : 'Clear' }]
                : []),
              {
                term: 'Failing since',
                detail: open.dns.failingSince
                  ? `${formatDateTime(open.dns.failingSince)}. Sending stops after 3 days.`
                  : '–',
              },
              { term: 'Last check', detail: open.dns.checkedAt ? formatDateTime(open.dns.checkedAt) : 'Not yet' },
            ]}
          />
        </Drawer>
      ) : null}
    </AdminList>
  );
}
