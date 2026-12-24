import { normalizeDisplayName } from '../text/display-name.js';
import { LEAD_COMPANY_MAX, LEAD_NAME_MAX, LEAD_TITLE_MAX } from './lead-add-job.js';

// A customer's CSV of people, read safely (no library: the format we accept is small) and turned into rows the lead
// service adds like any other. Pure, so every edge is tested without a request.

// A list of a few thousand people is a big campaign; anything larger is split by the customer.
export const CSV_MAX_CHARS = 2_000_000;
export const CSV_MAX_ROWS = 5000;

export type CsvLead = {
  email: string;
  firstName?: string;
  lastName?: string;
  title?: string;
  companyName?: string;
  companyDomain: string;
};

export type CsvParse = {
  leads: CsvLead[];
  // Rows without a usable address or domain, and rows past CSV_MAX_ROWS.
  invalid: number;
};

// Header names accepted for each field, lowercased with spaces and underscores removed.
const HEADERS: Record<keyof CsvLead, string[]> = {
  email: ['email', 'emailaddress', 'e-mail', 'mail'],
  firstName: ['firstname', 'first', 'forename', 'givenname'],
  lastName: ['lastname', 'last', 'surname', 'familyname'],
  title: ['title', 'jobtitle', 'role', 'position'],
  companyName: ['company', 'companyname', 'organisation', 'organization', 'business'],
  companyDomain: ['domain', 'companydomain', 'website', 'site', 'url'],
};

const EMAIL = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[^\s@<>()[\],;:"]{2,}$/;
const DOMAIN = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/** Rows of leads from CSV text. Throws nothing: a bad row is counted, never fatal. */
export function parseLeadsCsv(text: string): CsvParse {
  const rows = parseCsv(text.slice(0, CSV_MAX_CHARS));
  const header = rows.shift()?.map(headerKey) ?? [];
  const column = (field: keyof CsvLead) => header.findIndex((name) => HEADERS[field].includes(name));
  const at = { email: column('email'), firstName: column('firstName'), lastName: column('lastName') };
  const columns = {
    ...at,
    title: column('title'),
    companyName: column('companyName'),
    companyDomain: column('companyDomain'),
  };
  if (columns.email < 0) return { leads: [], invalid: rows.length };

  const result: CsvParse = { leads: [], invalid: 0 };
  for (const row of rows) {
    if (row.every((cell) => !cell.trim())) continue;
    const lead = result.leads.length < CSV_MAX_ROWS ? leadFromRow(row, columns) : null;
    if (lead) result.leads.push(lead);
    else result.invalid += 1;
  }
  return result;
}

/** "acme.com" from "https://www.acme.com/about", "ACME.COM" or an address's domain; null when nothing usable. */
export function cleanDomain(raw: string): string | null {
  let value = raw.trim().toLowerCase();
  value = value.replace(/^[a-z]+:\/\//, '').replace(/^www\./, '');
  value = value.split(/[/?#:]/)[0] ?? '';
  // "acme.com." and "@acme.com" both appear in exports.
  value = value.replace(/^@/, '').replace(/\.$/, '');
  return DOMAIN.test(value) ? value : null;
}

// Domains that stand for "your address here" in samples and templates, and the names kept for examples and tests
// (RFC 2606). An address at one of them is never a real person.
const PLACEHOLDER_DOMAIN =
  /^(?:example|your-?(?:company|domain|business|site|website))\.[a-z.]+$|\.(?:example|test|invalid|localhost)$/;

export function isPlaceholderDomain(domain: string): boolean {
  return PLACEHOLDER_DOMAIN.test(domain.toLowerCase());
}

export function cleanEmail(raw: string): string | null {
  const value = raw.trim().toLowerCase().replace(/^<|>$/g, '');
  return EMAIL.test(value) && value.length <= 320 ? value : null;
}

function leadFromRow(row: string[], columns: Record<keyof CsvLead, number>): CsvLead | null {
  const cell = (index: number) => (index >= 0 ? (row[index] ?? '') : '');
  const email = cleanEmail(cell(columns.email));
  // A sample's or a template's address (you@yourcompany.com) is never a person to email.
  if (!email || isPlaceholderDomain(email.split('@')[1] ?? '')) return null;
  const companyDomain = cleanDomain(cell(columns.companyDomain)) ?? cleanDomain(email.split('@')[1] ?? '');
  if (!companyDomain) return null;
  return {
    email,
    companyDomain,
    firstName: cleanText(cell(columns.firstName), LEAD_NAME_MAX),
    lastName: cleanText(cell(columns.lastName), LEAD_NAME_MAX),
    title: cleanText(cell(columns.title), LEAD_TITLE_MAX),
    companyName: cleanText(cell(columns.companyName), LEAD_COMPANY_MAX),
  };
}

/** A name, title or company the way it may appear in an email: no links, markup or invisible characters. */
export function cleanText(raw: string, max: number): string | undefined {
  const cleaned = normalizeDisplayName(raw.slice(0, max), 'reason');
  return cleaned ? cleaned.slice(0, max) : undefined;
}

function headerKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/^﻿/, '')
    .replace(/[\s_]+/g, '');
}

/** RFC 4180 cells: quoted fields may hold commas, newlines and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
