import type { Metadata } from 'next';
import { Suspense } from 'react';
import CampaignSettingsPage from '@/features/workspace/campaigns/detail/CampaignSettingsPage';
import FromParams from '@/features/workspace/shared/FromParams';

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
