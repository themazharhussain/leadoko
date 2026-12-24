import QueryProvider from '@leadoko/ui/components/providers/QueryProvider';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import WorkspaceShell from '@/features/workspace/shell/WorkspaceShell';

export const metadata: Metadata = { robots: { index: false, follow: false } };

// The shell waits for the signed-in person before showing any page, so navigating into it is never instant.
export const instant = false;

/** The customer dashboard: Interested, Campaigns, Contacts, Settings. Its own query client and guard. */
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <WorkspaceShell>{children}</WorkspaceShell>
    </QueryProvider>
  );
}
