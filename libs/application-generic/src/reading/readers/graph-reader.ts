import { type GraphTokens, graphAccessFor } from '../../sending/adapters/graph-tokens.js';
import { type Fetch, stringField } from '../../sending/adapters/http-call.js';
import { headerLookup, toInboundHeaders } from '../headers.js';
import { BOUNCE_SCAN_MAX_BYTES, READ_PAGE_SIZE, READ_PARALLEL_GETS } from '../limits.js';
import { GRAPH_FOLDERS, type GraphFolder, graphPlacement } from '../placement.js';
import { isGraphResync } from '../sync-marker.js';
import { failWith, getCappedText, getIfReadable, getJson, objectsIn } from './http-read.js';
import type { FetchedMessage, MailReader, MarkerPatch, ReadContext, ReadPage } from './reader.js';

// Microsoft one mailbox (/me) and whole company (/users/{address}) (docs/reading.md, Microsoft Graph): a delta query
// per folder returns only what changed since its stored link; each new message's headers are then read on their own.

// Only what placement and the first screening need. internetMessageHeaders is asked for per message, never in bulk.
const DELTA_SELECT = 'id,receivedDateTime,inferenceClassification,conversationId,internetMessageId,from,subject';
const LINK_FIELD: Record<GraphFolder, 'graphInboxLink' | 'graphJunkLink'> = {
  inbox: 'graphInboxLink',
  junkemail: 'graphJunkLink',
};
// Following a fresh delta from now to its first deltaLink skips past nothing new, so a few pages do.
const START_MAX_PAGES = 10;

// Immutable ids stay the same when a message moves folder, so the stored id still finds it (as in sending).
const preferHeaders = (pageSize: number) => ({ prefer: `IdType="ImmutableId", odata.maxpagesize=${pageSize}` });

export type GraphReaderDeps = { tokens: GraphTokens; fetch: Fetch; now?: () => Date };

type FolderRead = { deps: GraphReaderDeps; token: string; base: string; folder: GraphFolder; context: ReadContext };

export function createGraphReader(deps: GraphReaderDeps): MailReader {
  return { read: (context) => readGraph(deps, context) };
}

async function* readGraph(deps: GraphReaderDeps, context: ReadContext): AsyncGenerator<ReadPage, void, undefined> {
  const { token, base } = await graphAccessFor(context, deps.tokens);
  for (const folder of GRAPH_FOLDERS) {
    if (context.remaining() <= 0) return;
    yield* readFolder({ deps, token, base, folder, context });
  }
}

async function* readFolder(read: FolderRead): AsyncGenerator<ReadPage, void, undefined> {
  const field = LINK_FIELD[read.folder];
  // A first read is an ordinary delta round over mail since the mailbox was connected, stored page by page.
  let link = read.context.sync[field] ?? deltaSince(read, read.context.firstReadSince);
  while (read.context.remaining() > 0) {
    const pageSize = Math.min(READ_PAGE_SIZE, read.context.remaining());
    const reply = await getJson(read.deps.fetch, link, read.token, preferHeaders(pageSize));
    if (isGraphResync(reply.status, reply.text)) {
      yield restartPage({ [field]: await startDelta(read) }, 'marker_expired');
      return;
    }
    if (!reply.ok) failWith(reply);
    const next = stringField(reply.json, '@odata.nextLink');
    const messages = await readHeaders(read, newMessages(reply.json, read.context.mailbox.address));
    // A nextLink resumes this same round, so a run that stops here picks up exactly where it left off.
    yield page(read, messages, { [field]: next ?? stringField(reply.json, '@odata.deltaLink') ?? link });
    if (!next) return;
    link = next;
  }
}

/** A delta filtered to mail received from now on, followed to its deltaLink: a dropped marker reads nothing older. */
async function startDelta(read: FolderRead): Promise<string> {
  let link = deltaSince(read, read.deps.now?.() ?? new Date());
  for (let page = 0; page < START_MAX_PAGES; page += 1) {
    const reply = await getJson(read.deps.fetch, link, read.token, preferHeaders(READ_PAGE_SIZE));
    if (!reply.ok) failWith(reply);
    const delta = stringField(reply.json, '@odata.deltaLink');
    if (delta) return delta;
    link = stringField(reply.json, '@odata.nextLink') ?? link;
  }
  return link;
}

function deltaSince(read: FolderRead, since: Date): string {
  const query = new URLSearchParams({ $select: DELTA_SELECT, $filter: `receivedDateTime ge ${since.toISOString()}` });
  return `${read.base}/mailFolders/${read.folder}/messages/delta?${query}`;
}

// Deleted entries and our own sent copies need nothing more; the rest are new or changed messages.
function newMessages(reply: Record<string, unknown>, ownAddress: string): Record<string, unknown>[] {
  return objectsIn(reply, 'value').filter((item) => {
    if ('@removed' in item || !stringField(item, 'id')) return false;
    const from = (item.from as { emailAddress?: { address?: string } } | undefined)?.emailAddress?.address;
    return from?.toLowerCase() !== ownAddress.toLowerCase();
  });
}

async function readHeaders(read: FolderRead, items: Record<string, unknown>[]): Promise<FetchedMessage[]> {
  const messages: FetchedMessage[] = [];
  for (let at = 0; at < items.length; at += READ_PARALLEL_GETS) {
    const batch = items.slice(at, at + READ_PARALLEL_GETS);
    const fetched = await Promise.all(batch.map((item) => readOne(read, item)));
    for (const message of fetched) if (message) messages.push(message);
  }
  return messages;
}

async function readOne(read: FolderRead, item: Record<string, unknown>): Promise<FetchedMessage | undefined> {
  const id = stringField(item, 'id') as string;
  const url = `${read.base}/messages/${encodeURIComponent(id)}?$select=internetMessageHeaders`;
  const reply = await getIfReadable(read.deps.fetch, url, read.token, preferHeaders(1));
  if (!reply) return undefined;
  const transport = headerLookup(objectsIn(reply, 'internetMessageHeaders') as { name?: string; value?: string }[]);
  // A message from inside the same organisation may carry no transport headers; Graph's own fields fill the gaps.
  const own: Record<string, string | undefined> = {
    'message-id': stringField(item, 'internetMessageId'),
    from: (item.from as { emailAddress?: { address?: string } } | undefined)?.emailAddress?.address,
    subject: stringField(item, 'subject'),
  };
  const received = new Date(stringField(item, 'receivedDateTime') ?? '');
  return {
    providerMessageId: id,
    placement: graphPlacement(read.folder, stringField(item, 'inferenceClassification')),
    headers: toInboundHeaders((name) => transport(name) ?? own[name.toLowerCase()]),
    receivedAt: Number.isNaN(received.getTime()) ? new Date() : received,
    threadId: stringField(item, 'conversationId'),
  };
}

function restartPage(marker: MarkerPatch, restarted: ReadPage['restarted']): ReadPage {
  return {
    messages: [],
    marker,
    restarted,
    bounceText: async () => undefined,
    replyText: async () => undefined,
  };
}

function page(read: FolderRead, messages: FetchedMessage[], marker: MarkerPatch): ReadPage {
  const messageUrl = (message: FetchedMessage) =>
    `${read.base}/messages/${encodeURIComponent(message.providerMessageId)}`;
  return {
    messages,
    marker,
    bounceText: (message) =>
      getCappedText(read.deps.fetch, `${messageUrl(message)}/$value`, read.token, BOUNCE_SCAN_MAX_BYTES),
    async replyText(message) {
      // bodyPreview is Graph's own plain-text start of the body, so no body is downloaded at all.
      const reply = await getIfReadable(read.deps.fetch, `${messageUrl(message)}?$select=bodyPreview`, read.token);
      return reply ? stringField(reply, 'bodyPreview') : undefined;
    },
  };
}
