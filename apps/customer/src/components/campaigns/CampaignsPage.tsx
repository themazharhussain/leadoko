'use client';

import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import EmptyState from '@leadoko/ui/components/ui/EmptyState';
import FacetedFilter, { withFilterCounts } from '@leadoko/ui/components/ui/FacetedFilter';
import ListToolbar from '@leadoko/ui/components/ui/ListToolbar';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { listCampaigns } from '@/api/campaignsApi';
import { workspaceKeys } from '@/api/queryKeys';
import ConnectAccountNotice from '@/components/ConnectAccountNotice';
import type { Campaign } from '@/types/types';
import CampaignProgress from './CampaignProgress';
import CampaignsTabs from './CampaignsTabs';
import { CAMPAIGN_STATE } from './campaignWords';
import NewCampaignGate from './NewCampaignGate';
import SendingButton from './SendingButton';

const STATUS_OPTIONS = (Object.keys(CAMPAIGN_STATE) as Campaign['status'][]).map((value) => ({
  value,
  label: CAMPAIGN_STATE[value].label,
}));

const COLUMNS: Column<Campaign>[] = [
  {
    key: 'name',
    header: 'Campaign',
    cell: (c) => <CellText title={c.name} detail={<CampaignProgress campaign={c} />} />,
  },
  {
    key: 'status',
    header: 'Status',
    cell: (c) => <StatusTag tone={CAMPAIGN_STATE[c.status].tone}>{CAMPAIGN_STATE[c.status].label}</StatusTag>,
  },
  { key: 'emailed', header: 'Emailed', align: 'right', wideOnly: true, cell: (c) => formatNumber(c.stats.emailed) },
  { key: 'replied', header: 'Replied', align: 'right', wideOnly: true, cell: (c) => formatNumber(c.stats.replied) },
  {
    key: 'interested',
    header: 'Interested',
    align: 'right',
    cell: (c) => (c.stats.interested ? <b className="text-brand-strong">{formatNumber(c.stats.interested)}</b> : '0'),
  },
  {
    key: 'actions',
    header: <span className="sr-only">Actions</span>,
    align: 'right',
    // Above the row's own button, so Pause and Start work without opening the campaign.
    cell: (c) => (
      <span className="relative z-[1] inline-flex items-center gap-2">
        <SendingButton campaign={c} size="sm" quiet />
        <ButtonLink href={ROUTES.campaignEmails(c.id)} variant="ghost" size="sm">
          Change the email
        </ButtonLink>
      </span>
    ),
  },
];

/** Every campaign: find one, filter by state, open it, or start and pause it from the row. */
export default function CampaignsPage() {
  const router = useRouter();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const list = usePagedList({
    queryKey: workspaceKeys.campaigns(),
    fetchPage: listCampaigns,
    filters: { status: status || undefined },
    search,
  });
  const nothingYet = !list.isLoading && !list.error && list.items.length === 0 && !status && !search;

  return (
    <>
      <PageTitle title="Your campaigns" action={<NewCampaignGate />}>
        Each campaign is one group of people you want to reach.
      </PageTitle>
      <CampaignsTabs />
      <ConnectAccountNotice />
      {nothingYet ? (
        <EmptyState art="campaigns" title="No campaigns yet">
          Tell us who you want to reach, and we find them and write the first email.
        </EmptyState>
      ) : (
        <>
          <ListToolbar
            search={{ value: search, onChange: setSearch, label: 'Find a campaign' }}
            active={Boolean(status || search)}
            onReset={() => {
              setStatus('');
              setSearch('');
            }}
          >
            <FacetedFilter
              title="Status"
              options={withFilterCounts(STATUS_OPTIONS, list.counts)}
              value={status}
              onChange={setStatus}
            />
          </ListToolbar>
          <PagedTable
            caption="Campaigns"
            list={list}
            columns={COLUMNS}
            rowId={(c) => c.id}
            onOpen={(c) => router.push(ROUTES.campaign(c.id))}
            empty={{ title: 'No campaign matches', text: 'Check the spelling, or clear the filter.', art: 'search' }}
          />
        </>
      )}
    </>
  );
}
