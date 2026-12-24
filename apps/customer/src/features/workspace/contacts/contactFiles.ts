import { formatNumber } from '@leadoko/ui/utils/format';
import type { ContactImportResult } from '../data/types';

// Reading a dropped or pasted list in Add contacts, in the browser, before anything is sent: what a file holds, so an
// empty or wrong file is caught at once and a do not contact upload can say what it will block.

// The columns the campaign import reads (backend libs/leads/csv-import.ts). Email is the only one it needs.
// Example domains (RFC 2606), never a real business: a sample uploaded unchanged adds nobody (the server leaves them out).
export const SAMPLE_CSV = [
  'Email,First name,Last name,Job title,Company,Website',
  'jane@example.co.uk,Jane,Smith,Head of Operations,Example Ltd,example.co.uk',
  'tom@example.com,Tom,Reid,Owner,Example & Co,example.com',
].join('\n');

// A do not contact list needs only an email address or a website per row; either column is enough.
export const DO_NOT_CONTACT_SAMPLE_CSV = ['Email,Website', 'jane@example.co.uk,', ',example.com'].join('\n');

// The most entries one upload takes (backend CSV_MAX_ROWS).
export const MAX_ENTRIES = 5000;
// Under the api's limit for one request; a sheet of 5,000 people fits easily.
export const MAX_FILE_CHARS = 900_000;

// The header names the import reads as the email column (backend libs/leads/csv-import.ts, HEADERS.email).
const EMAIL_HEADERS = ['email', 'emailaddress', 'e-mail', 'mail'];

/**
 * The email accounts file (Email accounts, Import) has a password column. Dropped here by mistake it would add the
 * customer's own inboxes, and send their passwords along, so it is refused before anything leaves the browser.
 */
export function isEmailAccountsFile(csv: string): boolean {
  const header = csv.split(/\r?\n/, 1)[0] ?? '';
  return header.split(/[,;\t]/).some((cell) => cell.trim().replace(/^"|"$/g, '').toLowerCase() === 'password');
}

/** Every email address and website in the text, from any column; everything else is left out. */
export function splitLines(text: string): string[] {
  return text
    .split(/\n|,|;/)
    .map((line) => line.trim())
    .filter((line) => /@|\./.test(line));
}

/**
 * Whether the first row names an Email column, comma separated as the import reads it. Anything else (no header, or
 * semicolons from some versions of Excel) is read the simple way: every email address in the file, names left out.
 */
export function hasEmailHeader(csv: string): boolean {
  const header = csv.split(/\r?\n/, 1)[0] ?? '';
  return header
    .split(',')
    .some((cell) => EMAIL_HEADERS.includes(cell.trim().replace(/^"|"$/g, '').toLowerCase().replace(/[\s_]/g, '')));
}

/** The people a file would add to a campaign: rows under the header with an address, or every address in it. */
export function peopleIn(csv: string): number {
  if (!hasEmailHeader(csv)) return splitLines(csv).filter((line) => line.includes('@')).length;
  return csv
    .split(/\r?\n/)
    .slice(1)
    .filter((row) => row.includes('@')).length;
}

/** The businesses a do not contact upload blocks: each address's website, and each website, once. */
export function businessesIn(lines: string[]): string[] {
  const businesses = lines.map((line) => {
    const value = line.toLowerCase().replace(/^"|"$/g, '');
    const site = value.includes('@') ? (value.split('@')[1] ?? '') : value;
    return site
      .replace(/^[a-z]+:\/\//, '')
      .replace(/^www\./, '')
      .split(/[/?#:]/)[0];
  });
  return [
    ...new Set(businesses.filter((site): site is string => Boolean(site && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(site)))),
  ];
}

/** What happened, in words, only promising emails when someone was actually added. */
export function resultWords(
  kind: 'email' | 'do-not-contact',
  result: ContactImportResult,
  list: string,
  campaign: string
) {
  const notUsed = result.invalid
    ? ` ${formatNumber(result.invalid)} ${result.invalid === 1 ? 'row was' : 'rows were'} not an email address${kind === 'do-not-contact' ? ' or a website' : ''}, so ${result.invalid === 1 ? 'it was' : 'they were'} left out.`
    : '';
  if (kind === 'do-not-contact') {
    if (!result.added) return `No new businesses were added to “${list}”.${notUsed}`;
    return `They’re in your list “${list}”. We won’t email anyone at these businesses from any campaign, starting now.${notUsed}`;
  }
  if (!result.added)
    return `Nobody new was added to “${campaign}”.${notUsed} Check the file has an Email column, or download the sample.`;
  return `They’ll get the first email in “${campaign}” from tomorrow morning. Anyone on your do not contact list is left out.${notUsed}`;
}

/** A dropped file checked in the browser: what it holds, or why it can't be used, before anything is sent. */
export function checkDroppedFile(
  kind: 'email' | 'do-not-contact',
  csv: string
): { found: number; error?: undefined } | { found?: undefined; error: string } {
  if (isEmailAccountsFile(csv)) {
    return {
      error: 'This looks like your email accounts file: it has a password column. Add those under Email accounts.',
    };
  }
  if (csv.length > MAX_FILE_CHARS || (kind === 'do-not-contact' && splitLines(csv).length > MAX_ENTRIES)) {
    return { error: 'That file is too big. Split it into lists of up to 5,000 people.' };
  }
  const found = kind === 'do-not-contact' ? businessesIn(splitLines(csv)).length : peopleIn(csv);
  if (found) return { found };
  return {
    error:
      kind === 'do-not-contact'
        ? 'We couldn’t find any email addresses or websites in this file. Download the sample to see the layout.'
        : 'We couldn’t find any email addresses in this file. Download the sample to see the layout.',
  };
}
