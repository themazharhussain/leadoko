import { FIRST_READ_SINCE, readAll, readContext } from '@leadoko/testing/reading';
import { headerOf, json, scriptedFetch } from '@leadoko/testing/sending';
import { describe, expect, it } from 'vitest';
import type { GraphTokens } from '../../sending/adapters/graph-tokens.js';
import { createGraphReader } from './graph-reader.js';

const GRAPH = 'https://graph.microsoft.com/v1.0';
const oneMailbox = { id: 'm1', address: 'jane@acme.com', provider: 'microsoft', auth: 'oauth' } as const;
const orgMailbox = { ...oneMailbox, auth: 'delegation', tenantId: 'tenant-1' } as const;
const secret = { kind: 'microsoft_oauth', refreshToken: 'refresh-1' } as const;
const now = () => new Date('2026-11-02T09:00:00Z');

const tokens: GraphTokens = {
  mailbox: async () => 'access-1',
  organisation: async () => 'org-token',
};

const item = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  receivedDateTime: '2026-11-02T09:05:00Z',
  inferenceClassification: 'focused',
  conversationId: `conv-${id}`,
  internetMessageId: `<${id}@prospect.com>`,
  subject: 'Re: Hello',
  from: { emailAddress: { address: 'tom@prospect.com' } },
  ...overrides,
});
const headers = (pairs: Record<string, string>) =>
  json(200, { internetMessageHeaders: Object.entries(pairs).map(([name, value]) => ({ name, value })) });

function reader(replies: (Response | Error)[]) {
  const fetched = scriptedFetch(replies);
  return { ...fetched, reader: createGraphReader({ tokens, fetch: fetched.fetch, now }) };
}

describe('Graph reader', () => {
  it('reads each folder from when the mailbox was connected on the first read, storing the delta round', async () => {
    const { reader: graph, requests } = reader([
      json(200, { value: [item('a')], '@odata.nextLink': 'https://graph/inbox-next' }),
      headers({ 'Auto-Submitted': 'auto-replied' }),
      json(200, { value: [], '@odata.deltaLink': 'https://graph/inbox-delta-1' }),
      json(200, { value: [], '@odata.deltaLink': 'https://graph/junk-delta-1' }),
    ]);

    const pages = await readAll(graph, readContext(oneMailbox, {}, { secret }));

    expect(pages.map((page) => [page.marker, page.messages.length, page.restarted])).toEqual([
      [{ graphInboxLink: 'https://graph/inbox-next' }, 1, undefined],
      [{ graphInboxLink: 'https://graph/inbox-delta-1' }, 0, undefined],
      [{ graphJunkLink: 'https://graph/junk-delta-1' }, 0, undefined],
    ]);
    expect(pages[0]?.messages[0]).toMatchObject({ providerMessageId: 'a', headers: { autoSubmitted: 'auto-replied' } });
    const first = new URL(requests[0]?.url ?? '');
    expect(first.pathname).toBe('/v1.0/me/mailFolders/inbox/messages/delta');
    expect(first.searchParams.get('$filter')).toBe(`receivedDateTime ge ${FIRST_READ_SINCE.toISOString()}`);
    expect(first.searchParams.get('$select')).not.toContain('body');
    expect(headerOf(requests[0], 'prefer')).toContain('IdType="ImmutableId"');
    expect(new URL(requests[3]?.url ?? '').pathname).toBe('/v1.0/me/mailFolders/junkemail/messages/delta');
  });

  it('stops a long first read at the run limit, leaving its nextLink to resume from', async () => {
    const { reader: graph, requests } = reader([
      json(200, { value: [item('a'), item('b')], '@odata.nextLink': 'https://graph/inbox-next' }),
      headers({}),
      headers({}),
    ]);

    const pages = await readAll(graph, readContext(oneMailbox, {}, { secret, limit: 2 }));

    expect(pages.map((page) => page.marker)).toEqual([{ graphInboxLink: 'https://graph/inbox-next' }]);
    expect(headerOf(requests[0], 'prefer')).toContain('odata.maxpagesize=2');
  });

  it('reads new messages and their headers, with placement from the folder and the Focused Inbox', async () => {
    const { reader: graph, requests } = reader([
      json(200, {
        value: [
          item('a', { inferenceClassification: 'other' }),
          { id: 'old', '@removed': { reason: 'deleted' } },
          item('own', { from: { emailAddress: { address: 'JANE@acme.com' } } }),
        ],
        '@odata.deltaLink': 'https://graph/inbox-delta-2',
      }),
      headers({ 'In-Reply-To': '<ours@acme.com>', 'Auto-Submitted': 'auto-replied' }),
      json(200, { value: [item('s')], '@odata.deltaLink': 'https://graph/junk-delta-2' }),
      headers({ 'Auto-Submitted': 'auto-replied' }),
    ]);
    const sync = { graphInboxLink: 'https://graph/inbox-delta-1', graphJunkLink: 'https://graph/junk-delta-1' };

    const pages = await readAll(graph, readContext(oneMailbox, sync, { secret }));

    expect(pages.map((page) => page.marker)).toEqual([
      { graphInboxLink: 'https://graph/inbox-delta-2' },
      { graphJunkLink: 'https://graph/junk-delta-2' },
    ]);
    expect(pages[0]?.messages).toEqual([
      expect.objectContaining({
        providerMessageId: 'a',
        placement: 'tab',
        threadId: 'conv-a',
        headers: expect.objectContaining({
          messageId: '<a@prospect.com>',
          inReplyTo: ['<ours@acme.com>'],
          autoSubmitted: 'auto-replied',
          from: 'tom@prospect.com',
        }),
      }),
    ]);
    expect(pages[1]?.messages[0]).toMatchObject({ placement: 'spam', headers: { autoSubmitted: 'auto-replied' } });
    expect(requests[1]?.url).toBe(`${GRAPH}/me/messages/a?$select=internetMessageHeaders`);
  });

  it('stores the nextLink after each page, so a stopped run resumes mid-round', async () => {
    const { reader: graph } = reader([
      json(200, { value: [], '@odata.nextLink': 'https://graph/inbox-next' }),
      json(200, { value: [], '@odata.deltaLink': 'https://graph/inbox-delta-2' }),
      json(200, { value: [], '@odata.deltaLink': 'https://graph/junk-delta-2' }),
    ]);
    const sync = { graphInboxLink: 'https://graph/inbox-delta-1', graphJunkLink: 'https://graph/junk-delta-1' };

    const pages = await readAll(graph, readContext(orgMailbox, sync));

    expect(pages.map((page) => page.marker)).toEqual([
      { graphInboxLink: 'https://graph/inbox-next' },
      { graphInboxLink: 'https://graph/inbox-delta-2' },
      { graphJunkLink: 'https://graph/junk-delta-2' },
    ]);
  });

  it.each([
    ['410 Gone', json(410, { error: { code: 'SyncStateNotFound' } })],
    ['400 syncStateNotFound', json(400, { error: { code: 'syncStateNotFound', message: 'expired' } })],
  ])('starts the folder again from now on %s', async (_name, expired) => {
    const { reader: graph, requests } = reader([
      expired,
      json(200, { value: [], '@odata.deltaLink': 'https://graph/inbox-delta-new' }),
      json(200, { value: [], '@odata.deltaLink': 'https://graph/junk-delta-2' }),
    ]);
    const sync = { graphInboxLink: 'https://graph/old', graphJunkLink: 'https://graph/junk-delta-1' };

    const pages = await readAll(graph, readContext(orgMailbox, sync));

    expect(pages[0]).toMatchObject({
      marker: { graphInboxLink: 'https://graph/inbox-delta-new' },
      restarted: 'marker_expired',
    });
    expect(requests[1]?.url).toContain(`${GRAPH}/users/jane%40acme.com/mailFolders/inbox/messages/delta`);
    expect(new URL(requests[1]?.url ?? '').searchParams.get('$filter')).toBe(
      'receivedDateTime ge 2026-11-02T09:00:00.000Z'
    );
  });

  it('skips one message Graph cannot find, and fails the run when Graph is down', async () => {
    const sync = { graphInboxLink: 'https://graph/d1', graphJunkLink: 'https://graph/j1' };
    const gone = reader([
      json(200, { value: [item('gone'), item('b')], '@odata.deltaLink': 'https://graph/d2' }),
      json(404, { error: { code: 'ErrorItemNotFound' } }),
      headers({}),
      json(200, { value: [], '@odata.deltaLink': 'https://graph/j2' }),
    ]);
    const pages = await readAll(gone.reader, readContext(orgMailbox, sync));
    expect(pages[0]?.messages.map((message) => message.providerMessageId)).toEqual(['b']);

    const down = reader([json(503, { error: { code: 'ServiceUnavailable' } })]);
    await expect(readAll(down.reader, readContext(orgMailbox, sync))).rejects.toMatchObject({ kind: 'not_sent' });
  });

  it('reads a reply excerpt from bodyPreview, never the body', async () => {
    const { reader: graph, requests } = reader([
      json(200, { value: [item('a')], '@odata.deltaLink': 'https://graph/d2' }),
      headers({}),
      json(200, { bodyPreview: 'Sounds good, call me' }),
    ]);
    const iterator = graph.read(readContext(orgMailbox, { graphInboxLink: 'https://graph/d1' }));
    const page = (await iterator.next()).value;
    const message = page?.messages[0];
    if (!page || !message) throw new Error('no message');

    expect(await page.replyText(message)).toBe('Sounds good, call me');
    expect(requests[2]?.url).toBe(`${GRAPH}/users/jane%40acme.com/messages/a?$select=bodyPreview`);
  });
});
