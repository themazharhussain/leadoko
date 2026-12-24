import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath, type Page, type PageParams } from '@leadoko/ui/utils/paging';
import type { Contact, ContactImport, ContactImportResult } from '@/types/types';
import { addDoNotContact } from './doNotContactApi';

/** Everyone the campaigns have found, one row per address (libs/contacts on the API). */

/** GET /contacts?status=&campaign=&search=: one page, with a count per state for the filter pills. */
export function listContacts(params: PageParams): Promise<Page<Contact>> {
  return apiRequest<Page<Contact>>(listPath('/contacts', params));
}

/** Removes someone not emailed yet from the contacts and every campaign; once emailed the API says so (409). */
export function removeContact(contact: Contact): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>(`/contacts/${encodeURIComponent(contact.id)}`, { method: 'DELETE' });
}

/** Never email anyone at this contact's business, from any campaign. */
export function blockContactBusiness(contact: Contact): Promise<{ added: number }> {
  return addDoNotContact([contact.website]);
}

/**
 * Add contacts: people to email go into a campaign (anyone on do not contact is left out); people the customer
 * already works with become a do not contact list, by website.
 */
export function importContacts(input: ContactImport): Promise<ContactImportResult> {
  return apiRequest<ContactImportResult>('/contacts/import', { method: 'POST', body: input });
}

/** GET /contacts/export.csv: the people matching the filter in force, as a file. */
export function downloadContacts(filter: PageParams): Promise<string> {
  return apiRequest<string>(listPath('/contacts/export.csv', filter), { as: 'text' });
}
