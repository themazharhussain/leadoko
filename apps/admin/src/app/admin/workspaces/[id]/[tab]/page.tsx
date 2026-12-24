import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import FromParams from '@/features/admin/shared/FromParams';
import CustomerTabBody from '@/features/admin/workspaces/customer/CustomerTabBody';
import { isCustomerTab } from '@/features/admin/workspaces/customer/customerTabs';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Customer' };

/** Billing, Email accounts, Campaigns and Activity; the title and tabs come from the layout. */
export default function Page({ params }: { params: Promise<{ id: string; tab: string }> }) {
  return (
    <Suspense>
      <FromParams
        params={params}
        render={({ id, tab }) => {
          if (!isCustomerTab(tab) || tab === 'overview') notFound();
          return <CustomerTabBody workspaceId={id} tab={tab} />;
        }}
      />
    </Suspense>
  );
}
