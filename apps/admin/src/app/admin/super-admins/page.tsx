import type { Metadata } from 'next';
import StaffPage from '@/components/staff/StaffPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Super admins' };

export default function Page() {
  return <StaffPage />;
}
