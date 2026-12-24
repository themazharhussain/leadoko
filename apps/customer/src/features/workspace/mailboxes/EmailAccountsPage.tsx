'use client';

import Button from '@leadoko/ui/components/ui/Button';
import HealthRing from '@leadoko/ui/components/ui/HealthRing';
import Notice from '@leadoko/ui/components/ui/Notice';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import SearchInput from '@leadoko/ui/components/ui/SearchInput';
import SegmentedControl, { withCounts } from '@leadoko/ui/components/ui/SegmentedControl';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import Toolbar from '@leadoko/ui/components/ui/Toolbar';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useState } from 'react';
import { listMailboxes } from '../data/mailboxesApi';
import { workspaceKeys } from '../data/queryKeys';
import type { Mailbox } from '../data/types';
import { useHelpCount } from '../shared/queries';
import AddMailboxModal, { type AddMailboxStart } from './connect/AddMailboxModal';
import MailboxDrawer from './MailboxDrawer';
import MailboxState from './MailboxState';
import { MAILBOX_FILTERS, type MailboxFilter, PROVIDER_NAME } from './mailboxWords';
import PlanProgress from './plan/PlanProgress';

const HEALTH: Column<Mailbox> = {
  key: 'health',
  header: 'Health',
  showIf: (m) => m.score !== undefined,
  cell: (m) => <HealthRing score={m.score ?? null} />,
};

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
    key: 'sent',
    header: 'Sent today',
    wideOnly: true,
    showIf: (m) => m.sentToday !== undefined,
    cell: (m) =>
      m.status === 'ready' ? (
        <span className="text-[15px] text-muted">
          <b className="text-ink tabular-nums">{formatNumber(m.sentToday ?? 0)}</b> sent today
        </span>
      ) : (
        <span className="text-[15px] text-muted">Warming up</span>
      ),
  },
];

// What an empty list says, for each group. "All" empty means nothing is connected yet.
const EMPTY_GROUP: Record<MailboxFilter, { title: string; text: string }> = {
  all: {
    title: 'No email accounts yet',
    text: 'Press "Link an email account" and sign in with Google or Microsoft. We get it ready before it sends.',
  },
  ready: {
    title: 'None ready to send yet',
    text: 'New accounts start sending once they are ready. See "Getting ready".',
  },
  warming: { title: 'None getting ready', text: 'Every account has finished getting ready.' },
  reconnect: { title: 'Nothing needs your help', text: 'Every account is connected and working.' },
  paused: { title: 'None paused', text: 'Every account is sending as normal.' },
};

/** Every address we send from: filter, search, or open one. */
export default function EmailAccountsPage() {
  const [filter, setFilter] = useState<MailboxFilter>('all');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Mailbox | null>(null);
  const [adding, setAdding] = useState<AddMailboxStart | null>(null);
  const help = useHelpCount();
  const list = usePagedList({
    queryKey: workspaceKeys.mailboxes(),
    fetchPage: listMailboxes,
    filters: { status: filter === 'all' ? undefined : filter },
    search,
  });

  return (
    <>
      <PlanProgress linked={list.counts?.all} ready={list.counts?.ready} />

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
            New accounts take about 30 days to get ready so your emails land in inboxes. We do that for you.
          </p>
        </div>
        <Button variant="ghost" onClick={() => setAdding({ view: 'pick' })}>
          Link an email account
        </Button>
      </div>

      <Toolbar>
        <SegmentedControl
          variant="pills"
          label="Show"
          options={withCounts(MAILBOX_FILTERS, list.counts)}
          value={filter}
          onChange={setFilter}
        />
        <SearchInput label="Find an email account" value={search} onChange={setSearch} />
      </Toolbar>

      <PagedTable
        caption="Email accounts"
        list={list}
        columns={[HEALTH, ...COLUMNS]}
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
