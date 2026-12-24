import type { Metadata } from 'next';
import ContactsPage from '@/features/workspace/contacts/ContactsPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Contacts' };

export default function Page() {
  return <ContactsPage />;
}
