import { recordingContext } from '@leadoko/testing/sending';
import { describe, expect, it } from 'vitest';
import type { ImapTarget } from '../readers/imap-session.js';
import type { ImapActionSession } from './imap-action-session.js';
import { createImapActions } from './imap-actions.js';
import type { ActionTarget } from './mail-actions.js';

const mailbox = { id: 'm1', address: 'seed@gmail.com', provider: 'google', auth: 'app_password' } as const;
const appPassword = { kind: 'app_password', password: 'abcdabcdabcdabcd' } as const;
const SPAM = '[Gmail]/Spam';
const target: ActionTarget = {
  providerMessageId: 'mid:<w1@client.com>',
  warmupToken: 'tok-1',
  messageId: '<w1@client.com>',
  imapFolder: SPAM,
  imapUid: 41,
};

type FakeMessage = { uid: number; refCode?: string; messageId?: string; flags: Set<string> };
type Capability = 'MOVE' | 'UIDPLUS';

const ours = (uid: number, flags: string[] = []): FakeMessage => ({
  uid,
  refCode: 'tok-1',
  messageId: '<w1@client.com>',
  flags: new Set(flags),
});
const theirs = (uid: number, extra: Partial<FakeMessage> = {}): FakeMessage => ({
  uid,
  messageId: `<other-${uid}@else.example>`,
  flags: new Set(),
  ...extra,
});

/** An in-memory IMAP server: folders of UIDs, capabilities, and a log of every command that changes anything. */
function fakeServer(
  folders: Record<string, FakeMessage[]>,
  options: { capabilities?: Capability[]; copyUid?: boolean } = {}
) {
  const capabilities = new Set(options.capabilities ?? ['MOVE', 'UIDPLUS']);
  const uidNext = new Map(Object.entries(folders).map(([path, messages]) => [path, 100 + messages.length]));
  const log: string[] = [];
  const targets: ImapTarget[] = [];
  let open = '';
  const inOpen = () => folders[open] ?? [];
  const append = (path: string, message: FakeMessage) => {
    const uid = uidNext.get(path) ?? 1;
    uidNext.set(path, uid + 1);
    folders[path]?.push({ ...message, uid, flags: new Set(message.flags) });
    return options.copyUid === false ? undefined : uid;
  };
  const find = (uid: number) => {
    const message = inOpen().find((item) => item.uid === uid);
    if (!message) throw new Error(`no UID ${uid} in ${open}`);
    return message;
  };
  const session: ImapActionSession = {
    has: (name) => capabilities.has(name),
    listFolders: async () =>
      Object.keys(folders).map((path) => ({ path, specialUse: path === SPAM ? '\\Junk' : undefined })),
    openFolder: async (path) => {
      if (!folders[path]) throw new Error(`no folder ${path}`);
      open = path;
    },
    inspect: async (uid) => {
      const message = inOpen().find((item) => item.uid === uid);
      return message
        ? { refCode: message.refCode, seen: message.flags.has('\\Seen'), flagged: message.flags.has('\\Flagged') }
        : undefined;
    },
    searchHeader: async (name, value) =>
      inOpen()
        .filter((item) => (name === 'Message-ID' ? item.messageId : item.refCode)?.includes(value))
        .map((item) => item.uid),
    move: async (uid, destination) => {
      log.push(`MOVE ${open}:${uid} -> ${destination}`);
      const message = find(uid);
      folders[open] = inOpen().filter((item) => item !== message);
      return append(destination, message);
    },
    copy: async (uid, destination) => {
      log.push(`COPY ${open}:${uid} -> ${destination}`);
      return append(destination, find(uid));
    },
    addFlags: async (uid, flags) => {
      log.push(`STORE ${open}:${uid} +${flags.join(' ')}`);
      for (const flag of flags) find(uid).flags.add(flag);
    },
    expungeUid: async (uid) => {
      log.push(`UID EXPUNGE ${open}:${uid}`);
      folders[open] = inOpen().filter((item) => item.uid !== uid);
    },
    createFolder: async (name) => {
      log.push(`CREATE ${name}`);
      folders[name] = [];
      uidNext.set(name, 1);
      return name;
    },
    close: async () => {},
  };
  const actions = createImapActions({
    openSession: async (imapTarget) => {
      targets.push(imapTarget);
      return session;
    },
    lookup: async () => [{ address: '203.0.113.9', family: 4 }],
  });
  return { actions, folders, log, targets, context: recordingContext(mailbox, appPassword) };
}

describe('IMAP seed actions: rescue', () => {
  it('moves only the warm-up email from the junk folder to INBOX and takes its new UID from COPYUID', async () => {
    const server = fakeServer({ INBOX: [theirs(1)], [SPAM]: [theirs(40), ours(41), theirs(42)] });

    expect(await server.actions.rescue(server.context, target)).toEqual({
      result: 'done',
      imap: { folder: 'INBOX', uid: 101 },
    });
    expect(server.log).toEqual([`MOVE ${SPAM}:41 -> INBOX`]);
    expect(server.folders[SPAM]?.map((item) => item.uid)).toEqual([40, 42]);
    expect(server.targets[0]).toMatchObject({ host: 'imap.gmail.com', address: '203.0.113.9', user: 'seed@gmail.com' });
  });

  it('finds the new UID by Message-ID when the server gives no COPYUID', async () => {
    const server = fakeServer({ INBOX: [theirs(1)], [SPAM]: [ours(41)] }, { copyUid: false });

    expect(await server.actions.rescue(server.context, target)).toEqual({
      result: 'done',
      imap: { folder: 'INBOX', uid: 101 },
    });
  });

  it('without MOVE: COPY, then UID EXPUNGE of that one UID, leaving the person’s own deleted mail alone', async () => {
    const personDeleted = theirs(40, { flags: new Set(['\\Deleted']) });
    const server = fakeServer({ INBOX: [], [SPAM]: [personDeleted, ours(41)] }, { capabilities: ['UIDPLUS'] });

    expect((await server.actions.rescue(server.context, target)).result).toBe('done');
    expect(server.log).toEqual([`COPY ${SPAM}:41 -> INBOX`, `UID EXPUNGE ${SPAM}:41`]);
    expect(server.folders[SPAM]).toEqual([personDeleted]);
  });

  it('without MOVE or UIDPLUS: COPY and flag the original \\Deleted, never a folder-wide EXPUNGE', async () => {
    const server = fakeServer({ INBOX: [], [SPAM]: [theirs(40), ours(41)] }, { capabilities: [] });

    expect((await server.actions.rescue(server.context, target)).result).toBe('done');
    expect(server.log).toEqual([`COPY ${SPAM}:41 -> INBOX`, `STORE ${SPAM}:41 +\\Deleted`]);
    expect(server.folders[SPAM]?.map((item) => item.uid)).toEqual([40, 41]);
  });

  it('is already done when the email is in INBOX, and not found when it is gone, changing nothing', async () => {
    const moved = fakeServer({ INBOX: [ours(7)], [SPAM]: [] });
    expect(await moved.actions.rescue(moved.context, target)).toEqual({
      result: 'already_done',
      imap: { folder: 'INBOX', uid: 7 },
    });

    const deleted = fakeServer({ INBOX: [theirs(1)], [SPAM]: [theirs(41)] });
    expect(await deleted.actions.rescue(deleted.context, target)).toEqual({ result: 'not_found' });
    expect([...moved.log, ...deleted.log]).toEqual([]);
  });

  it('never acts on another message, even one under the stored UID or with the same Message-ID', async () => {
    const lookalike = theirs(41, { messageId: '<w1@client.com>', refCode: 'someone-else' });
    const server = fakeServer({ INBOX: [], [SPAM]: [lookalike] });

    expect(await server.actions.rescue(server.context, target)).toEqual({ result: 'not_found' });
    expect(server.log).toEqual([]);
  });

  it('finds the email by its token when no Message-ID was stored', async () => {
    const server = fakeServer({ INBOX: [], [SPAM]: [theirs(40), ours(55)] });

    const outcome = await server.actions.rescue(server.context, { ...target, messageId: undefined, imapUid: 41 });
    expect(outcome.result).toBe('done');
    expect(server.log).toEqual([`MOVE ${SPAM}:55 -> INBOX`]);
  });
});

describe('IMAP seed actions: read and file', () => {
  it('marks read where the email is now, starting from where it was last seen', async () => {
    const server = fakeServer({ INBOX: [theirs(1), ours(101)], [SPAM]: [] });

    const outcome = await server.actions.markRead(server.context, { ...target, imapFolder: 'INBOX', imapUid: 101 });
    expect(outcome).toEqual({ result: 'done', imap: { folder: 'INBOX', uid: 101 } });
    expect(server.log).toEqual(['STORE INBOX:101 +\\Seen']);
    expect(server.folders.INBOX?.[0]?.flags.has('\\Seen')).toBe(false);
  });

  it('leaves an already-read email alone and reports a vanished one as not found', async () => {
    const read = fakeServer({ INBOX: [ours(3, ['\\Seen'])], [SPAM]: [] });
    expect((await read.actions.markRead(read.context, target)).result).toBe('already_done');

    const gone = fakeServer({ INBOX: [], [SPAM]: [] });
    expect(await gone.actions.markRead(gone.context, target)).toEqual({ result: 'not_found' });
    expect([...read.log, ...gone.log]).toEqual([]);
  });

  it('files from INBOX into the warm-up folder, creating it the first time', async () => {
    const server = fakeServer({ INBOX: [ours(101, ['\\Seen'])], [SPAM]: [] });

    const outcome = await server.actions.file(server.context, { ...target, imapFolder: 'INBOX', imapUid: 101 });
    expect(outcome).toEqual({ result: 'done', imap: { folder: 'Warm-up', uid: 1 } });
    expect(server.log).toEqual(['CREATE Warm-up', 'MOVE INBOX:101 -> Warm-up']);
  });

  it('uses an existing warm-up folder under INBOX, and knows an email already filed', async () => {
    const server = fakeServer({ INBOX: [], 'INBOX.Warm-up': [ours(9)], [SPAM]: [] });

    expect(await server.actions.file(server.context, target)).toEqual({
      result: 'already_done',
      imap: { folder: 'INBOX.Warm-up', uid: 9 },
    });
    expect(server.log).toEqual([]);
  });

  it('does not file an email still in the junk folder', async () => {
    const server = fakeServer({ INBOX: [], [SPAM]: [ours(41)], 'Warm-up': [] });

    expect(await server.actions.file(server.context, target)).toEqual({ result: 'not_found' });
    expect(server.log).toEqual([]);
  });
});

describe('IMAP seed actions: important and star', () => {
  it('marks important with +FLAGS \\Flagged on the warm-up email only, wherever it is now', async () => {
    const server = fakeServer({ INBOX: [theirs(1)], 'Warm-up': [ours(5)], [SPAM]: [] });

    const outcome = await server.actions.markImportant(server.context, {
      ...target,
      imapFolder: 'Warm-up',
      imapUid: 5,
    });
    expect(outcome).toEqual({ result: 'done', imap: { folder: 'Warm-up', uid: 5 } });
    expect(server.log).toEqual(['STORE Warm-up:5 +\\Flagged']);
    expect(server.folders.INBOX?.[0]?.flags.has('\\Flagged')).toBe(false);
  });

  it('leaves an already-flagged email alone, and reports a vanished or foreign one as not found', async () => {
    const flagged = fakeServer({ INBOX: [ours(3, ['\\Flagged'])], [SPAM]: [] });
    expect((await flagged.actions.markImportant(flagged.context, target)).result).toBe('already_done');

    const gone = fakeServer({ INBOX: [], [SPAM]: [] });
    expect(await gone.actions.markImportant(gone.context, target)).toEqual({ result: 'not_found' });

    const lookalike = theirs(41, { messageId: '<w1@client.com>', refCode: 'someone-else' });
    const foreign = fakeServer({ INBOX: [], [SPAM]: [lookalike] });
    expect(await foreign.actions.markImportant(foreign.context, target)).toEqual({ result: 'not_found' });
    expect([...flagged.log, ...gone.log, ...foreign.log]).toEqual([]);
  });

  it('skips a star without connecting: \\Flagged is already how IMAP shows important', async () => {
    const server = fakeServer({ INBOX: [ours(3)], [SPAM]: [] });

    expect(await server.actions.star(server.context, target)).toEqual({ result: 'skipped' });
    expect(server.targets).toEqual([]);
    expect(server.log).toEqual([]);
  });
});
