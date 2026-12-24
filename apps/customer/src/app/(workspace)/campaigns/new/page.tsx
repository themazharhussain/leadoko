import type { Metadata } from 'next';
import NewCampaignPage from '@/features/workspace/campaigns/new/NewCampaignPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'New campaign' };

export default function Page() {
  return <NewCampaignPage />;
}
