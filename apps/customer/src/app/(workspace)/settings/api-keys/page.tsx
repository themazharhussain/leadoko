import type { Metadata } from 'next';
import ApiKeysTab from '@/components/settings/ApiKeysTab';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'API keys' };

export default function Page() {
  return <ApiKeysTab />;
}
