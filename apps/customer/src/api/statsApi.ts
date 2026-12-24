import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath } from '@leadoko/ui/utils/paging';
import type { Alert, Overview } from '@/types/types';

/** GET /stats/overview: emails sent today, this week and this month, all campaign emails. */
export function getOverview(): Promise<Overview> {
  return apiRequest<Overview>('/stats/overview');
}

/** GET /stats/export.csv: every email account's numbers as a file. */
export function getInboxStatsCsv(days: number): Promise<string> {
  return apiRequest<string>(listPath('/stats/export.csv', { days }), { as: 'text' });
}

/** GET /alerts: what needs a look, in plain words with a next step. */
export async function listAlerts(): Promise<Alert[]> {
  return (await apiRequest<{ items: Alert[] }>('/alerts')).items;
}
