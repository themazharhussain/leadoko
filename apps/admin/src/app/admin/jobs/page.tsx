import type { Metadata } from 'next';
import JobsPage from '@/features/admin/jobs/JobsPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Jobs and errors' };

export default function Page() {
  return <JobsPage />;
}
