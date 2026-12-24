import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath, type Page, type PageParams } from '@leadoko/ui/utils/paging';
import type { Domain } from '@/types/types';

/** GET /domains?search=&status=: sending domains and the state of their SPF, DKIM and DMARC records. */
export function listDomains(params: PageParams): Promise<Page<Domain>> {
  return apiRequest<Page<Domain>>(listPath('/domains', params));
}

/** POST /domains/:id/check: look at the records again now. */
export function checkDomain(domainId: string): Promise<Domain> {
  return apiRequest<Domain>(`/domains/${encodeURIComponent(domainId)}/check`, { method: 'POST' });
}
