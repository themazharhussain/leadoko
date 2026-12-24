'use client';

import { useRouter } from 'next/navigation';
import { Fragment, type ReactNode } from 'react';

/**
 * Starts what is inside empty on every new visit. Next keeps a page's state when you leave it (Cache Components'
 * Activity), so without this a sign-up form would come back still filled in from an earlier visit. Browser Back still
 * brings back what was typed.
 */
export default function FreshOnEachVisit({ children }: { children: ReactNode }) {
  const { bfcacheId } = useRouter();
  return <Fragment key={bfcacheId}>{children}</Fragment>;
}
