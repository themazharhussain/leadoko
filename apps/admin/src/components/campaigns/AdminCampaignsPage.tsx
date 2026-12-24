'use client';

import Drawer from '@leadoko/ui/components/ui/Drawer';
import { withFilterCounts } from '@leadoko/ui/components/ui/FacetedFilter';
import FactList from '@leadoko/ui/components/ui/FactList';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { formatDateTime, formatNumber, formatRate } from '@leadoko/ui/utils/format';
import { listCampaigns } from '@/api/opsApi';
import { adminKeys } from '@/api/queryKeys';
import AdminList from '@/components/AdminList';
import { useAdminList } from '@/hooks/useAdminList';
import type { AdminCampaign } from '@/types/types';
import { CAMPAIGN_STATE, tagProps } from '@/utils/words';
import AdminCampaignControls from './AdminCampaignControls';

// Above this share of bounces a campaign is hurting the inboxes that send it.
const BOUNCE_WARN_PERCENT = 3;

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Sending' },
  { value: 'paused', label: 'Paused' },
  { value: 'draft', label: 'Draft' },
];

const people = (campaign: AdminCampaign) => Object.values(campaign.counts).reduce((sum, n) => sum + n, 0);

const COLUMNS: Column<AdminCampaign>[] = [
  { key: 'name', header: 'Campaign', cell: (c) => <CellText title={c.name} detail={c.workspaceName} /> },
  { key: 'status', header: 'State', cell: (c) => <StatusTag {...tagProps(CAMPAIGN_STATE[c.status])} /> },
  { key: 'sent', header: 'Sent', align: 'right', cell: (c) => formatNumber(c.sent) },
  {
    key: 'bounces',
    header: 'Bounces',
    align: 'right',
    cell: (c) =>
      c.bounceRate > BOUNCE_WARN_PERCENT ? (
        <b className="text-warn-ink">{formatRate(c.bounceRate)}</b>
      ) : (
        formatRate(c.bounceRate)
      ),
  },
  { key: 'replied', header: 'Replied', align: 'right', wideOnly: true, cell: (c) => formatNumber(c.counts.replied) },
  { key: 'people', header: 'People', align: 'right', cell: (c) => formatNumber(people(c)) },
];

/** Every campaign across every customer, newest first; only one customer's inside their page. */
export default function AdminCampaignsPage({ workspaceId }: { workspaceId?: string }) {
  const page = useAdminList({ queryKey: adminKeys.campaigns(), fetchPage: listCampaigns, filters: { workspaceId } });
  const open = page.open;

  return (
    <AdminList
      group={workspaceId ? undefined : 'customers'}
      intro="Every campaign across every customer, newest first. Bounces above 3% are marked."
      filters={{ options: withFilterCounts(FILTERS, page.list.counts), value: page.status, onChange: page.setStatus }}
      search={{ value: page.search, onChange: page.setSearch, label: 'Find a campaign' }}
    >
      <PagedTable
        caption="Campaigns"
        density="dense"
        list={page.list}
        columns={COLUMNS}
        rowId={(c) => c.id}
        onOpen={page.setOpen}
        empty={{ title: page.search ? `Nothing matches “${page.search}”.` : 'No campaigns yet.' }}
      />
      {open ? (
        <Drawer title={open.name} subtitle={open.workspaceName} onClose={() => page.setOpen(null)}>
          <div>
            <StatusTag {...tagProps(CAMPAIGN_STATE[open.status])} />
          </div>
          <FactList
            variant="plain"
            facts={[
              { term: 'Sent', detail: `${formatNumber(open.sent)} (${formatNumber(open.sentToday)} today)` },
              { term: 'Bounces', detail: formatRate(open.bounceRate) },
              { term: 'Waiting to be emailed', detail: formatNumber(open.counts.queued) },
              { term: 'Being emailed', detail: formatNumber(open.counts.active) },
              { term: 'Replied', detail: formatNumber(open.counts.replied) },
              { term: 'Bounced', detail: formatNumber(open.counts.bounced) },
              { term: 'Opted out', detail: formatNumber(open.counts.opted_out) },
              { term: 'Finished', detail: formatNumber(open.counts.finished) },
              { term: 'Created', detail: formatDateTime(open.createdAt) },
            ]}
          />
          <AdminCampaignControls campaign={open} onDeleted={() => page.setOpen(null)} />
        </Drawer>
      ) : null}
    </AdminList>
  );
}
