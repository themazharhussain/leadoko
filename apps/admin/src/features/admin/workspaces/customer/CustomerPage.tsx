'use client';

import BackLink from '@leadoko/ui/components/ui/BackLink';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import Tabs from '@leadoko/ui/components/ui/Tabs';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { getWorkspace } from '../../data/adminApi';
import { adminKeys } from '../../data/queryKeys';
import { tagProps, WORKSPACE_PLAN_STATE } from '../../shared/words';
import { CUSTOMER_TABS, customerTabHref } from './customerTabs';
import { joinedWords } from './customerWords';
import SeeDashboardButton from './SeeDashboardButton';

// Laid out like the admin email account page (AdminMailboxPage): the title and one line, then tabs as Settings has
// them, each tab reusing the admin list for that thing narrowed to this customer.

/**
 * One customer: the title and tabs, which stay on screen while the tab below changes. It is the route's layout, so
 * moving between tabs swaps only `children` (CustomerTabBody).
 */
export default function CustomerPage({ workspaceId, children }: { workspaceId: string; children: ReactNode }) {
  const query = useQuery({ queryKey: adminKeys.workspace(workspaceId), queryFn: () => getWorkspace(workspaceId) });

  return (
    <QueryState query={query} failure="We couldn’t load this customer">
      {(detail) => (
        <>
          <BackLink href={ROUTES.adminWorkspaces}>All customers</BackLink>
          <PageTitle title={detail.name} action={<SeeDashboardButton workspace={detail} />}>
            <StatusTag {...tagProps(WORKSPACE_PLAN_STATE[detail.state])} /> {detail.domain ? `${detail.domain} · ` : ''}
            {joinedWords(detail.createdAt)}
          </PageTitle>
          <Tabs
            label="Customer"
            items={CUSTOMER_TABS.map((item) => ({ href: customerTabHref(detail.id, item.key), label: item.label }))}
          />
          {children}
        </>
      )}
    </QueryState>
  );
}
