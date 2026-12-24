import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath, type Page, type PageParams } from '@leadoko/ui/utils/paging';
import type { DoNotContactCheck, DoNotContactEntry, DoNotContactList } from '@/types/types';

/**
 * Do not contact: whole businesses (by website) or single addresses we never email, from any campaign. It is the
 * API's suppression list, checked before every send, imports included (libs/leads on the API).
 */

const doNotContactPath = (rest = '') => `/do-not-contact${rest}`;
const listPathFor = (listId: string, rest = '') => doNotContactPath(`/lists/${encodeURIComponent(listId)}${rest}`);

/** "https://www.Site.com/page" → "site.com"; an email address stays whole. The API cleans again. */
export function cleanDoNotContactValue(raw: string): string {
  const value = raw
    .trim()
    .toLowerCase()
    .replace(/^mailto:/, '');
  if (value.includes('@')) return value;
  return value
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/.*$/, '');
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const SITE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
export const isDoNotContactValue = (value: string) => EMAIL.test(value) || SITE.test(value);

export function listDoNotContactLists(params: PageParams): Promise<Page<DoNotContactList>> {
  return apiRequest<Page<DoNotContactList>>(listPath(doNotContactPath('/lists'), params));
}

export function getDoNotContactList(listId: string): Promise<DoNotContactList> {
  return apiRequest<DoNotContactList>(listPathFor(listId));
}

export function listDoNotContactEntries(listId: string, params: PageParams): Promise<Page<DoNotContactEntry>> {
  return apiRequest<Page<DoNotContactEntry>>(listPath(listPathFor(listId, '/entries'), params));
}

/** Is this website or address blocked, by what, and what's close to it. */
export function checkDoNotContact(raw: string): Promise<DoNotContactCheck> {
  return apiRequest<DoNotContactCheck>(listPath(doNotContactPath('/check'), { value: cleanDoNotContactValue(raw) }));
}

/** Adds websites or addresses to a list; without a list they go in "Added by hand". */
export function addDoNotContact(values: string[], listId?: string): Promise<{ added: number }> {
  const cleaned = values.map(cleanDoNotContactValue).filter(isDoNotContactValue);
  return apiRequest<{ added: number }>(doNotContactPath(), { method: 'POST', body: { values: cleaned, listId } });
}

export function removeDoNotContactEntry(entryId: string): Promise<void> {
  return apiRequest<void>(doNotContactPath(`/${encodeURIComponent(entryId)}`), { method: 'DELETE' });
}

export function renameDoNotContactList(listId: string, name: string): Promise<void> {
  return apiRequest<void>(listPathFor(listId), { method: 'PATCH', body: { name } });
}

export function deleteDoNotContactList(listId: string): Promise<void> {
  return apiRequest<void>(listPathFor(listId), { method: 'DELETE' });
}
