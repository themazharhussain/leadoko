'use client';

import { useQuery } from '@tanstack/react-query';
import { getWorkspace } from '@/api/adminApi';
import { adminKeys } from '@/api/queryKeys';
import AuditLogPage from '@/components/audit/AuditLogPage';
import AdminCampaignsPage from '@/components/campaigns/AdminCampaignsPage';
import AdminMailboxesPage from '@/components/mailboxes/AdminMailboxesPage';
import BillingTab from './BillingTab';
import type { CustomerTab } from './customerTabs';
import OverviewTab from './OverviewTab';

/** The part under the customer's tabs. The customer is already loaded by CustomerPage, so this reads it from cache. */
export default function CustomerTabBody({ workspaceId, tab }: { workspaceId: string; tab: CustomerTab }) {
  const { data: detail } = useQuery({
    queryKey: adminKeys.workspace(workspaceId),
    queryFn: () => getWorkspace(workspaceId),
  });

  if (tab === 'email-accounts') return <AdminMailboxesPage workspaceId={workspaceId} />;
  if (tab === 'campaigns') return <AdminCampaignsPage workspaceId={workspaceId} />;
  if (tab === 'activity') return <AuditLogPage workspaceId={workspaceId} />;
  if (!detail) return null;
  if (tab === 'billing') return <BillingTab detail={detail} />;
  return <OverviewTab detail={detail} />;
}
