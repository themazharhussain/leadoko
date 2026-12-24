'use client';

import EmptyState from '@leadoko/ui/components/ui/EmptyState';
import PagedList from '@leadoko/ui/components/ui/PagedList';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { listCampaigns } from '../data/campaignsApi';
import { workspaceKeys } from '../data/queryKeys';
import ConnectAccountNotice from '../shared/ConnectAccountNotice';
import CampaignCard from './CampaignCard';
import CampaignsTabs from './CampaignsTabs';
import NewCampaignGate from './NewCampaignGate';

/** Every campaign, one card each. */
export default function CampaignsPage() {
  const list = usePagedList({ queryKey: workspaceKeys.campaigns(), fetchPage: listCampaigns });
  const nothingYet = !list.isLoading && !list.error && list.items.length === 0;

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
        <PagedList list={list} empty={{ title: 'No campaigns yet', art: 'campaigns' }}>
          {(campaigns) => (
            <div className="grid gap-3">
              {campaigns.map((campaign) => (
                <CampaignCard key={campaign.id} campaign={campaign} />
              ))}
            </div>
          )}
        </PagedList>
      )}
    </>
  );
}
