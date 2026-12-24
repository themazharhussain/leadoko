import type { Metadata } from 'next';
import { Suspense } from 'react';
import CampaignLeadsPage from '@/features/workspace/campaigns/leads/CampaignLeadsPage';
import FromParams from '@/features/workspace/shared/FromParams';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'People' };

export default function Page({ params }: PageProps<'/campaigns/[campaignId]'>) {
  return (
    <Suspense>
      <FromParams params={params} render={({ campaignId }) => <CampaignLeadsPage campaignId={campaignId} />} />
    </Suspense>
  );
}
