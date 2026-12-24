import { BOUNCE_SCAN_MAX_IDS, EXCERPT_MAX_CHARS } from './limits.js';

// The only body text we ever keep: a short excerpt of a reply, for the person who answers it (docs/sending.md).

// Where a mail client starts quoting the email being answered. Our own email is already stored; the quote is not.
const QUOTE_STARTS = [/^On .{1,200}wrote:\s*$/i, /^-{2,}\s*Original Message\s*-{2,}/i, /^From: .+$/i, /^_{10,}$/];

/** The reply's own words: quoted lines and everything after the quote marker dropped, one paragraph, bounded. */
export function makeExcerpt(text: string): string | undefined {
  const lines: string[] = [];
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    if (QUOTE_STARTS.some((pattern) => pattern.test(line.trim()))) break;
    if (line.trimStart().startsWith('>')) continue;
    lines.push(line);
  }
  const cleaned = Array.from(lines.join(' '), (char) => (isControl(char) ? ' ' : char))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, EXCERPT_MAX_CHARS) : undefined;
}

/** The Message-IDs quoted in the start of a bounce, where the report names the email that failed. */
export function idsInBounce(text: string): string[] {
  const ids = text.match(/<[^<>\s]+@[^<>\s]+>/g) ?? [];
  return [...new Set(ids)].slice(0, BOUNCE_SCAN_MAX_IDS);
}

function isControl(char: string): boolean {
  const code = char.charCodeAt(0);
  return code < 0x20 || code === 0x7f;
}
