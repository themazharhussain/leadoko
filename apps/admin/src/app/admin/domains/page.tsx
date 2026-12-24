import type { Metadata } from 'next';
import { Suspense } from 'react';
import AdminDomainsPage from '@/features/admin/domains/AdminDomainsPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Website addresses' };

/** Reads ?status= and ?workspace= from the URL, so it renders behind Suspense. */
export default function Page() {
  return (
    <Suspense>
      <AdminDomainsPage />
    </Suspense>
  );
}
