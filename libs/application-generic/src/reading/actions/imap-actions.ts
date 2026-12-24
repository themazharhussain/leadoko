import type { Lookup } from '../../mailboxes/imap/public-host.js';
import { checkedServerAddress } from '../../sending/adapters/smtp-adapter.js';
import { IMAP_SEARCH_MAX_CANDIDATES } from '../../warmup/shared/limits.js';
import { REF_CODE_HEADER } from '../headers.js';
import { findFolderNamed, findJunkFolder, findTrashFolder } from '../placement.js';
import { imapLoginFor } from '../readers/imap-reader.js';
import type { ImapActionSession, ImapMessageState, OpenImapActionSession } from './imap-action-session.js';
import {
  type ActionContext,
  type ActionOutcome,
  type ActionTarget,
  folderNameOf,
  type MailActions,
} from './mail-actions.js';

// Google app password and every other IMAP server (docs/reading.md, Seed actions). A UID is only a guess at where the
// message is: before anything changes, the message under it must carry our token. UIDs change on every move, so the
// new one comes from the server's COPYUID answer, else from a search for the Message-ID in the destination.

export type ImapActionsDeps = { openSession: OpenImapActionSession; lookup?: Lookup };

type Found = { folder: string; uid: number; state: ImapMessageState };

const INBOX = 'INBOX';
const NOT_FOUND: ActionOutcome = { result: 'not_found' };

export function createImapActions(deps: ImapActionsDeps): MailActions {
  return {
    rescue: (context, target) => withSession(deps, context, (session) => rescue(session, target)),
    markRead: (context, target) => withSession(deps, context, (session) => markRead(session, target)),
    file: (context, target) => withSession(deps, context, (session) => file(session, target)),
    markImportant: (context, target) =>
      withSession(deps, context, (session) => addFlagWhereItIs(session, target, '\\Flagged', 'flagged')),
    // IMAP has one flag to show interest, and marking important uses it: a star would flag the same message twice.
    // No connection is opened.
    star: async () => ({ result: 'skipped' }),
    bin: (context, target) => withSession(deps, context, (session) => bin(session, target)),
  };
}

async function rescue(session: ImapActionSession, target: ActionTarget): Promise<ActionOutcome> {
  const junk = findJunkFolder(await session.listFolders());
  const inJunk = junk ? await locate(session, junk, target) : undefined;
  if (inJunk) return moveTo(session, inJunk, INBOX, target);
  const inInbox = await locate(session, INBOX, target);
  return inInbox ? { result: 'already_done', imap: { folder: INBOX, uid: inInbox.uid } } : NOT_FOUND;
}

function markRead(session: ImapActionSession, target: ActionTarget): Promise<ActionOutcome> {
  return addFlagWhereItIs(session, target, '\\Seen', 'seen');
}

/** Adds one flag to the message wherever it is now; a message that already has it is left alone. */
async function addFlagWhereItIs(
  session: ImapActionSession,
  target: ActionTarget,
  flag: '\\Seen' | '\\Flagged',
  state: 'seen' | 'flagged'
): Promise<ActionOutcome> {
  const folders = await session.listFolders();
  // Where it was last seen first, then everywhere a warm-up email can be.
  const places = [target.imapFolder, INBOX, findFolderNamed(folders, folderNameOf(target)), findJunkFolder(folders)];
  for (const folder of new Set(places.filter((place): place is string => Boolean(place)))) {
    const found = await locate(session, folder, target);
    if (!found) continue;
    const imap = { folder, uid: found.uid };
    if (found.state[state]) return { result: 'already_done', imap };
    await session.addFlags(found.uid, [flag]);
    return { result: 'done', imap };
  }
  return NOT_FOUND;
}

async function file(session: ImapActionSession, target: ActionTarget): Promise<ActionOutcome> {
  const folders = await session.listFolders();
  const name = folderNameOf(target);
  const warmup = findFolderNamed(folders, name) ?? (await session.createFolder(name));
  // Only from the inbox: still in junk means not rescued, anywhere else is the person's choice.
  const inInbox = await locate(session, INBOX, target);
  if (inInbox) return moveTo(session, inInbox, warmup, target);
  const filed = await locate(session, warmup, target);
  return filed ? { result: 'already_done', imap: { folder: warmup, uid: filed.uid } } : NOT_FOUND;
}

async function bin(session: ImapActionSession, target: ActionTarget): Promise<ActionOutcome> {
  const folders = await session.listFolders();
  const trash = findTrashFolder(folders);
  // No bin to move it to: deleting it for good is never ours to do, so nothing is asked of the server.
  if (!trash) return { result: 'skipped' };
  const places = [target.imapFolder, findFolderNamed(folders, folderNameOf(target)), INBOX, findJunkFolder(folders)];
  for (const folder of new Set(places.filter((place): place is string => Boolean(place) && place !== trash))) {
    const found = await locate(session, folder, target);
    if (found) return moveTo(session, found, trash, target);
  }
  const binned = await locate(session, trash, target);
  return binned ? { result: 'already_done', imap: { folder: trash, uid: binned.uid } } : NOT_FOUND;
}

/**
 * MOVE where the server has it. Otherwise COPY, then remove only this UID: UID EXPUNGE with UIDPLUS, else the
 * original is left flagged \Deleted, because a plain EXPUNGE would also remove the person's own deleted mail.
 */
export async function moveTo(
  session: ImapActionSession,
  found: Found,
  destination: string,
  target: ActionTarget
): Promise<ActionOutcome> {
  let uid: number | undefined;
  if (session.has('MOVE')) {
    uid = await session.move(found.uid, destination);
  } else {
    uid = await session.copy(found.uid, destination);
    if (session.has('UIDPLUS')) await session.expungeUid(found.uid);
    else await session.addFlags(found.uid, ['\\Deleted']);
  }
  uid ??= (await locate(session, destination, target))?.uid;
  return { result: 'done', imap: { folder: destination, uid } };
}

/** Opens the folder read-write and finds the UID that carries our token, or undefined. */
export async function locate(
  session: ImapActionSession,
  folder: string,
  target: ActionTarget
): Promise<Found | undefined> {
  await session.openFolder(folder);
  const check = async (uid: number): Promise<Found | undefined> => {
    const state = await session.inspect(uid);
    return state?.refCode?.trim() === target.warmupToken ? { folder, uid, state } : undefined;
  };
  if (target.imapFolder === folder && target.imapUid) {
    const known = await check(target.imapUid);
    if (known) return known;
  }
  const searches: [string, string | undefined][] = [
    ['Message-ID', target.messageId],
    [REF_CODE_HEADER, target.warmupToken],
  ];
  for (const [header, value] of searches) {
    if (!value) continue;
    const uids = await session.searchHeader(header, value);
    for (const uid of uids.slice(0, IMAP_SEARCH_MAX_CANDIDATES)) {
      const found = await check(uid);
      if (found) return found;
    }
  }
  return undefined;
}

async function withSession(
  deps: ImapActionsDeps,
  context: ActionContext,
  work: (session: ImapActionSession) => Promise<ActionOutcome>
): Promise<ActionOutcome> {
  const login = imapLoginFor(context.mailbox, context.openSecret());
  const address = await checkedServerAddress(login.server.host, deps.lookup);
  const session = await deps.openSession({ ...login.server, address, user: login.user, pass: login.pass });
  try {
    return await work(session);
  } finally {
    await session.close();
  }
}
