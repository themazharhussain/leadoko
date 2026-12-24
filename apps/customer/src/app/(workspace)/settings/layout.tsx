import type { ReactNode } from 'react';
import SettingsHeader from '@/features/workspace/settings/SettingsHeader';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SettingsHeader />
      {children}
    </>
  );
}
