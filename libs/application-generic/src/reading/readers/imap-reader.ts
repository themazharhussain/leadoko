import { PRESETS, type Server } from '../../mailboxes/imap/mail-servers.js';
import type { Lookup } from '../../mailboxes/imap/public-host.js';
import type { MailboxSecret } from '../../mailboxes/mailbox-secret.js';
import type { SendingMailbox } from '../../sending/adapters/adapter.js';
import { checkedServerAddress } from '../../sending/adapters/smtp-adapter.js';
import { SendFailure } from '../../sending/send-errors.js';
import { parseHeaderBlock, READ_HEADER_NAMES, toInboundHeaders } from '../headers.js';
import { BOUNCE_SCAN_MAX_BYTES, EXCERPT_FETCH_MAX_BYTES, READ_PAGE_SIZE } from '../limits.js';
import { findJunkFolder, type InboundPlacement } from '../placement.js';
import {
  type ImapFolderState,
  imapFirstReadMarker,
  imapMarkerAfter,
  imapSearchDay,
  planImapFolder,
} from '../sync-marker.js';
import type { ImapHeaderFetch, ImapSession, OpenImapSession } from './imap-session.js';
import type { FetchedMessage, MailReader, ReadContext, ReadPage } from './reader.js';

// Google app password and every other IMAP server (docs/sending.md, IMAP): INBOX and the junk folder, each with its
// own UIDVALIDITY + UIDNEXT marker. Gmail's tabs are not visible over IMAP, so everything in INBOX is "inbox".

export type ImapReaderDeps = { openSession: OpenImapSession; lookup?: Lookup };

type Folder = { path: string; placement: InboundPlacement; field: 'imapInbox' | 'imapJunk' };

export function createImapReader(deps: ImapReaderDeps): MailReader {
  return { read: (context) => readImap(deps, context) };
}

async function* readImap(deps: ImapReaderDeps, context: ReadContext): AsyncGenerator<ReadPage, void, undefined> {
  const login = imapLoginFor(context.mailbox, context.openSecret());
  const address = await checkedServerAddress(login.server.host, deps.lookup);
  const session = await deps.openSession({ ...login.server, address, user: login.user, pass: login.pass });
  try {
    const folders: Folder[] = [{ path: 'INBOX', placement: 'inbox', field: 'imapInbox' }];
    // A server with no junk folder we can find is read for its inbox only; it never fails the mailbox.
    const junk = findJunkFolder(await session.listFolders());
    if (junk) folders.push({ path: junk, placement: 'spam', field: 'imapJunk' });
    for (const folder of folders) {
      if (context.remaining() <= 0) return;
      yield* readFolder(session, folder, context);
    }
  } finally {
    await session.close();
  }
}

async function* readFolder(session: ImapSession, folder: Folder, context: ReadContext) {
  const state = { path: folder.path, ...(await session.openFolder(folder.path)) };
  const firstRead = context.sync[folder.field] ? undefined : await firstReadMarker(session, state, context);
  let stored = context.sync[folder.field] ?? firstRead;
  // A first read the run has no room for still stores where it starts, so the next run reads from there.
  if (firstRead && context.remaining() <= 0) {
    yield page(session, [], { [folder.field]: firstRead });
    return;
  }
  while (true) {
    const plan = planImapFolder(stored, state, Math.min(READ_PAGE_SIZE, context.remaining()));
    if (plan.action === 'none') return;
    if (plan.action !== 'read') {
      const restarted = plan.action === 'start' ? 'first_run' : plan.reason;
      yield { messages: [], marker: { [folder.field]: plan.marker }, restarted, ...nothingToFetch } as ReadPage;
      return;
    }
    const fetched = await fetchRange(session, plan.firstUid, plan.lastUid);
    // Some servers answer a range past the last message with the last message itself; only the asked-for UIDs count.
    const inRange = fetched.filter((message) => message.uid >= plan.firstUid && message.uid <= plan.lastUid);
    const messages = inRange
      .map((message) => toFetched(message, folder, state.uidValidity))
      // SEARCH SINCE matches whole days, so a first read drops what arrived before the mailbox was connected.
      .filter((message) => !firstRead || message.receivedAt >= context.firstReadSince);
    const marker = imapMarkerAfter(stored ?? { ...state, uidNext: plan.firstUid }, plan.lastUid);
    yield page(session, messages, { [folder.field]: marker });
    stored = marker;
    if (plan.done) return;
  }
}

/**
 * Where a folder with no marker starts: the first UID that arrived since the mailbox was connected, or undefined to
 * start from now. Plain UID SEARCH SINCE, which every server has (CLAUDE.md, Mail Servers Are Dialects).
 */
async function firstReadMarker(session: ImapSession, state: ImapFolderState, context: ReadContext) {
  const found = await session.searchSince(imapSearchDay(context.firstReadSince));
  // A server that refuses the search starts from now, as if nothing had arrived; it never fails the mailbox.
  return found ? imapFirstReadMarker(state, found) : undefined;
}

/**
 * The headers of a UID range. A server that chokes on one message fails the whole FETCH, so the range is then
 * fetched one UID at a time and only the unreadable message is lost (CLAUDE.md, Mail Servers Are Dialects).
 */
async function fetchRange(session: ImapSession, firstUid: number, lastUid: number): Promise<ImapHeaderFetch[]> {
  try {
    return await session.fetchHeaders(firstUid, lastUid, READ_HEADER_NAMES);
  } catch (error) {
    if (error instanceof SendFailure && error.kind === 'auth_failed') throw error;
    const readable: ImapHeaderFetch[] = [];
    for (let uid = firstUid; uid <= lastUid; uid += 1) {
      readable.push(...(await session.fetchHeaders(uid, uid, READ_HEADER_NAMES).catch(() => [])));
    }
    // Nothing readable at all means the connection or the folder failed, not one message: retry the run.
    if (readable.length === 0) throw error;
    return readable;
  }
}

/** Where to log in to read: Gmail app passwords always use imap.gmail.com, others their stored settings. */
export function imapLoginFor(mailbox: SendingMailbox, secret: MailboxSecret) {
  if (mailbox.auth === 'app_password') {
    if (secret.kind !== 'app_password') throw new SendFailure('rejected', 'Mailbox login is not an app password');
    return { server: PRESETS.gmail.imap, user: mailbox.address, pass: secret.password };
  }
  const settings = mailbox.server;
  if (!settings) throw new SendFailure('rejected', 'Mailbox has no IMAP settings');
  if (secret.kind !== 'server_password') throw new SendFailure('rejected', 'Mailbox login is not a server password');
  const server: Server = { host: settings.imapHost, port: settings.imapPort, security: settings.imapSecurity };
  return { server, user: settings.username, pass: secret.imapPassword };
}

/** A fetched message in the shared shape. The decoded subject and ids come from ENVELOPE, the rest from headers. */
export function toFetched(message: ImapHeaderFetch, folder: Folder, uidValidity: string): FetchedMessage {
  const raw = parseHeaderBlock(message.headers?.toString('utf8') ?? '');
  const envelope = message.envelope ?? {};
  const fromEnvelope: Record<string, string | undefined> = {
    subject: envelope.subject,
    'message-id': envelope.messageId,
    'in-reply-to': envelope.inReplyTo,
    from: envelope.from?.[0]?.address,
  };
  const headers = toInboundHeaders((name) => fromEnvelope[name.toLowerCase()] ?? raw(name));
  const received = message.internalDate ? new Date(message.internalDate) : new Date();
  return {
    // The id that survives a move between folders, so a message moved between folders is not stored twice.
    providerMessageId: message.emailId
      ? `imap:${message.emailId}`
      : headers.messageId
        ? `mid:${headers.messageId}`
        : `uid:${folder.path}:${uidValidity}:${message.uid}`,
    placement: folder.placement,
    headers,
    receivedAt: Number.isNaN(received.getTime()) ? new Date() : received,
    threadId: message.threadId,
    imap: { folder: folder.path, uid: message.uid },
  };
}

const nothingToFetch = { bounceText: async () => undefined, replyText: async () => undefined };

function page(session: ImapSession, messages: FetchedMessage[], marker: ReadPage['marker']): ReadPage {
  return {
    messages,
    marker,
    // The folder is still open, so the UID still points at this message.
    bounceText: (message) =>
      message.imap ? session.fetchStart(message.imap.uid, BOUNCE_SCAN_MAX_BYTES) : Promise.resolve(undefined),
    replyText: (message) =>
      message.imap ? session.fetchPlainText(message.imap.uid, EXCERPT_FETCH_MAX_BYTES) : Promise.resolve(undefined),
  };
}
