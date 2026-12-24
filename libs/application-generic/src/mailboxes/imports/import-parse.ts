import { z } from 'zod';
import { AppError } from '../../errors/error-codes.js';
import { MAX_IMPORT_ROWS } from './mailbox-import.schema.js';

export type ImportServer = { imapHost: string; imapPort: number; smtpHost: string; smtpPort: number };
export type ParsedRow = {
  line: number;
  address: string;
  password?: string;
  displayName?: string;
  signature?: string;
  server?: ImportServer;
};

const address = z.email();
// A CSV cell holds one line, so a signature's line breaks are written as the two characters \n.
const SIGNATURE_CELL_MAX = 2000;

/** A row that cannot be imported as it is, with the reason in plain words. */
export type ImportProblem = { line: number; address?: string; reason: string };
export type ParsedImport = { rows: ParsedRow[]; problems: ImportProblem[] };

/** The columns the example CSV has, in its order (docs/sending.md, Bulk import). */
export const IMPORT_COLUMNS = [
  'email',
  'password',
  'name',
  'signature',
  'imap_host',
  'imap_port',
  'smtp_host',
  'smtp_port',
] as const;

/**
 * Reads a CSV file of inboxes: a first row naming the columns (email and password are needed; name, signature and
 * the four server columns are optional, in any order), then one inbox per row. Every row is either ready or a problem
 * with its reason, so the customer sees what is wrong before anything is created. Only a file that cannot be read at
 * all (no header, no rows, too many rows) is refused as a whole.
 */
export function parseImportCsv(csv: string): ParsedImport {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
  const headerIndex = lines.findIndex((line) => line.trim());
  const headers = headerIndex >= 0 ? splitCells(lines[headerIndex] ?? '') : [];
  const columns = columnOrder(headers);
  if (columns.email < 0 || columns.password < 0) {
    throw new AppError(
      'VALIDATION_FAILED',
      'The first row must name the columns, with email and password among them. Download the example to start from.'
    );
  }

  const rows: ParsedRow[] = [];
  const problems: ImportProblem[] = [];
  const seen = new Set<string>();
  lines.forEach((text, index) => {
    if (index <= headerIndex || !text.trim()) return;
    const line = index + 1;
    const cells = splitCells(text);
    const email = cells[columns.email]?.toLowerCase() ?? '';
    const problem = rowProblem(cells, columns, email, seen);
    if (problem) {
      problems.push({ line, address: email || undefined, reason: problem });
      return;
    }
    seen.add(email);
    rows.push({
      line,
      address: email,
      password: cells[columns.password],
      displayName: cells[columns.name] || undefined,
      signature: signatureFrom(cells[columns.signature]),
      server: serverFrom(cells, columns),
    });
  });

  const total = rows.length + problems.length;
  if (total === 0) throw new AppError('VALIDATION_FAILED', 'This file has no inboxes under its first row.');
  if (total > MAX_IMPORT_ROWS) {
    throw new AppError('VALIDATION_FAILED', `Import up to ${MAX_IMPORT_ROWS} inboxes at a time.`);
  }
  return { rows, problems };
}

function rowProblem(cells: string[], columns: Columns, email: string, seen: Set<string>): string | undefined {
  if (!address.safeParse(email).success) return 'This is not an email address.';
  if (seen.has(email)) return 'This address is in the file twice; only the first is imported.';
  if (!cells[columns.password]) return 'There is no password.';
  const hosts = [cells[columns.imapHost], cells[columns.smtpHost]].filter(Boolean).length;
  if (hosts === 1) return 'Give both imap_host and smtp_host, or leave both empty.';
  for (const port of [cells[columns.imapPort], cells[columns.smtpPort]]) {
    if (port && !/^\d{1,5}$/.test(port)) return 'A port must be a number, such as 993 or 465.';
  }
  return undefined;
}

function splitCells(text: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (char === ',' || char === ';' || char === '\t') {
      cells.push(cell.trim());
      cell = '';
    } else cell += char;
  }
  cells.push(cell.trim());
  return cells;
}

type Columns = Record<
  'email' | 'password' | 'name' | 'signature' | 'imapHost' | 'imapPort' | 'smtpHost' | 'smtpPort',
  number
>;

function columnOrder(headers: string[]): Columns {
  const find = (pattern: RegExp) => headers.findIndex((cell) => pattern.test(cell));
  const appPassword = find(/app.?password/i);
  return {
    email: find(/^(e-?mail|address)$/i),
    password: appPassword >= 0 ? appPassword : find(/password/i),
    name: find(/^(display.?|sender.?|from.?)?name$/i),
    signature: find(/^(email.?)?signature$/i),
    imapHost: find(/imap.?(host|server)/i),
    imapPort: find(/imap.?port/i),
    smtpHost: find(/smtp.?(host|server)/i),
    smtpPort: find(/smtp.?port/i),
  };
}

// Both hosts or nothing: half a server setup cannot be tested, so the row falls back to recognising the provider.
function serverFrom(cells: string[], columns: Columns): ImportServer | undefined {
  const imapHost = cells[columns.imapHost];
  const smtpHost = cells[columns.smtpHost];
  if (!imapHost || !smtpHost) return undefined;
  return {
    imapHost,
    imapPort: Number(cells[columns.imapPort]) || 993,
    smtpHost,
    smtpPort: Number(cells[columns.smtpPort]) || 465,
  };
}

function signatureFrom(cell: string | undefined): string | undefined {
  const text = cell?.replace(/\\n/g, '\n').trim().slice(0, SIGNATURE_CELL_MAX);
  return text || undefined;
}
