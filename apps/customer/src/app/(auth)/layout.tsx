import type { ReactNode } from 'react';

// The page waits until we know whether the visitor is signed in, so navigating into it is never instant.
export const instant = false;

import AuthGate from '@leadoko/ui/auth/components/AuthGate';
import QueryProvider from '@leadoko/ui/components/providers/QueryProvider';

/** Sign in and sign up: their own query client, a spinner until we know who this is, and a hop to the dashboard. */
export default function AuthGroupLayout({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <AuthGate>{children}</AuthGate>
    </QueryProvider>
  );
}
