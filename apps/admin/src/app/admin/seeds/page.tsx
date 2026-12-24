import type { Metadata } from 'next';
import SeedsPage from '@/features/admin/seeds/SeedsPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Seed inboxes' };

export default function Page() {
  return <SeedsPage />;
}
