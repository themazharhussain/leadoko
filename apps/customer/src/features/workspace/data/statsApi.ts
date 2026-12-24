import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath } from '@leadoko/ui/utils/paging';
import type { Alert, InboxStatsReply, Overview } from './types';

/** GET /stats/overview: emails sent today, this week and this month, warm-up and cold apart. */
export function getOverview(): Promise<Overview> {
  return apiRequest<Overview>('/stats/overview');
}

/** GET /stats/inboxes: every email account (or just `mailboxId`) with its numbers over the last `days` days. */
export function getInboxStats(days: number, mailboxId?: string): Promise<InboxStatsReply> {
  return apiRequest<InboxStatsReply>(listPath('/stats/inboxes', { days, mailboxId }));
}

/** GET /stats/export.csv: the same numbers as a file. */
export function getInboxStatsCsv(days: number): Promise<string> {
  return apiRequest<string>(listPath('/stats/export.csv', { days }), { as: 'text' });
}

/** GET /alerts: what needs a look, in plain words with a next step. */
export async function listAlerts(): Promise<Alert[]> {
  return (await apiRequest<{ items: Alert[] }>('/alerts')).items;
}
