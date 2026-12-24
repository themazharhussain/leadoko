import type { Metadata } from 'next';
import AdminCampaignsPage from '@/features/admin/campaigns/AdminCampaignsPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Campaigns' };

export default function Page() {
  return <AdminCampaignsPage />;
}
