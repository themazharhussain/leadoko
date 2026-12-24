'use client';

import BackLink from '@leadoko/ui/components/ui/BackLink';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import Skeleton from '@leadoko/ui/components/ui/Skeleton';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import Tabs from '@leadoko/ui/components/ui/Tabs';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useCampaign, useCampaignBrief } from '@/api/queries';
import { CAMPAIGN_STATE } from '@/components/campaigns/campaignWords';
import SendingButton from '@/components/campaigns/SendingButton';

/** Name, who it reaches and its state, the one button that matters (start or pause), and the three tabs. */
export default function CampaignHeader({ campaignId }: { campaignId: string }) {
  const { data: campaign, error } = useCampaign(campaignId);
  const { data: brief } = useCampaignBrief(campaignId);

  const tabs = [
    { href: ROUTES.campaign(campaignId), label: 'How it’s going' },
    { href: ROUTES.campaignEmails(campaignId), label: 'The emails' },
    { href: ROUTES.campaignSettings(campaignId), label: 'Settings' },
  ];

  if (error) return <p className="text-muted">{error.message}</p>;

  const state = campaign ? CAMPAIGN_STATE[campaign.status] : null;

  // The back link and tabs never wait; only the name and sentence do, as two lines shaped like them.
  return (
    <>
      <BackLink href={ROUTES.campaigns}>All campaigns</BackLink>
      {campaign && state ? (
        <PageTitle title={campaign.name} action={<SendingButton campaign={campaign} />}>
          {brief ? `${brief.text.replace(/\.$/, '')}. ` : null}
          <span className="align-[1px]">
            <StatusTag tone={state.tone}>{state.label}</StatusTag>
          </span>
        </PageTitle>
      ) : (
        <div className="grid gap-3 py-1.5">
          <Skeleton className="h-9 w-72 max-w-full" />
          <Skeleton className="h-5 w-96 max-w-full" />
        </div>
      )}
      <Tabs label="Campaign" items={tabs} />
    </>
  );
}
