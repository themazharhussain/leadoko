import type { Metadata } from 'next';
import { Suspense } from 'react';
import DoNotContactListPage from '@/features/workspace/contacts/DoNotContactListPage';
import FromParams from '@/features/workspace/shared/FromParams';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Do not contact list' };

export default function Page({ params }: PageProps<'/contacts/do-not-contact/[listId]'>) {
  return (
    <Suspense>
      <FromParams params={params} render={({ listId }) => <DoNotContactListPage listId={listId} />} />
    </Suspense>
  );
}
