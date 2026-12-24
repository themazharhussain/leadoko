import { type Fetch, stringField } from '../../sending/adapters/http-call.js';
import { headerLookup, READ_HEADER_NAMES, toInboundHeaders } from '../headers.js';
import { BOUNCE_SCAN_MAX_BYTES, EXCERPT_FETCH_MAX_BYTES, READ_PARALLEL_GETS } from '../limits.js';
import { gmailPlacement } from '../placement.js';
import { failWith, getIfReadable, getJson, getOk, objectsIn } from './http-read.js';
import type { FetchedMessage, MailReader, ReadContext, ReadPage } from './reader.js';

// Google whole company (docs/reading.md, Gmail API): history.list from the stored historyId finds what was added,
// then messages.get with format=metadata reads only the headers we ask for.

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
// messages.list returns at most this many ids per page.
const GMAIL_LIST_MAX_RESULTS = 500;

export type GmailReaderDeps = {
  // An access token acting as this address (the same delegated token sending uses).
  accessToken: (address: string) => Promise<string>;
  fetch: Fetch;
};

type Added = { ids: string[]; lastHistoryId?: string; truncated: boolean };

export function createGmailReader(deps: GmailReaderDeps): MailReader {
  return { read: (context) => readGmail(deps, context) };
}

async function* readGmail(deps: GmailReaderDeps, context: ReadContext): AsyncGenerator<ReadPage, void, undefined> {
  const token = await deps.accessToken(context.mailbox.address);
  const start = context.sync.gmailHistoryId;
  if (!start) {
    yield await firstReadPage(deps.fetch, token, context);
    return;
  }
  let pageToken: string | undefined;
  while (context.remaining() > 0) {
    const reply = await getJson(deps.fetch, historyUrl(start, pageToken), token);
    // Gmail keeps history for about a week; an older id is refused with 404 and reading starts again from now.
    if (reply.status === 404) {
      yield restartPage(await currentHistoryId(deps.fetch, token), 'marker_expired');
      return;
    }
    if (!reply.ok) failWith(reply);
    const added = addedMessages(reply.json, context.remaining());
    const messages = await readMetadata(deps.fetch, token, added.ids);
    const next = stringField(reply.json, 'nextPageToken');
    // A finished read stores Gmail's current id, so a quiet mailbox's marker never ages past the week Gmail keeps.
    const finished = !added.truncated && !next;
    const latest = finished ? stringField(reply.json, 'historyId') : undefined;
    yield page(deps.fetch, token, messages, latest ?? added.lastHistoryId ?? start);
    if (finished || added.truncated) return;
    pageToken = next;
  }
}

/**
 * The first read: inbox and spam mail since the mailbox was connected, newest first, up to what this run may read,
 * with the historyId taken before listing so mail arriving meanwhile is read next run instead of missed. One run's
 * worth only: Gmail cannot resume a search later, and the newest mail is what warm-up and replies still need.
 */
async function firstReadPage(fetcher: Fetch, token: string, context: ReadContext): Promise<ReadPage> {
  const historyId = await currentHistoryId(fetcher, token);
  const ids = await listSince(fetcher, token, context.firstReadSince, context.remaining());
  if (ids.length === 0) return restartPage(historyId, 'first_run');
  return page(fetcher, token, await readMetadata(fetcher, token, ids), historyId);
}

async function listSince(fetcher: Fetch, token: string, since: Date, limit: number): Promise<string[]> {
  if (limit < 1) return [];
  const seconds = Math.floor(since.getTime() / 1000);
  const query = new URLSearchParams({
    q: `after:${seconds} {in:inbox in:spam}`,
    includeSpamTrash: 'true',
    maxResults: String(Math.min(limit, GMAIL_LIST_MAX_RESULTS)),
  });
  const reply = await getOk(fetcher, `${GMAIL}/messages?${query}`, token);
  return objectsIn(reply, 'messages').flatMap((message) => stringField(message, 'id') ?? []);
}

/** Message ids added to the inbox or spam, in history order, stopping at a whole record once `limit` is reached. */
export function addedMessages(reply: Record<string, unknown>, limit: number): Added {
  const ids: string[] = [];
  let lastHistoryId: string | undefined;
  for (const record of objectsIn(reply, 'history')) {
    const added = objectsIn(record, 'messagesAdded')
      .map((entry) => entry.message as { id?: string; labelIds?: string[] } | undefined)
      .filter((message) => message?.id && (!message.labelIds || gmailPlacement(message.labelIds) !== null))
      .map((message) => message?.id as string);
    if (ids.length + added.length > limit && ids.length > 0) return { ids, lastHistoryId, truncated: true };
    ids.push(...added.filter((id) => !ids.includes(id)));
    lastHistoryId = stringField(record, 'id') ?? lastHistoryId;
  }
  return { ids, lastHistoryId, truncated: false };
}

function historyUrl(start: string, pageToken?: string): string {
  const query = new URLSearchParams({ startHistoryId: start, historyTypes: 'messageAdded', maxResults: '100' });
  if (pageToken) query.set('pageToken', pageToken);
  return `${GMAIL}/history?${query}`;
}

async function currentHistoryId(fetcher: Fetch, token: string): Promise<string> {
  const profile = await getOk(fetcher, `${GMAIL}/profile`, token);
  const historyId = stringField(profile, 'historyId');
  if (!historyId) throw new Error('Gmail profile has no historyId');
  return historyId;
}

async function readMetadata(fetcher: Fetch, token: string, ids: string[]): Promise<FetchedMessage[]> {
  const query = new URLSearchParams({ format: 'metadata' });
  for (const name of READ_HEADER_NAMES) query.append('metadataHeaders', name);
  const messages: FetchedMessage[] = [];
  for (let at = 0; at < ids.length; at += READ_PARALLEL_GETS) {
    const batch = ids.slice(at, at + READ_PARALLEL_GETS);
    const replies = await Promise.all(
      batch.map((id) => getIfReadable(fetcher, `${GMAIL}/messages/${encodeURIComponent(id)}?${query}`, token))
    );
    for (const reply of replies) {
      const message = reply ? toFetched(reply) : undefined;
      if (message) messages.push(message);
    }
  }
  return messages;
}

function toFetched(reply: Record<string, unknown>): FetchedMessage | undefined {
  const id = stringField(reply, 'id');
  const labels = Array.isArray(reply.labelIds) ? reply.labelIds.filter((label) => typeof label === 'string') : [];
  const placement = gmailPlacement(labels);
  if (!id || !placement) return undefined;
  const payload = (reply.payload ?? {}) as Record<string, unknown>;
  const internalDate = Number(stringField(reply, 'internalDate'));
  return {
    providerMessageId: id,
    placement,
    headers: toInboundHeaders(headerLookup(objectsIn(payload, 'headers') as { name?: string; value?: string }[])),
    receivedAt: Number.isFinite(internalDate) && internalDate > 0 ? new Date(internalDate) : new Date(),
    threadId: stringField(reply, 'threadId'),
    sizeBytes: typeof reply.sizeEstimate === 'number' ? reply.sizeEstimate : undefined,
  };
}

function restartPage(historyId: string, restarted: ReadPage['restarted']): ReadPage {
  return { messages: [], marker: { gmailHistoryId: historyId }, restarted, ...nothingToFetch };
}

function page(fetcher: Fetch, token: string, messages: FetchedMessage[], historyId: string): ReadPage {
  return {
    messages,
    marker: { gmailHistoryId: historyId },
    async bounceText(message) {
      // A bounce of one of our plain emails is small; a large one is not read at all rather than downloaded.
      if ((message.sizeBytes ?? Number.POSITIVE_INFINITY) > BOUNCE_SCAN_MAX_BYTES) return undefined;
      const raw = await getIfReadable(fetcher, messageUrl(message, 'raw'), token);
      const bytes = Buffer.from(stringField(raw ?? {}, 'raw') ?? '', 'base64url');
      return bytes.subarray(0, BOUNCE_SCAN_MAX_BYTES).toString('utf8');
    },
    async replyText(message) {
      const full = await getIfReadable(fetcher, messageUrl(message, 'full'), token);
      return full ? plainText(full.payload) : undefined;
    },
  };
}

const nothingToFetch = { bounceText: async () => undefined, replyText: async () => undefined };

function messageUrl(message: FetchedMessage, format: 'raw' | 'full'): string {
  return `${GMAIL}/messages/${encodeURIComponent(message.providerMessageId)}?format=${format}`;
}

// The first text/plain part, depth first, the way mail clients pick the text to show.
function plainText(part: unknown): string | undefined {
  if (!part || typeof part !== 'object') return undefined;
  const { mimeType, body, parts } = part as { mimeType?: string; body?: { data?: string }; parts?: unknown[] };
  if (mimeType === 'text/plain' && body?.data) {
    return Buffer.from(body.data, 'base64url').subarray(0, EXCERPT_FETCH_MAX_BYTES).toString('utf8');
  }
  for (const child of parts ?? []) {
    const text = plainText(child);
    if (text) return text;
  }
  return undefined;
}
