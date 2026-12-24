import type { Metadata } from 'next';
import { Suspense } from 'react';
import AdminMailboxPage from '@/features/admin/mailboxes/AdminMailboxPage';
import FromParams from '@/features/admin/shared/FromParams';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Email account' };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense>
      <FromParams params={params} render={({ id }) => <AdminMailboxPage mailboxId={id} />} />
    </Suspense>
  );
}
