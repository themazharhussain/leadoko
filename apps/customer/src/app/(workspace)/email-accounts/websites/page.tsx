import type { Metadata } from 'next';
import DomainsPage from '@/features/workspace/mailboxes/DomainsPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Your website addresses' };

export default function Page() {
  return <DomainsPage />;
}
