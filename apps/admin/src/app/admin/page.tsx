import type { Metadata } from 'next';
import OverviewPage from '@/features/admin/overview/OverviewPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Today' };

export default function Page() {
  return <OverviewPage />;
}
