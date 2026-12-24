'use client';

import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import EmptyState from '@leadoko/ui/components/ui/EmptyState';
import FacetedFilter, { withFilterCounts } from '@leadoko/ui/components/ui/FacetedFilter';
import ListToolbar from '@leadoko/ui/components/ui/ListToolbar';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import StatStrip from '@leadoko/ui/components/ui/StatStrip';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { formatNumber, formatPercent } from '@leadoko/ui/utils/format';
import Link from 'next/link';
import { useState } from 'react';
import { listLeads } from '@/api/campaignsApi';
import { useCampaign, useSendingReadiness } from '@/api/queries';
import { workspaceKeys } from '@/api/queryKeys';
import { LEAD_FILTERS, leadState } from '@/components/campaigns/campaignWords';
import ContactDrawer from '@/components/contacts/ContactDrawer';
import type { Campaign, Lead } from '@/types/types';
import { contactOfLead } from './contactOfLead';

const people = (n: number) => `${formatNumber(n)} ${n === 1 ? 'person' : 'people'}`;

const columnsFor = (campaign: Campaign): Column<Lead>[] => [
  {
    key: 'who',
    header: 'Person',
    cell: (lead) => {
      const contact = contactOfLead(lead, campaign);
      return <CellText title={contact.name} detail={contact.email} />;
    },
  },
  {
    key: 'org',
    header: 'Business',
    wideOnly: true,
    cell: (lead) => {
      const contact = contactOfLead(lead, campaign);
      return (
        <span className="block truncate text-muted text-sm">
          {contact.role ? `${contact.role} at ${contact.org}` : contact.org}
        </span>
      );
    },
  },
  {
    key: 'state',
    header: 'Where they’re up to',
    align: 'right',
    cell: (lead) => {
      const state = leadState(lead);
      return <StatusTag tone={state.tone}>{state.label}</StatusTag>;
    },
  },
];

/** How it's going: the four numbers, then everyone in the campaign and where they've got to. */
export default function CampaignLeadsPage({ campaignId }: { campaignId: string }) {
  const { data: campaign } = useCampaign(campaignId);
  if (!campaign) return null;
  return <Leads campaign={campaign} />;
}

function Leads({ campaign }: { campaign: Campaign }) {
  const [open, setOpen] = useState<Lead | null>(null);
  const { stats } = campaign;
  const noAccount = useSendingReadiness() === 'none';
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const list = usePagedList({
    queryKey: workspaceKeys.campaignPeople(campaign.id),
    fetchPage: (params) => listLeads(campaign.id, params),
    filters: { status: status || undefined },
    search,
  });

  if (campaign.status === 'draft') {
    return (
      <EmptyState
        art="campaigns"
        title="Not started yet"
        action={
          <ButtonLink href={ROUTES.campaignEmails(campaign.id)} variant="ghost" size="sm">
            Check the emails
          </ButtonLink>
        }
      >
        {noAccount ? (
          'Connect an email account to start. You’ll see how it’s going here from the first day.'
        ) : (
          <>
            Check the emails, then press <b className="text-ink">Start sending</b>. You’ll see how it’s going here from
            the first day.
          </>
        )}
      </EmptyState>
    );
  }

  return (
    <>
      <StatStrip
        stats={[
          { label: 'People emailed', value: formatNumber(stats.emailed) },
          campaign.openTracking
            ? { label: 'Opened it', value: formatPercent(stats.opened, stats.emailed), note: people(stats.opened) }
            : { label: 'Opened it', value: 'Off', quiet: true },
          { label: 'Replied', value: formatPercent(stats.replied, stats.emailed), note: people(stats.replied) },
          {
            label: 'Interested',
            value: formatNumber(stats.interested),
            hot: true,
            note: stats.interested ? (
              <Link href={ROUTES.interested} className="text-inherit">
                Reply to them
              </Link>
            ) : undefined,
          },
        ]}
      />
      <h2 className="font-bold font-heading text-[19px]">People in this campaign</h2>
      <ListToolbar
        search={{ value: search, onChange: setSearch, label: 'Find someone' }}
        active={Boolean(status || search)}
        onReset={() => {
          setStatus('');
          setSearch('');
        }}
      >
        <FacetedFilter
          title="Status"
          options={withFilterCounts(LEAD_FILTERS, list.counts)}
          value={status}
          onChange={setStatus}
        />
      </ListToolbar>
      <PagedTable
        caption="People in this campaign"
        list={list}
        columns={columnsFor(campaign)}
        rowId={(lead) => lead.id}
        onOpen={setOpen}
        empty={
          status || search
            ? { title: 'Nobody matches', text: 'Check the spelling, or clear the filter.', art: 'search' }
            : { title: 'Nobody yet', art: 'people' }
        }
      />
      {open ? <ContactDrawer contact={contactOfLead(open, campaign)} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
