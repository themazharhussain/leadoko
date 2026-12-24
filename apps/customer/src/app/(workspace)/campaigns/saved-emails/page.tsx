import type { Metadata } from 'next';
import SavedEmailsPage from '@/features/workspace/saved/SavedEmailsPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Saved emails' };

export default function Page() {
  return <SavedEmailsPage />;
}
