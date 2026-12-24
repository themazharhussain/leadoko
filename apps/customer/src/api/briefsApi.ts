import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath, type Page, type PageParams } from '@leadoko/ui/utils/paging';
import type { Brief, BriefChange, Credits, NewBrief } from '@/types/briefTypes';

/** Lead finding (backend libs/briefs): briefs, their waiting list and tick list, and this month's credits. */

const briefPath = (briefId: string, rest = '') => `/briefs/${encodeURIComponent(briefId)}${rest}`;

export const listBriefs = (params: PageParams) => apiRequest<Page<Brief>>(listPath('/briefs', params));

export const createBrief = (input: NewBrief) => apiRequest<Brief>('/briefs', { method: 'POST', body: input });

export const changeBrief = (briefId: string, change: BriefChange) =>
  apiRequest<Brief>(briefPath(briefId), { method: 'PATCH', body: change });

export const deleteBrief = (briefId: string) => apiRequest<void>(briefPath(briefId), { method: 'DELETE' });

export const getCredits = () => apiRequest<Credits>('/credits');
