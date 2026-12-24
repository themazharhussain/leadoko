'use client';

import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import EmptyState from '@leadoko/ui/components/ui/EmptyState';
import ListRow, { RowList } from '@leadoko/ui/components/ui/ListRow';
import PagedList from '@leadoko/ui/components/ui/PagedList';
import StatStrip from '@leadoko/ui/components/ui/StatStrip';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { formatNumber, formatPercent } from '@leadoko/ui/utils/format';
import Link from 'next/link';
import { useState } from 'react';
import { listLeads } from '@/api/campaignsApi';
import { useCampaign, useSendingReadiness } from '@/api/queries';
import { workspaceKeys } from '@/api/queryKeys';
import { leadState } from '@/components/campaigns/campaignWords';
import ContactDrawer from '@/components/contacts/ContactDrawer';
import type { Campaign, Lead } from '@/types/types';
import { contactOfLead } from './contactOfLead';

const people = (n: number) => `${formatNumber(n)} ${n === 1 ? 'person' : 'people'}`;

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
  const list = usePagedList({
    queryKey: workspaceKeys.campaignPeople(campaign.id),
    fetchPage: (params) => listLeads(campaign.id, params),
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
      <PagedList list={list} empty={{ title: 'Nobody yet', art: 'people' }}>
        {(leads) => (
          <RowList>
            {leads.map((lead) => {
              const contact = contactOfLead(lead, campaign);
              const state = leadState(lead);
              return (
                <ListRow
                  key={lead.id}
                  title={contact.name}
                  detail={contact.role ? `${contact.role} at ${contact.org}` : contact.org}
                  aside={<StatusTag tone={state.tone}>{state.label}</StatusTag>}
                  onOpen={() => setOpen(lead)}
                  label={`Open ${contact.name}`}
                />
              );
            })}
          </RowList>
        )}
      </PagedList>
      {open ? <ContactDrawer contact={contactOfLead(open, campaign)} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
