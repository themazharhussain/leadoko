'use client';

import Notice from '@leadoko/ui/components/ui/Notice';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { usePeekCount } from '@leadoko/ui/hooks/usePeekCount';
import { useState } from 'react';
import { listDomains } from '../data/domainsApi';
import { workspaceKeys } from '../data/queryKeys';
import type { Domain } from '../data/types';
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

/** The website addresses behind the email accounts, and whether email providers will trust them. */
export default function DomainsPage() {
  const [open, setOpen] = useState<Domain | null>(null);
  const failing = usePeekCount(workspaceKeys.domains(), listDomains, { status: 'failing' });
  const list = usePagedList({ queryKey: workspaceKeys.domains(), fetchPage: listDomains });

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
      <PagedTable
        caption="Website addresses"
        hideHeader
        list={list}
        columns={COLUMNS}
        rowId={(d) => d.id}
        onOpen={setOpen}
        empty={{
          title: 'No website addresses yet',
          text: 'They appear here when you add an email account.',
          art: 'websites',
        }}
      />
      {open ? <DomainDrawer domain={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
