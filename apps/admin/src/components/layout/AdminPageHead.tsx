'use client';

import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import Tabs from '@leadoko/ui/components/ui/Tabs';
import { formatNumber } from '@leadoko/ui/utils/format';
import type { ReactNode } from 'react';
import { useAdminCounts } from '@/hooks/useAdminCounts';
import { ADMIN_GROUPS, type AdminGroup, type AdminGroupKey } from './adminGroups';

type AdminPageHeadProps = {
  group: AdminGroupKey;
  /** One sentence: what this page is for. */
  children: ReactNode;
};

/** The group's name as the title, one sentence, then the group's pages as tabs. */
export default function AdminPageHead({ group, children }: AdminPageHeadProps) {
  const counts = useAdminCounts();
  const { label, pages }: AdminGroup = ADMIN_GROUPS[group];

  return (
    <>
      <PageTitle title={label}>{children}</PageTitle>
      {pages.length > 1 ? (
        <Tabs
          label={label}
          items={pages.map((page) => {
            const count = counts.of(page.count);
            return {
              href: page.href,
              label: page.label,
              count: count ? formatNumber(count) : undefined,
              attention: true,
            };
          })}
        />
      ) : null}
    </>
  );
}
