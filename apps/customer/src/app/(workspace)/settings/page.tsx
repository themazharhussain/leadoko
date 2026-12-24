import type { Metadata } from 'next';
import PlanTab from '@/features/workspace/settings/PlanTab';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Your subscription' };

export default function Page() {
  return <PlanTab />;
}
