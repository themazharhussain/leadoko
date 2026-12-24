import type { Metadata } from 'next';
import EmailAccountsPage from '@/features/workspace/mailboxes/EmailAccountsPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Email accounts' };

export default function Page() {
  return <EmailAccountsPage />;
}
