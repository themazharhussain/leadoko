import { type ReactNode, Suspense } from 'react';
import CampaignHeader from '@/features/workspace/campaigns/detail/CampaignHeader';
import FromParams from '@/features/workspace/shared/FromParams';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

/** Every campaign tab shares the header. The id comes from the URL, so it is read behind Suspense. */
export default function CampaignLayout({ params, children }: LayoutProps<'/campaigns/[campaignId]'>) {
  return (
    <>
      <Suspense>
        <FromParams params={params} render={({ campaignId }) => <CampaignHeader campaignId={campaignId} />} />
      </Suspense>
      {children as ReactNode}
    </>
  );
}
