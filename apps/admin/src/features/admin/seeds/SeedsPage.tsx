'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Drawer from '@leadoko/ui/components/ui/Drawer';
import EmptyState from '@leadoko/ui/components/ui/EmptyState';
import FactList from '@leadoko/ui/components/ui/FactList';
import Panel from '@leadoko/ui/components/ui/Panel';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import SearchInput from '@leadoko/ui/components/ui/SearchInput';
import SegmentedControl, { withCounts } from '@leadoko/ui/components/ui/SegmentedControl';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import Table, { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import Toolbar from '@leadoko/ui/components/ui/Toolbar';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { listSeeds, type SeedRow } from '../data/adminApi';
import { adminKeys } from '../data/queryKeys';
import AdminMailboxControls from '../mailboxes/AdminMailboxControls';
import { RECEIVING_PROVIDER } from '../shared/words';
import AdminPageHead from '../shell/AdminPageHead';
import AddSeedsModal from './AddSeedsModal';
import SeedConnectResult from './SeedConnectResult';
import SeedZapmailDetails from './SeedZapmailDetails';

const SEED_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'ready', label: 'Ready' },
  { value: 'warming', label: 'Getting ready' },
  { value: 'reconnect', label: 'Needs a look', attention: true },
  { value: 'paused', label: 'Paused' },
] as const;
type SeedFilter = (typeof SEED_FILTERS)[number]['value'];

const PROVIDER_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'google', label: 'Google' },
  { value: 'microsoft', label: 'Microsoft' },
] as const;
type ProviderFilter = (typeof PROVIDER_FILTERS)[number]['value'];

const provider = (p: string) => (RECEIVING_PROVIDER as Record<string, string>)[p] ?? p;

const STATUS_TONE: Record<string, 'good' | 'waiting' | 'critical' | 'neutral'> = {
  ready: 'good',
  warming: 'waiting',
  paused: 'neutral',
  reconnect: 'critical',
};
const statusTone = (s: string) => STATUS_TONE[s] ?? 'neutral';

const COLUMNS: Column<SeedRow>[] = [
  {
    key: 'address',
    header: 'Seed',
    cell: (s) => (
      <div className="flex flex-wrap items-center gap-2">
        <CellText title={s.address} detail={provider(s.provider)} />
        {s.isAdmin ? <StatusTag tone="info">Admin</StatusTag> : null}
      </div>
    ),
  },
  { key: 'status', header: 'Status', cell: (s) => <StatusTag tone={statusTone(s.status)}>{s.status}</StatusTag> },
];

/** Leadoko's own seed inboxes: filter by state, search, open one to pause or remove it. */
export default function SeedsPage() {
  const query = useQuery({ queryKey: adminKeys.seeds(), queryFn: listSeeds });
  const [filter, setFilter] = useState<SeedFilter>('all');
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>('all');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [resumeGrant, setResumeGrant] = useState<string>();
  const [open, setOpen] = useState<SeedRow | null>(null);

  const closeModal = () => {
    setAdding(false);
    setResumeGrant(undefined);
  };

  const seeds = query.data?.seeds;
  const counts = useMemo(() => {
    const by: Record<string, number> = { all: seeds?.length ?? 0 };
    for (const seed of seeds ?? []) by[seed.status] = (by[seed.status] ?? 0) + 1;
    return by;
  }, [seeds]);
  const providerCounts = useMemo(() => {
    const by: Record<string, number> = { all: seeds?.length ?? 0 };
    for (const seed of seeds ?? []) by[seed.provider] = (by[seed.provider] ?? 0) + 1;
    return by;
  }, [seeds]);

  const term = search.trim().toLowerCase();
  const shown = (seeds ?? []).filter(
    (seed) =>
      (filter === 'all' || seed.status === filter) &&
      (providerFilter === 'all' || seed.provider === providerFilter) &&
      (!term || seed.address.toLowerCase().includes(term))
  );

  return (
    <>
      <AdminPageHead group="sending">
        Leadoko’s own email accounts, used by our warm-up tool: they only receive, open, reply and move emails out of
        spam, and never send campaigns. <Link href={`${ROUTES.adminMailboxes}?status=all`}>See every seed</Link> in the
        email accounts list.
      </AdminPageHead>

      <SeedConnectResult
        onResumeGrant={(grantId) => {
          setResumeGrant(grantId);
          setAdding(true);
        }}
      />

      {adding ? <AddSeedsModal onClose={closeModal} resumeGrant={resumeGrant} /> : null}

      <Toolbar>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <SegmentedControl
            variant="pills"
            label="Show"
            options={withCounts(SEED_FILTERS, counts)}
            value={filter}
            onChange={setFilter}
          />
          <SegmentedControl
            variant="pills"
            label="Provider"
            options={withCounts(PROVIDER_FILTERS, providerCounts)}
            value={providerFilter}
            onChange={setProviderFilter}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput label="Find a seed" value={search} onChange={setSearch} />
          <Button onClick={() => setAdding(true)}>Add seed accounts</Button>
        </div>
      </Toolbar>

      <QueryState query={query} failure="We couldn’t load the seeds">
        {() =>
          shown.length ? (
            <Panel className="overflow-hidden">
              <Table
                caption="Seeds"
                density="dense"
                columns={COLUMNS}
                rows={shown}
                rowId={(s) => s.id}
                onOpen={setOpen}
              />
            </Panel>
          ) : (
            <EmptyState art={term ? 'search' : 'accounts'} title={term ? 'No seed matches' : 'No seeds here'}>
              {term
                ? 'Check the spelling, or type part of the address.'
                : filter === 'all'
                  ? 'Press "Add seed accounts" to connect Leadoko’s own inboxes.'
                  : 'No seeds are in this state.'}
            </EmptyState>
          )
        }
      </QueryState>

      {open ? (
        <Drawer title={open.address} subtitle={`Seed · ${provider(open.provider)}`} onClose={() => setOpen(null)}>
          <div className="flex items-center gap-3">
            <StatusTag tone={statusTone(open.status)}>{open.status}</StatusTag>
          </div>
          <FactList
            variant="plain"
            facts={[
              { term: 'Email provider', detail: provider(open.provider) },
              { term: 'Domain', detail: open.domain },
            ]}
          />
          <SeedZapmailDetails seedId={open.id} />
          <AdminMailboxControls mailbox={{ ...open, kind: 'seed' }} onRemoved={() => setOpen(null)} />
        </Drawer>
      ) : null}
    </>
  );
}
