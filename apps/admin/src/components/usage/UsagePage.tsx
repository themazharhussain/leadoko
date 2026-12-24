'use client';

import ListSkeleton from '@leadoko/ui/components/ui/ListSkeleton';
import Panel from '@leadoko/ui/components/ui/Panel';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import Table, { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { formatMonth, formatNumber } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { getUsage } from '@/api/opsApi';
import { adminKeys } from '@/api/queryKeys';
import AdminPageHead from '@/components/layout/AdminPageHead';
import type { UsageProvider, WorkspaceUsage } from '@/types/types';

// Laid out like Jobs and errors: the System group's title and tabs, then one table in a panel.

const PROVIDER_NAME: Record<UsageProvider, string> = {
  hunter: 'Hunter',
  millionverifier: 'MillionVerifier',
  claude: 'Anthropic',
};

const dollars = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;

function callsOf(row: WorkspaceUsage, provider: UsageProvider): string {
  const used = row.providers.find((each) => each.provider === provider);
  return used ? formatNumber(used.paidCalls) : '0';
}

const COLUMNS: Column<WorkspaceUsage>[] = [
  { key: 'workspace', header: 'Workspace', cell: (w) => <CellText title={w.name || 'Unnamed workspace'} detail="" /> },
  ...(Object.keys(PROVIDER_NAME) as UsageProvider[]).map(
    (provider): Column<WorkspaceUsage> => ({
      key: provider,
      header: `${PROVIDER_NAME[provider]} calls`,
      align: 'right',
      cell: (w) => callsOf(w, provider),
    })
  ),
  { key: 'cost', header: 'Estimated cost', align: 'right', cell: (w) => dollars(w.costMicroUsd) },
];

/** What each workspace's own provider keys spent this month, from our records. Never Leadoko's bill. */
export default function UsagePage() {
  const query = useQuery({ queryKey: adminKeys.usage(), queryFn: getUsage });
  const month = query.data ? formatMonth(query.data.monthStart) : 'this month';

  return (
    <>
      <AdminPageHead group="system">
        What each workspace's own provider keys spent in {month}, highest first. These are estimates from list prices.
        Every workspace pays its providers directly, so this is not a bill from Leadoko.
      </AdminPageHead>
      <QueryState query={query} loading={<ListSkeleton />} failure="We couldn’t load the usage">
        {(data) => (
          <Panel className="overflow-clip">
            <Table
              caption="Usage"
              density="dense"
              columns={COLUMNS}
              rows={data.workspaces}
              rowId={(w) => w.workspaceId}
            />
          </Panel>
        )}
      </QueryState>
    </>
  );
}
