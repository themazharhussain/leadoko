import type { Metadata } from 'next';
import { Suspense } from 'react';
import CampaignEmailsPage from '@/features/workspace/campaigns/detail/CampaignEmailsPage';
import FromParams from '@/features/workspace/shared/FromParams';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'The emails' };

export default function Page({ params }: PageProps<'/campaigns/[campaignId]/emails'>) {
  return (
    <Suspense>
      <FromParams params={params} render={({ campaignId }) => <CampaignEmailsPage campaignId={campaignId} />} />
    </Suspense>
  );
}
