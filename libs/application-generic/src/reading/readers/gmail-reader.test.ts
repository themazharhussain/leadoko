import { FIRST_READ_SINCE, readAll, readContext } from '@leadoko/testing/reading';
import { json, scriptedFetch } from '@leadoko/testing/sending';
import { describe, expect, it } from 'vitest';
import { SendFailure } from '../../sending/send-errors.js';
import { addedMessages, createGmailReader } from './gmail-reader.js';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const mailbox = { id: 'm1', address: 'seed@ourseeds.com', provider: 'google', auth: 'delegation' } as const;

const added = (historyId: string, id: string, labelIds = ['INBOX']) => ({
  id: historyId,
  messagesAdded: [{ message: { id, threadId: `t-${id}`, labelIds } }],
});
const metadata = (id: string, labelIds: string[], headers: Record<string, string>) => ({
  id,
  threadId: `t-${id}`,
  labelIds,
  internalDate: '1793610000000',
  sizeEstimate: 3000,
  payload: { headers: Object.entries(headers).map(([name, value]) => ({ name, value })) },
});

function reader(replies: (Response | Error)[]) {
  const fetched = scriptedFetch(replies);
  return { ...fetched, reader: createGmailReader({ accessToken: async () => 'token-1', fetch: fetched.fetch }) };
}

describe('Gmail reader', () => {
  it('starts from the current historyId when nothing arrived since the mailbox was connected', async () => {
    const { reader: gmail, requests } = reader([
      json(200, { emailAddress: mailbox.address, historyId: '5000' }),
      json(200, { resultSizeEstimate: 0 }),
    ]);

    const pages = await readAll(gmail, readContext(mailbox));

    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({ messages: [], marker: { gmailHistoryId: '5000' }, restarted: 'first_run' });
    expect(requests.map((request) => request.url.split('?')[0])).toEqual([`${GMAIL}/profile`, `${GMAIL}/messages`]);
  });

  it('reads inbox and spam mail since the mailbox was connected on the first read, then continues from history', async () => {
    const { reader: gmail, requests } = reader([
      json(200, { historyId: '5000' }),
      json(200, {
        messages: [
          { id: 'b', threadId: 't-b' },
          { id: 'a', threadId: 't-a' },
        ],
      }),
      json(200, metadata('b', ['SPAM'], { 'Auto-Submitted': 'auto-replied' })),
      json(200, metadata('a', ['INBOX'], { From: 'sam@client.com' })),
    ]);

    const pages = await readAll(gmail, readContext(mailbox, {}, { limit: 150 }));

    expect(pages).toHaveLength(1);
    expect(pages[0]?.restarted).toBeUndefined();
    // The historyId read before listing, so mail arriving during the first read is read next run, not skipped.
    expect(pages[0]?.marker).toEqual({ gmailHistoryId: '5000' });
    expect(pages[0]?.messages.map((message) => [message.providerMessageId, message.placement])).toEqual([
      ['b', 'spam'],
      ['a', 'inbox'],
    ]);
    const list = new URL(requests[1]?.url ?? '');
    expect(list.searchParams.get('q')).toBe(`after:${FIRST_READ_SINCE.getTime() / 1000} {in:inbox in:spam}`);
    expect(list.searchParams.get('maxResults')).toBe('150');
    expect(requests[2]?.url).toMatch(/messages\/b\?format=metadata&metadataHeaders=Message-ID/);
  });

  it('reads only the headers of added messages, with their placement, then stores the newest historyId', async () => {
    const { reader: gmail, requests } = reader([
      json(200, { history: [added('5001', 'a'), added('5002', 'b', ['SENT'])], historyId: '5009' }),
      json(
        200,
        metadata('a', ['INBOX', 'CATEGORY_PROMOTIONS'], {
          From: 'Sam <sam@client.com>',
          'Auto-Submitted': 'auto-replied',
        })
      ),
    ]);

    const pages = await readAll(gmail, readContext(mailbox, { gmailHistoryId: '5000' }));

    expect(pages[0]?.marker).toEqual({ gmailHistoryId: '5009' });
    expect(pages[0]?.messages).toEqual([
      expect.objectContaining({
        providerMessageId: 'a',
        placement: 'tab',
        threadId: 't-a',
        headers: expect.objectContaining({ from: 'sam@client.com', autoSubmitted: 'auto-replied' }),
      }),
    ]);
    // Our own sent copy is never fetched; the one fetch asks for metadata and named headers only.
    expect(requests[0]?.url).toContain('startHistoryId=5000');
    expect(requests[0]?.url).toContain('historyTypes=messageAdded');
    expect(requests[1]?.url).toMatch(/messages\/a\?format=metadata&metadataHeaders=Message-ID/);
    expect(requests).toHaveLength(2);
  });

  it('follows history pages, storing a resumable id after each', async () => {
    const { reader: gmail, requests } = reader([
      json(200, { history: [added('5001', 'a')], nextPageToken: 'p2', historyId: '5009' }),
      json(200, metadata('a', ['INBOX'], {})),
      json(200, { history: [added('5004', 'b')], historyId: '5009' }),
      json(200, metadata('b', ['SPAM'], {})),
    ]);

    const pages = await readAll(gmail, readContext(mailbox, { gmailHistoryId: '5000' }));

    expect(pages.map((page) => page.marker.gmailHistoryId)).toEqual(['5001', '5009']);
    expect(pages[1]?.messages[0]?.placement).toBe('spam');
    expect(requests[2]?.url).toContain('pageToken=p2');
  });

  it('starts again from now when Gmail no longer has the stored history (404)', async () => {
    const { reader: gmail } = reader([
      json(404, { error: { code: 404, message: 'Requested entity was not found.' } }),
      json(200, { historyId: '9000' }),
    ]);

    const pages = await readAll(gmail, readContext(mailbox, { gmailHistoryId: '10' }));

    expect(pages).toEqual([
      expect.objectContaining({ marker: { gmailHistoryId: '9000' }, restarted: 'marker_expired' }),
    ]);
  });

  it('skips a message deleted since it was added, and keeps the rest', async () => {
    const { reader: gmail } = reader([
      json(200, { history: [added('5001', 'gone'), added('5002', 'b')], historyId: '5002' }),
      json(404, { error: { message: 'Not Found' } }),
      json(200, metadata('b', ['INBOX'], {})),
    ]);

    const pages = await readAll(gmail, readContext(mailbox, { gmailHistoryId: '5000' }));

    expect(pages[0]?.messages.map((message) => message.providerMessageId)).toEqual(['b']);
  });

  it('stops the run on a refused token, so the mailbox is marked for reconnecting', async () => {
    const { reader: gmail } = reader([json(401, { error: { message: 'Invalid Credentials' } })]);

    await expect(readAll(gmail, readContext(mailbox, { gmailHistoryId: '5000' }))).rejects.toMatchObject({
      kind: 'auth_failed',
    });
  });

  it('fails the run (not the message) when Gmail is down, so nothing is skipped', async () => {
    const { reader: gmail } = reader([
      json(200, { history: [added('5001', 'a')], historyId: '5001' }),
      json(503, { error: { message: 'Backend Error' } }),
    ]);

    await expect(readAll(gmail, readContext(mailbox, { gmailHistoryId: '5000' }))).rejects.toBeInstanceOf(SendFailure);
  });

  it('reads a bounce and a reply only when asked, with size-capped requests', async () => {
    const raw = Buffer.from('Message-ID: <x@y>\r\n\r\nOriginal: <ours@acme.com>').toString('base64url');
    const body = Buffer.from('Yes please').toString('base64url');
    const { reader: gmail, requests } = reader([
      json(200, { history: [added('5001', 'a')], historyId: '5001' }),
      json(200, metadata('a', ['INBOX'], {})),
      json(200, { id: 'a', raw }),
      json(200, {
        id: 'a',
        payload: { mimeType: 'multipart/alternative', parts: [{ mimeType: 'text/plain', body: { data: body } }] },
      }),
    ]);
    const context = readContext(mailbox, { gmailHistoryId: '5000' });
    const iterator = gmail.read(context);
    const page = (await iterator.next()).value;
    if (!page) throw new Error('no page');
    const message = page.messages[0];
    if (!message) throw new Error('no message');

    expect(await page.bounceText(message)).toContain('<ours@acme.com>');
    expect(await page.replyText(message)).toBe('Yes please');
    expect(requests.slice(2).map((request) => request.url.split('?')[1])).toEqual(['format=raw', 'format=full']);
  });
});

describe('addedMessages', () => {
  it('stops at a whole history record once the run is full, remembering where', () => {
    const reply = { history: [added('1', 'a'), added('2', 'b'), added('3', 'c')] };
    expect(addedMessages(reply, 2)).toEqual({ ids: ['a', 'b'], lastHistoryId: '2', truncated: true });
    expect(addedMessages(reply, 10)).toEqual({ ids: ['a', 'b', 'c'], lastHistoryId: '3', truncated: false });
  });
});
