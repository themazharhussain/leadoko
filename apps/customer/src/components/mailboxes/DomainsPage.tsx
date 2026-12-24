'use client';

import FacetedFilter from '@leadoko/ui/components/ui/FacetedFilter';
import ListToolbar from '@leadoko/ui/components/ui/ListToolbar';
import Notice from '@leadoko/ui/components/ui/Notice';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { usePeekCount } from '@leadoko/ui/hooks/usePeekCount';
import { useState } from 'react';
import { listDomains } from '@/api/domainsApi';
import { workspaceKeys } from '@/api/queryKeys';
import type { Domain } from '@/types/types';
import DomainDrawer from './DomainDrawer';
import { DOMAIN_HEALTH, PROVIDER_NAME } from './mailboxWords';

const COLUMNS: Column<Domain>[] = [
  {
    key: 'name',
    header: 'Website address',
    cell: (d) => (
      <CellText
        title={d.name}
        detail={
          d.mailboxCount === undefined
            ? PROVIDER_NAME[d.provider]
            : `${d.mailboxCount} ${d.mailboxCount === 1 ? 'email account' : 'email accounts'}`
        }
      />
    ),
  },
  {
    key: 'health',
    header: 'Health',
    align: 'right',
    cell: (d) => <StatusTag tone={DOMAIN_HEALTH[d.health].tone}>{DOMAIN_HEALTH[d.health].label}</StatusTag>,
  },
];

const CHECK_OPTIONS = [
  { value: 'failing', label: 'Needs a change', attention: true },
  { value: 'passing', label: 'All good' },
];

/** The website addresses behind the email accounts, and whether email providers will trust them. */
export default function DomainsPage() {
  const [open, setOpen] = useState<Domain | null>(null);
  const failing = usePeekCount(workspaceKeys.domains(), listDomains, { status: 'failing' });
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const list = usePagedList({
    queryKey: workspaceKeys.domains(),
    fetchPage: listDomains,
    filters: { status: status || undefined },
    search,
  });

  return (
    <>
      <p className="text-[17px] text-muted">
        Email providers check a few settings on your website address before they trust your emails. We check them every
        day.
      </p>
      {failing.count ? (
        <Notice>
          <b>
            {failing.label} {failing.count === 1 ? 'address needs' : 'addresses need'} one small change.
          </b>{' '}
          Without it, more of your emails go to spam.
        </Notice>
      ) : null}
      <ListToolbar
        search={{ value: search, onChange: setSearch, label: 'Find a website address' }}
        active={Boolean(status || search)}
        onReset={() => {
          setStatus('');
          setSearch('');
        }}
      >
        <FacetedFilter title="Checks" options={CHECK_OPTIONS} value={status} onChange={setStatus} />
      </ListToolbar>
      <PagedTable
        caption="Website addresses"
        list={list}
        columns={COLUMNS}
        rowId={(d) => d.id}
        onOpen={setOpen}
        empty={
          status || search
            ? { title: 'No website address matches', text: 'Check the spelling, or clear the filter.', art: 'search' }
            : {
                title: 'No website addresses yet',
                text: 'They appear here when you add an email account.',
                art: 'websites',
              }
        }
      />
      {open ? <DomainDrawer domain={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
