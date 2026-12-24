import type { Metadata } from 'next';
import PlanPage from '@/features/workspace/mailboxes/plan/PlanPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Your plan' };

export default function Page() {
  return <PlanPage />;
}
