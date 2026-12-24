'use client';

import ListSkeleton from '@leadoko/ui/components/ui/ListSkeleton';
import Panel from '@leadoko/ui/components/ui/Panel';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import Table, { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { formatMonth, formatNumber, formatShortDate } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { getCredits } from '@/api/opsApi';
import { adminKeys } from '@/api/queryKeys';
import AdminPageHead from '@/components/layout/AdminPageHead';
import type { CreditsProvider, ProviderCredits } from '@/types/types';

// Laid out like Jobs and errors: the System group's title and tabs, then one table in a panel.

const PROVIDER: Record<CreditsProvider, { name: string; does: string }> = {
  hunter: { name: 'Hunter', does: 'Finds people at a business' },
  millionverifier: { name: 'MillionVerifier', does: 'Checks email addresses' },
  claude: { name: 'Writing assistant', does: 'Writes and sorts' },
};

const MISSING: Record<NonNullable<ProviderCredits['balanceMissing']>, string> = {
  not_set_up: 'No API key set',
  unavailable: 'Couldn’t ask them',
  not_offered: 'See the Anthropic console',
};

// Below a tenth of the plan, or a couple of thousand checks, is worth topping up before mornings find nobody.
const LOW_SHARE = 0.1;
const LOW_CHECKS = 2000;

const dollars = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;

function isLow(p: ProviderCredits): boolean {
  if (!p.balance) return false;
  return p.balance.total ? p.balance.left / p.balance.total < LOW_SHARE : p.balance.left < LOW_CHECKS;
}

const COLUMNS: Column<ProviderCredits>[] = [
  {
    key: 'provider',
    header: 'Provider',
    cell: (p) => <CellText title={PROVIDER[p.provider].name} detail={PROVIDER[p.provider].does} />,
  },
  {
    key: 'left',
    header: 'Left',
    cell: (p) =>
      p.balance ? (
        <span className="inline-flex items-center gap-2">
          <b className="tabular-nums">{formatNumber(p.balance.left)}</b>
          {p.balance.total ? <span className="text-muted">of {formatNumber(p.balance.total)}</span> : null}
          {isLow(p) ? <StatusTag tone="waiting">Low</StatusTag> : null}
        </span>
      ) : (
        <span className="text-muted">{MISSING[p.balanceMissing ?? 'unavailable']}</span>
      ),
  },
  { key: 'paid', header: 'Used this month', align: 'right', cell: (p) => formatNumber(p.paidCalls) },
  {
    key: 'cached',
    header: 'Free from our store',
    align: 'right',
    wideOnly: true,
    cell: (p) => formatNumber(p.cachedCalls),
  },
  { key: 'cost', header: 'Cost this month', align: 'right', wideOnly: true, cell: (p) => dollars(p.costMicroUsd) },
  {
    key: 'resets',
    header: 'Resets',
    wideOnly: true,
    cell: (p) => (p.balance?.resetsAt ? formatShortDate(p.balance.resetsAt) : '–'),
  },
];

/** What each paid provider has left, read from them now, and what we used this month from our own records. */
export default function CreditsPage() {
  const query = useQuery({ queryKey: adminKeys.credits(), queryFn: getCredits });
  const month = query.data ? formatMonth(query.data.monthStart) : 'this month';

  return (
    <>
      <AdminPageHead group="system">
        What each paid provider has left, and what we used in {month}. Free lookups came from our own store.
      </AdminPageHead>
      <QueryState query={query} loading={<ListSkeleton />} failure="We couldn’t load the credits">
        {(data) => (
          <Panel className="overflow-hidden">
            <Table
              caption="Credits"
              density="dense"
              columns={COLUMNS}
              rows={data.providers}
              rowId={(p) => p.provider}
            />
          </Panel>
        )}
      </QueryState>
    </>
  );
}
