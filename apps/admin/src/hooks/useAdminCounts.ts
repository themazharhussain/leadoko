'use client';

import { useQuery } from '@tanstack/react-query';
import { getAlerts, getOverview } from '@/api/adminApi';
import { getJobs } from '@/api/opsApi';
import { adminKeys } from '@/api/queryKeys';
import type { AdminGroup, CountKey } from '@/components/layout/adminGroups';

/** The amber counts on admin pages: alerts, email accounts to sign in again, failing addresses, failure groups. */
export function useAdminCounts() {
  const { data: overview } = useQuery({ queryKey: adminKeys.overview(), queryFn: getOverview });
  const { data: alerts } = useQuery({ queryKey: adminKeys.alerts(), queryFn: getAlerts });
  const { data: jobs } = useQuery({ queryKey: adminKeys.jobs(), queryFn: getJobs });

  const counts: Record<CountKey, number> = {
    alerts: alerts?.items.length ?? 0,
    reconnect: overview?.mailboxes.needsAttention ?? 0,
    failing: overview?.domains.failing ?? 0,
    failures: jobs?.failures.length ?? 0,
  };

  return {
    of: (key?: CountKey) => (key ? counts[key] : 0),
    /** A group's count is the sum of its pages' counts. */
    group: (group: AdminGroup) => group.pages.reduce((sum, page) => sum + (page.count ? counts[page.count] : 0), 0),
  };
}
