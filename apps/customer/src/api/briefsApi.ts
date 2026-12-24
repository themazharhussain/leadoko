import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath, type Page, type PageParams } from '@leadoko/ui/utils/paging';
import type { Brief, BriefChange, Credits, MorningRun, NewBrief, Pick, WaitlistEntry } from '@/types/briefTypes';

/** Lead finding (backend libs/briefs): briefs, their waiting list and tick list, and this month's credits. */

const briefPath = (briefId: string, rest = '') => `/briefs/${encodeURIComponent(briefId)}${rest}`;

export const listBriefs = (params: PageParams) => apiRequest<Page<Brief>>(listPath('/briefs', params));

export const getBrief = (briefId: string) => apiRequest<Brief>(briefPath(briefId));

export const createBrief = (input: NewBrief) => apiRequest<Brief>('/briefs', { method: 'POST', body: input });

export const changeBrief = (briefId: string, change: BriefChange) =>
  apiRequest<Brief>(briefPath(briefId), { method: 'PATCH', body: change });

export const deleteBrief = (briefId: string) => apiRequest<void>(briefPath(briefId), { method: 'DELETE' });

export const listWaitlist = (briefId: string, params: PageParams) =>
  apiRequest<Page<WaitlistEntry>>(listPath(briefPath(briefId, '/waitlist'), params));

export const listPicks = (briefId: string, params: PageParams) =>
  apiRequest<Page<Pick>>(listPath(briefPath(briefId, '/picks'), params));

export const approvePicks = (briefId: string, ids: string[]) =>
  apiRequest<{ count: number }>(briefPath(briefId, '/picks/approve'), { method: 'POST', body: { ids } });

export const dismissPicks = (briefId: string, ids: string[]) =>
  apiRequest<{ count: number }>(briefPath(briefId, '/picks/dismiss'), { method: 'POST', body: { ids } });

export const listRuns = (briefId: string, params: PageParams) =>
  apiRequest<Page<MorningRun>>(listPath(briefPath(briefId, '/runs'), params));

export const getCredits = () => apiRequest<Credits>('/credits');
