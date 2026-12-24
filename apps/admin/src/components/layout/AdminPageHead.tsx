'use client';

import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import { usePathname } from 'next/navigation';
import { type ReactNode, Suspense } from 'react';
import { ADMIN_GROUPS, type AdminGroup, type AdminGroupKey } from './adminGroups';

type AdminPageHeadProps = {
  group: AdminGroupKey;
  /** One sentence: what this page is for. */
  children: ReactNode;
};

/** The current page's name as the title, then one sentence. The sidebar lists every page, so no tabs here. */
export default function AdminPageHead({ group, children }: AdminPageHeadProps) {
  return (
    <Suspense fallback={<PageTitle title={ADMIN_GROUPS[group].label}>{children}</PageTitle>}>
      <Head group={group}>{children}</Head>
    </Suspense>
  );
}

function Head({ group, children }: AdminPageHeadProps) {
  const pathname = usePathname();
  const { label, pages }: AdminGroup = ADMIN_GROUPS[group];
  const current = pages.find((page) => pathname === page.href || pathname.startsWith(`${page.href}/`));

  return <PageTitle title={current?.label ?? label}>{children}</PageTitle>;
}
