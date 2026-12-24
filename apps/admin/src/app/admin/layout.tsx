import QueryProvider from '@leadoko/ui/components/providers/QueryProvider';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import AdminShell from '@/features/admin/shell/AdminShell';

// The shell waits for the signed-in person before showing any page, so navigating into it is never instant.
export const instant = false;

export const metadata: Metadata = {
  title: { default: 'Admin', template: '%s | Leadoko admin' },
  robots: { index: false, follow: false },
};

/** The admin dashboard: its own query client and guard. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <AdminShell>{children}</AdminShell>
    </QueryProvider>
  );
}
