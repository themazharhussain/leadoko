import type { ReactNode } from 'react';
import AccountsHeader from '@/features/workspace/mailboxes/AccountsHeader';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

/** Email accounts and their website addresses share "Add an email account" and the switch between the two. */
export default function SendingLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AccountsHeader />
      {children}
    </>
  );
}
