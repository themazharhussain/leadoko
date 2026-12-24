import type { ReactNode } from 'react';
import { Suspense } from 'react';
import FromParams from '@/features/admin/shared/FromParams';
import CustomerPage from '@/features/admin/workspaces/customer/CustomerPage';

/** The customer's title and tabs, kept on screen while moving between tabs; each tab's page fills `children`. */
export default function Layout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  return (
    <Suspense>
      <FromParams params={params} render={({ id }) => <CustomerPage workspaceId={id}>{children}</CustomerPage>} />
    </Suspense>
  );
}
