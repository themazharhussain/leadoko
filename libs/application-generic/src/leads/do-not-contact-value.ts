import { cleanDomain, cleanEmail } from './csv-import.js';
import type { SuppressionKind } from './suppression.schema.js';

// What a customer types or uploads into do not contact: an email address blocks one person, a website blocks
// everyone at that business. Pure, so every spelling is tested without a request.

export type DoNotContactValue = { value: string; kind: SuppressionKind };

/** "https://www.Site.com/page" is the domain site.com; "<Jane@Acme.com>" is the address. Null when neither. */
export function parseDoNotContactValue(raw: string): DoNotContactValue | null {
  const text = raw
    .trim()
    .toLowerCase()
    .replace(/^mailto:/, '');
  if (text.includes('@')) {
    const email = cleanEmail(text);
    return email ? { value: email, kind: 'email' } : null;
  }
  const domain = cleanDomain(text);
  return domain ? { value: domain, kind: 'domain' } : null;
}

/** The business behind a line of an uploaded list: an address gives its domain, a website gives itself. */
export function businessOf(raw: string): string | null {
  const parsed = parseDoNotContactValue(raw);
  if (!parsed) return null;
  return parsed.kind === 'email' ? domainOf(parsed.value) : parsed.value;
}

export function domainOf(email: string): string {
  return email.split('@')[1] ?? '';
}

/** The part a "close match" search uses: the local part of an address, or the first label of a domain. */
export function stemOf(value: DoNotContactValue): string {
  return value.kind === 'email' ? (value.value.split('@')[0] ?? '') : (value.value.split('.')[0] ?? '');
}
