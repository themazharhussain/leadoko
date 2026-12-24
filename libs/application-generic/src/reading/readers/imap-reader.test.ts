import { readAll, readContext } from '@leadoko/testing/reading';
import { describe, expect, it } from 'vitest';
import { SendFailure } from '../../sending/send-errors.js';
import { createImapReader } from './imap-reader.js';
import type { ImapHeaderFetch, ImapSession, ImapTarget } from './imap-session.js';
import { classifyImapError } from './imap-session.js';

const gmailMailbox = { id: 'm1', address: 'jane@acme.com', provider: 'google', auth: 'app_password' } as const;
const otherMailbox = {
  id: 'm2',
  address: 'jo@zoho-client.com',
  provider: 'imap',
  auth: 'password',
  server: {
    imapHost: 'imap.zoho.eu',
    imapPort: 993,
    imapSecurity: 'tls',
    smtpHost: 'smtp.zoho.eu',
    smtpPort: 465,
    smtpSecurity: 'tls',
    username: 'jo@zoho-client.com',
  },
} as const;
const appPassword = { kind: 'app_password', password: 'abcdabcdabcdabcd' } as const;

type FakeFolder = {
  uidValidity: string;
  uidNext: number;
  messages: ImapHeaderFetch[];
  failingUid?: number;
  refusesSearch?: boolean;
};

const message = (uid: number, raw: string, extra: Partial<ImapHeaderFetch> = {}): ImapHeaderFetch => ({
  uid,
  headers: Buffer.from(raw),
  internalDate: new Date('2026-11-02T09:00:00Z'),
  ...extra,
});

/** An in-memory IMAP server: folders with UIDs, and a log of every command asked of it. */
function fakeServer(folders: Record<string, FakeFolder>, specialUse: Record<string, string> = {}) {
  const log: string[] = [];
  const targets: ImapTarget[] = [];
  let open = '';
  const session: ImapSession = {
    listFolders: async () => Object.keys(folders).map((path) => ({ path, specialUse: specialUse[path] })),
    openFolder: async (path) => {
      log.push(`open ${path}`);
      open = path;
      const folder = folders[path];
      if (!folder) throw new Error('no folder');
      return { uidValidity: folder.uidValidity, uidNext: folder.uidNext };
    },
    searchSince: async (day) => {
      log.push(`search ${open} since ${day.toISOString().slice(0, 10)}`);
      const folder = folders[open];
      if (folder?.refusesSearch) return undefined;
      return (folder?.messages ?? []).filter((item) => new Date(item.internalDate ?? 0) >= day).map((item) => item.uid);
    },
    fetchHeaders: async (first, last) => {
      log.push(`fetch ${open} ${first}:${last}`);
      const folder = folders[open];
      const inRange = (folder?.messages ?? []).filter((item) => item.uid >= first && item.uid <= last);
      if (inRange.some((item) => item.uid === folder?.failingUid)) throw new SendFailure('not_sent', 'parse error');
      // Like some real servers: a range past the end answers with the last message.
      return inRange.length ? inRange : (folder?.messages.slice(-1) ?? []);
    },
    fetchStart: async (uid) => `bounce of ${uid}`,
    fetchPlainText: async (uid) => `text of ${uid}`,
    close: async () => {
      log.push('close');
    },
  };
  const openSession = async (target: ImapTarget) => {
    targets.push(target);
    return session;
  };
  return {
    log,
    targets,
    reader: createImapReader({ openSession, lookup: async () => [{ address: '203.0.113.9', family: 4 }] }),
  };
}

describe('IMAP reader', () => {
  it('starts INBOX and the \\Junk folder from now when nothing arrived since the mailbox was connected', async () => {
    const server = fakeServer(
      {
        INBOX: { uidValidity: '7', uidNext: 500, messages: [] },
        '[Gmail]/Spam': { uidValidity: '9', uidNext: 40, messages: [] },
      },
      { '[Gmail]/Spam': '\\Junk' }
    );

    const pages = await readAll(server.reader, readContext(gmailMailbox, {}, { secret: appPassword }));

    expect(pages.map((page) => [page.marker, page.restarted])).toEqual([
      [{ imapInbox: { path: 'INBOX', uidValidity: '7', uidNext: 500 } }, 'first_run'],
      [{ imapJunk: { path: '[Gmail]/Spam', uidValidity: '9', uidNext: 40 } }, 'first_run'],
    ]);
    expect(server.log.filter((entry) => !entry.startsWith('open'))).toEqual([
      'search INBOX since 2026-11-01',
      'search [Gmail]/Spam since 2026-11-01',
      'close',
    ]);
    expect(server.targets[0]).toMatchObject({
      host: 'imap.gmail.com',
      address: '203.0.113.9',
      pass: 'abcdabcdabcdabcd',
    });
  });

  it('reads mail that arrived since the mailbox was connected on the first read, in both folders', async () => {
    const at = (time: string) => ({ internalDate: new Date(`2026-11-02T${time}:00Z`) });
    const server = fakeServer({
      INBOX: {
        uidValidity: '7',
        uidNext: 503,
        // 500 arrived the day before; 501 on the same day but before the mailbox was connected at 08:00.
        messages: [
          message(500, '', { internalDate: new Date('2026-11-01T22:00:00Z') }),
          message(501, '', at('07:59')),
          message(502, 'Auto-Submitted: auto-replied\r\n', at('08:03')),
        ],
      },
      Junk: { uidValidity: '9', uidNext: 41, messages: [message(40, 'Auto-Submitted: auto-replied\r\n', at('08:01'))] },
    });

    const pages = await readAll(server.reader, readContext(gmailMailbox, {}, { secret: appPassword }));

    expect(server.log.filter((entry) => entry.startsWith('fetch'))).toEqual([
      'fetch INBOX 500:502',
      'fetch Junk 40:40',
    ]);
    expect(pages.map((page) => page.messages.map((item) => item.imap?.uid))).toEqual([[502], [40]]);
    expect(pages.map((page) => [page.marker, page.restarted])).toEqual([
      [{ imapInbox: { path: 'INBOX', uidValidity: '7', uidNext: 503 } }, undefined],
      [{ imapJunk: { path: 'Junk', uidValidity: '9', uidNext: 41 } }, undefined],
    ]);
  });

  it('continues a long first read from its marker on the next run', async () => {
    const many = Array.from({ length: 8 }, (_, index) => message(index + 1, ''));
    const server = fakeServer({ INBOX: { uidValidity: '7', uidNext: 9, messages: many } });

    const pages = await readAll(server.reader, readContext(gmailMailbox, {}, { secret: appPassword, limit: 3 }));

    expect(pages.map((page) => page.marker.imapInbox?.uidNext)).toEqual([4]);
  });

  it('stores where a first read starts even when the run has no room left to read it', async () => {
    const server = fakeServer({ INBOX: { uidValidity: '7', uidNext: 9, messages: [message(5, '')] } });
    const context = readContext(gmailMailbox, {}, { secret: appPassword, limit: 1 });
    context.remaining = () => (server.log.some((entry) => entry.startsWith('search')) ? 0 : 1);

    const pages = await readAll(server.reader, context);

    expect(pages).toEqual([
      expect.objectContaining({ messages: [], marker: { imapInbox: { path: 'INBOX', uidValidity: '7', uidNext: 5 } } }),
    ]);
    expect(server.log.some((entry) => entry.startsWith('fetch'))).toBe(false);
  });

  it('starts from now, without failing the mailbox, when a server refuses the search', async () => {
    const server = fakeServer({
      INBOX: { uidValidity: '7', uidNext: 9, refusesSearch: true, messages: [message(5, '')] },
    });

    const pages = await readAll(server.reader, readContext(gmailMailbox, {}, { secret: appPassword }));

    expect(pages.map((page) => [page.marker, page.restarted])).toEqual([
      [{ imapInbox: { path: 'INBOX', uidValidity: '7', uidNext: 9 } }, 'first_run'],
    ]);
    expect(server.log.some((entry) => entry.startsWith('fetch'))).toBe(false);
  });

  it('reads only UIDs past the marker, in both folders, and moves each marker past them', async () => {
    const server = fakeServer({
      INBOX: {
        uidValidity: '7',
        uidNext: 503,
        messages: [
          message(501, 'From: Tom <tom@prospect.com>\r\nIn-Reply-To: <ours@acme.com>\r\n', {
            envelope: { subject: 'Re: Hello', messageId: '<r1@prospect.com>' },
          }),
          message(502, 'From: news@shop.example\r\n'),
        ],
      },
      Junk: {
        uidValidity: '9',
        uidNext: 41,
        messages: [message(40, 'Auto-Submitted: auto-replied\r\n', { emailId: 'E40' })],
      },
    });
    const sync = {
      imapInbox: { path: 'INBOX', uidValidity: '7', uidNext: 501 },
      imapJunk: { path: 'Junk', uidValidity: '9', uidNext: 40 },
    };
    const secret = { kind: 'server_password', imapPassword: 'imap-pw', smtpPassword: 'smtp-pw' } as const;

    const pages = await readAll(server.reader, readContext(otherMailbox, sync, { secret }));

    expect(server.log).toEqual(['open INBOX', 'fetch INBOX 501:502', 'open Junk', 'fetch Junk 40:40', 'close']);
    expect(pages.map((page) => page.marker)).toEqual([
      { imapInbox: { path: 'INBOX', uidValidity: '7', uidNext: 503 } },
      { imapJunk: { path: 'Junk', uidValidity: '9', uidNext: 41 } },
    ]);
    expect(pages[0]?.messages[0]).toMatchObject({
      providerMessageId: 'mid:<r1@prospect.com>',
      placement: 'inbox',
      headers: { from: 'tom@prospect.com', inReplyTo: ['<ours@acme.com>'], subject: 'Re: Hello' },
      imap: { folder: 'INBOX', uid: 501 },
    });
    expect(pages[1]?.messages[0]).toMatchObject({ providerMessageId: 'imap:E40', placement: 'spam' });
    expect(server.targets[0]).toMatchObject({ host: 'imap.zoho.eu', user: 'jo@zoho-client.com', pass: 'imap-pw' });
  });

  it('starts a folder again when its UIDVALIDITY changed', async () => {
    const server = fakeServer({ INBOX: { uidValidity: '8', uidNext: 10, messages: [message(9, '')] } });
    const sync = { imapInbox: { path: 'INBOX', uidValidity: '7', uidNext: 501 } };

    const pages = await readAll(server.reader, readContext(gmailMailbox, sync, { secret: appPassword }));

    expect(pages[0]).toMatchObject({
      messages: [],
      restarted: 'uid_validity_changed',
      marker: { imapInbox: { uidValidity: '8', uidNext: 10 } },
    });
  });

  it('ignores the last message a server returns for a range past the end', async () => {
    const server = fakeServer({ INBOX: { uidValidity: '7', uidNext: 12, messages: [message(5, 'From: x@y.z\r\n')] } });
    const sync = { imapInbox: { path: 'INBOX', uidValidity: '7', uidNext: 10 } };

    const pages = await readAll(server.reader, readContext(gmailMailbox, sync, { secret: appPassword }));

    expect(pages[0]?.messages).toEqual([]);
    expect(pages[0]?.marker.imapInbox?.uidNext).toBe(12);
  });

  it('loses only the one message a server cannot fetch, not the folder', async () => {
    const server = fakeServer({
      INBOX: {
        uidValidity: '7',
        uidNext: 4,
        failingUid: 2,
        messages: [message(1, ''), message(2, ''), message(3, '')],
      },
    });
    const sync = { imapInbox: { path: 'INBOX', uidValidity: '7', uidNext: 1 } };

    const pages = await readAll(server.reader, readContext(gmailMailbox, sync, { secret: appPassword }));

    expect(pages[0]?.messages.map((item) => item.imap?.uid)).toEqual([1, 3]);
    expect(pages[0]?.marker.imapInbox?.uidNext).toBe(4);
  });

  it('reads in pages bounded by the run limit, leaving the rest for the next run', async () => {
    const many = Array.from({ length: 8 }, (_, index) => message(index + 1, ''));
    const server = fakeServer({ INBOX: { uidValidity: '7', uidNext: 9, messages: many } });
    const sync = { imapInbox: { path: 'INBOX', uidValidity: '7', uidNext: 1 } };

    const pages = await readAll(server.reader, readContext(gmailMailbox, sync, { secret: appPassword, limit: 3 }));

    expect(pages.map((page) => page.marker.imapInbox?.uidNext)).toEqual([4]);
  });

  it('reads a bounce or reply text only when asked, from the open folder', async () => {
    const server = fakeServer({ INBOX: { uidValidity: '7', uidNext: 2, messages: [message(1, '')] } });
    const iterator = server.reader.read(
      readContext(gmailMailbox, { imapInbox: { path: 'INBOX', uidValidity: '7', uidNext: 1 } }, { secret: appPassword })
    );
    const page = (await iterator.next()).value;
    const first = page?.messages[0];
    if (!page || !first) throw new Error('no message');

    expect(await page.bounceText(first)).toBe('bounce of 1');
    expect(await page.replyText(first)).toBe('text of 1');
    await iterator.return(undefined);
    expect(server.log.at(-1)).toBe('close');
  });
});

describe('classifyImapError', () => {
  it.each([
    [{ authenticationFailed: true, responseText: 'Invalid credentials (Failure)' }, 'auth_failed'],
    [{ responseText: '[AUTHENTICATIONFAILED] Authentication failed.' }, 'auth_failed'],
    [{ code: 'ETIMEDOUT' }, 'not_sent'],
    [{ code: 'NoConnection', message: 'Connection not available' }, 'not_sent'],
  ])('%j is %s', (error, kind) => {
    expect(classifyImapError(error).kind).toBe(kind);
  });
});
