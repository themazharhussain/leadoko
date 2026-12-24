import type { Metadata } from 'next';
import { Suspense } from 'react';
import FromParams from '@/components/FromParams';
import AdminMailboxPage from '@/components/mailboxes/AdminMailboxPage';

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
