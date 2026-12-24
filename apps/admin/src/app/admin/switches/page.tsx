import type { Metadata } from 'next';
import SwitchesPage from '@/features/admin/switches/SwitchesPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Switches' };

export default function Page() {
  return <SwitchesPage />;
}
