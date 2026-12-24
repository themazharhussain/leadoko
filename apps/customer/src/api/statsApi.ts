import { apiRequest } from '@leadoko/ui/utils/apiClient';
import type { Overview } from '@/types/types';

/** GET /stats/overview: emails sent today, this week and this month, all campaign emails. */
export function getOverview(): Promise<Overview> {
  return apiRequest<Overview>('/stats/overview');
}
