import type { Metadata } from 'next';
import CreditsPage from '@/features/admin/credits/CreditsPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Credits' };

export default function Page() {
  return <CreditsPage />;
}
