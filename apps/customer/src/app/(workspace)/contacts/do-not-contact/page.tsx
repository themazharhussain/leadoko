import type { Metadata } from 'next';
import DoNotContactPage from '@/features/workspace/contacts/DoNotContactPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Do not contact' };

export default function Page() {
  return <DoNotContactPage />;
}
