import type { Metadata } from 'next';
import { Suspense } from 'react';
import SavedEmailPage from '@/features/workspace/saved/SavedEmailPage';
import FromParams from '@/features/workspace/shared/FromParams';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Saved email' };

export default function Page({ params }: PageProps<'/campaigns/saved-emails/[templateId]'>) {
  return (
    <Suspense>
      <FromParams params={params} render={({ templateId }) => <SavedEmailPage templateId={templateId} />} />
    </Suspense>
  );
}
