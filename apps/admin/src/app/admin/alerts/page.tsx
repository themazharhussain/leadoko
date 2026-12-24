import type { Metadata } from 'next';
import AlertsPage from '@/features/admin/alerts/AlertsPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Alerts' };

export default function Page() {
  return <AlertsPage />;
}
