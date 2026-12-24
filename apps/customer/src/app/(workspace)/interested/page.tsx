import type { Metadata } from 'next';
import { Suspense } from 'react';
import InterestedPage from '@/features/workspace/interested/InterestedPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Interested' };

/** Reads ?welcome= from the URL, so it renders behind Suspense. */
export default function Page() {
  return (
    <Suspense>
      <InterestedPage />
    </Suspense>
  );
}
