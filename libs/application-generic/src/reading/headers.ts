import { EXTRA_HEADER_NAMES } from '../sending/outbound-email.js';

// The few headers that decide whether a message is ours (docs/reading.md, What is ours). Every reader asks the
// provider for exactly these and nothing else, so the rest of a customer's message never reaches us.

export const REF_CODE_HEADER = EXTRA_HEADER_NAMES[0];

export const READ_HEADER_NAMES = [
  'Message-ID',
  'In-Reply-To',
  'References',
  'From',
  'Subject',
  'Date',
  'Content-Type',
  'Return-Path',
  'Auto-Submitted',
  'X-Autoreply',
  'X-Autorespond',
  'X-Autoreply-From',
  'X-Mail-Autoreply',
  'Precedence',
  REF_CODE_HEADER,
] as const;

// A bounce or a long thread quotes a handful of ids; anything beyond this is not a header we can trust.
const MAX_IDS_PER_HEADER = 50;
const MAX_HEADER_CHARS = 4000;

/** The headers a reader found, normalised the same way for every provider. */
export type InboundHeaders = {
  messageId?: string;
  inReplyTo: string[];
  references: string[];
  // The sender's address only, lower case. The display name is never kept.
  from?: string;
  subject?: string;
  contentType?: string;
  returnPath?: string;
  autoSubmitted?: string;
  xAutoreply?: string;
  xAutorespond?: string;
  xAutoreplyFrom?: string;
  xMailAutoreply?: string;
  precedence?: string;
  refCode?: string;
};

/** Builds InboundHeaders from any lookup by header name (case-insensitive on the caller's side). */
export function toInboundHeaders(get: (name: string) => string | undefined): InboundHeaders {
  const value = (name: string) => clean(get(name));
  return {
    messageId: messageIdsIn(value('Message-ID'))[0],
    inReplyTo: messageIdsIn(value('In-Reply-To')),
    references: messageIdsIn(value('References')),
    from: addressIn(value('From')),
    subject: value('Subject'),
    contentType: value('Content-Type')?.toLowerCase(),
    returnPath: value('Return-Path'),
    autoSubmitted: value('Auto-Submitted')?.toLowerCase(),
    xAutoreply: value('X-Autoreply'),
    xAutorespond: value('X-Autorespond'),
    xAutoreplyFrom: value('X-Autoreply-From'),
    xMailAutoreply: value('X-Mail-Autoreply'),
    precedence: value('Precedence')?.toLowerCase(),
    refCode: value(REF_CODE_HEADER),
  };
}

/** A lookup over name/value pairs, the shape Gmail and Graph both return. The first value of a name wins. */
export function headerLookup(pairs: { name?: string; value?: string }[]): (name: string) => string | undefined {
  const byName = new Map<string, string>();
  for (const pair of pairs) {
    const name = pair.name?.toLowerCase();
    if (name && pair.value !== undefined && !byName.has(name)) byName.set(name, pair.value);
  }
  return (name) => byName.get(name.toLowerCase());
}

/** Parses a raw header block (IMAP BODY[HEADER.FIELDS]): folded lines joined, names lower-cased. */
export function parseHeaderBlock(block: string): (name: string) => string | undefined {
  const pairs: { name: string; value: string }[] = [];
  for (const line of block.replace(/\r\n/g, '\n').split('\n')) {
    const last = pairs.at(-1);
    if (/^[ \t]/.test(line) && last) {
      last.value += ` ${line.trim()}`;
      continue;
    }
    const colon = line.indexOf(':');
    if (colon > 0) pairs.push({ name: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() });
  }
  return headerLookup(pairs);
}

/** Every <id@domain> in a header value, in order, bounded. */
export function messageIdsIn(value: string | undefined): string[] {
  if (!value) return [];
  const ids = value.match(/<[^<>\s]+@[^<>\s]+>/g) ?? [];
  return ids.slice(0, MAX_IDS_PER_HEADER);
}

/** The bare address in "Name <a@b>" or "a@b", lower case. */
export function addressIn(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const bracketed = /<([^<>\s]+@[^<>\s]+)>/.exec(value)?.[1];
  const bare = /([^\s<>"']+@[^\s<>"']+)/.exec(value)?.[1];
  return (bracketed ?? bare)?.toLowerCase();
}

function clean(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.replace(/[\r\n]+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, MAX_HEADER_CHARS) : undefined;
}
