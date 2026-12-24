import type { Metadata } from 'next';
import BusinessTab from '@/features/workspace/settings/BusinessTab';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Your business' };

export default function Page() {
  return <BusinessTab />;
}
