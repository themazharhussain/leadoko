import { apiRequest } from '@leadoko/ui/utils/apiClient';
import { listPath, type Page, type PageParams } from '@leadoko/ui/utils/paging';
import type { Template, TemplateEmail } from '@/types/types';

/**
 * Saved emails (templates): a first email and its reminders, each with up to three versions (A, B, C).
 * Campaigns point at one (libs/templates on the API).
 */

const templatePath = (templateId: string, rest = '') => `/templates/${encodeURIComponent(templateId)}${rest}`;

export function listTemplates(params: PageParams): Promise<Page<Template>> {
  return apiRequest<Page<Template>>(listPath('/templates', params));
}

export function getTemplate(templateId: string): Promise<Template> {
  return apiRequest<Template>(templatePath(templateId));
}

/** A new saved email; without emails it starts with one blank first email. */
export function createTemplate(name: string, emails?: TemplateEmail[]): Promise<Template> {
  return apiRequest<Template>('/templates', { method: 'POST', body: { name, emails: emails?.map(toInput) } });
}

export function renameTemplate(templateId: string, name: string): Promise<void> {
  return apiRequest<void>(templatePath(templateId), { method: 'PATCH', body: { name } });
}

/** Saves one email with all its versions; an id we haven't seen adds a new reminder at the end. */
export function saveTemplateEmail(templateId: string, email: TemplateEmail): Promise<void> {
  return apiRequest<void>(templatePath(templateId, `/emails/${encodeURIComponent(email.id)}`), {
    method: 'PUT',
    body: toInput(email),
  });
}

export function removeTemplateEmail(templateId: string, emailId: string): Promise<void> {
  return apiRequest<void>(templatePath(templateId, `/emails/${encodeURIComponent(emailId)}`), { method: 'DELETE' });
}

// The API keeps the words; the counts are its own to work out.
function toInput(email: TemplateEmail) {
  return {
    id: email.id,
    waitDays: email.waitDays,
    versions: email.versions.map(({ subject, body }) => ({ subject, body })),
  };
}
