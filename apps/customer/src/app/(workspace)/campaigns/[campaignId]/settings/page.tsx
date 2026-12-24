import type { Metadata } from 'next';
import { Suspense } from 'react';
import CampaignSettingsPage from '@/components/campaigns/detail/CampaignSettingsPage';
import FromParams from '@/components/FromParams';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Campaign settings' };

export default function Page({ params }: PageProps<'/campaigns/[campaignId]/settings'>) {
  return (
    <Suspense>
      <FromParams params={params} render={({ campaignId }) => <CampaignSettingsPage campaignId={campaignId} />} />
    </Suspense>
  );
}
