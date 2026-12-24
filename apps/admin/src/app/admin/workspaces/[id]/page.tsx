import type { Metadata } from 'next';
import { Suspense } from 'react';
import FromParams from '@/features/admin/shared/FromParams';
import CustomerTabBody from '@/features/admin/workspaces/customer/CustomerTabBody';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Customer' };

/** The Overview tab; the title and tabs come from the layout. */
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense>
      <FromParams params={params} render={({ id }) => <CustomerTabBody workspaceId={id} tab="overview" />} />
    </Suspense>
  );
}
