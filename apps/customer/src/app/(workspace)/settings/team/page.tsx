import type { Metadata } from 'next';
import TeamTab from '@/features/workspace/settings/TeamTab';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Your team' };

export default function Page() {
  return <TeamTab />;
}
