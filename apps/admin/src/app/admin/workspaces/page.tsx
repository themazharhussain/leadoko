import type { Metadata } from 'next';
import WorkspacesPage from '@/features/admin/workspaces/WorkspacesPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Workspaces' };

export default function Page() {
  return <WorkspacesPage />;
}
