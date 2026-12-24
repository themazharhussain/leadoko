'use client';

import Button from '@leadoko/ui/components/ui/Button';
import FacetedFilter, { withFilterCounts } from '@leadoko/ui/components/ui/FacetedFilter';
import ListToolbar from '@leadoko/ui/components/ui/ListToolbar';
import Notice from '@leadoko/ui/components/ui/Notice';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useState } from 'react';
import { listMailboxes } from '@/api/mailboxesApi';
import { useHelpCount } from '@/api/queries';
import { workspaceKeys } from '@/api/queryKeys';
import type { Mailbox } from '@/types/types';
import AddMailboxModal, { type AddMailboxStart } from './connect/AddMailboxModal';
import MailboxDrawer from './MailboxDrawer';
import MailboxState from './MailboxState';
import { MAILBOX_FILTERS, MAILBOX_HEALTH, type MailboxFilter, PROVIDER_NAME } from './mailboxWords';

const COLUMNS: Column<Mailbox>[] = [
  {
    key: 'address',
    header: 'Email account',
    cell: (m) => (
      <CellText title={m.address} detail={[m.displayName, PROVIDER_NAME[m.provider]].filter(Boolean).join(' · ')} />
    ),
  },
  { key: 'status', header: 'How it’s doing', cell: (m) => <MailboxState mailbox={m} /> },
  {
    key: 'health',
    header: 'Health',
    showIf: (m) => m.health !== undefined,
    cell: (m) => {
      const health = MAILBOX_HEALTH[m.health ?? 'healthy'];
      return <StatusTag tone={health.tone}>{health.label}</StatusTag>;
    },
  },
  {
    key: 'sent',
    header: 'Sent today',
    wideOnly: true,
    showIf: (m) => m.sentToday !== undefined,
    cell: (m) => (
      <span className="text-[15px] text-muted">
        <b className="text-ink tabular-nums">{formatNumber(m.sentToday ?? 0)}</b>
        {m.dailyLimit ? ` of ${formatNumber(m.dailyLimit)}` : ''} sent today
      </span>
    ),
  },
];

// What an empty list says, for each group. "All" empty means nothing is connected yet.
const EMPTY_GROUP: Record<MailboxFilter, { title: string; text: string }> = {
  '': {
    title: 'No email accounts yet',
    text: 'Press "Link an email account" and sign in with Google or Microsoft. It can send campaigns straight away.',
  },
  ready: { title: 'None ready to send', text: 'Link an email account and it is ready to send straight away.' },
  reconnect: { title: 'Nothing needs your help', text: 'Every account is connected and working.' },
  paused: { title: 'None paused', text: 'Every account is sending as normal.' },
};

/** Every address we send from: filter, search, or open one. */
export default function EmailAccountsPage() {
  const [filter, setFilter] = useState<MailboxFilter>('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Mailbox | null>(null);
  const [adding, setAdding] = useState<AddMailboxStart | null>(null);
  const help = useHelpCount();
  const list = usePagedList({
    queryKey: workspaceKeys.mailboxes(),
    fetchPage: listMailboxes,
    filters: { status: filter || undefined },
    search,
  });

  return (
    <>
      {help.count && filter !== 'reconnect' ? (
        <Notice
          action={
            <Button variant="ghost" size="sm" onClick={() => setFilter('reconnect')}>
              Show me
            </Button>
          }
        >
          <b>
            {help.label} {help.count === 1 ? 'email account needs' : 'email accounts need'} a look.
          </b>{' '}
          {help.count === 1 ? 'It has' : 'They have'} stopped sending. Open {help.count === 1 ? 'it' : 'one'} below to
          see what to fix.
        </Notice>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold font-heading text-xl">Your email accounts</h2>
          <p className="m-0 text-muted text-sm">
            New accounts start slowly and send a little more each day, so your emails stay safe.
          </p>
        </div>
        <Button variant="ghost" onClick={() => setAdding({ view: 'pick' })}>
          Link an email account
        </Button>
      </div>

      <ListToolbar
        search={{ value: search, onChange: setSearch, label: 'Find an email account' }}
        active={Boolean(filter || search)}
        onReset={() => {
          setFilter('');
          setSearch('');
        }}
      >
        <FacetedFilter
          title="Status"
          options={withFilterCounts(MAILBOX_FILTERS, list.counts)}
          value={filter}
          onChange={(value) => setFilter(value as MailboxFilter)}
        />
      </ListToolbar>

      <PagedTable
        caption="Email accounts"
        list={list}
        columns={COLUMNS}
        rowId={(m) => m.id}
        onOpen={setOpen}
        empty={
          search
            ? {
                title: 'No email account matches',
                text: 'Check the spelling, or type part of the address.',
                art: 'search' as const,
              }
            : { ...EMPTY_GROUP[filter], art: 'accounts' as const }
        }
      />

      {open ? <MailboxDrawer mailbox={open} onClose={() => setOpen(null)} /> : null}
      {adding ? <AddMailboxModal start={adding} onClose={() => setAdding(null)} /> : null}
    </>
  );
}
