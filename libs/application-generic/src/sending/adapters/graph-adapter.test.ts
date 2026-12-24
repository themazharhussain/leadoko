import { headerOf, json, recordingContext, scriptedFetch } from '@leadoko/testing/sending';
import { describe, expect, it } from 'vitest';
import { outboundEmailSchema } from '../outbound-email.js';
import { SendFailure } from '../send-errors.js';
import type { SendingMailbox } from './adapter.js';
import { createGraphAdapter } from './graph-adapter.js';
import type { GraphTokens } from './graph-tokens.js';

const GRAPH = 'https://graph.microsoft.com/v1.0';
const oneMailbox: SendingMailbox = { id: 'm1', address: 'jane@acme.com', provider: 'microsoft', auth: 'oauth' };
const orgMailbox: SendingMailbox = { ...oneMailbox, auth: 'delegation', tenantId: 'tenant-1' };
const secret = { kind: 'microsoft_oauth', refreshToken: 'refresh-1' } as const;
const email = outboundEmailSchema.parse({
  to: 'seed@example.com',
  subject: 'Lunch',
  text: 'Free Friday?',
  headers: { 'List-Unsubscribe': '<mailto:u@acme.com>' },
});
const draft = { id: 'draft-1', conversationId: 'conv-1', internetMessageId: '<ms@acme.com>' };

function tokens(): GraphTokens {
  return {
    mailbox: async (context) => {
      context.openSecret();
      return 'access-1';
    },
    organisation: async (tenantId) => `org-token-${tenantId}`,
  };
}

const bodyOf = (init?: RequestInit) => JSON.parse(String(init?.body)) as Record<string, unknown>;

describe('Graph adapter', () => {
  it('creates the email as a draft, records its Message-ID, then sends it', async () => {
    const { fetch, requests } = scriptedFetch([json(201, draft), new Response(null, { status: 202 })]);
    const context = recordingContext(oneMailbox, secret);

    const sent = await createGraphAdapter({ tokens: tokens(), fetch }).send(context, email, '<unused@acme.com>');

    expect(sent).toEqual({ messageId: '<ms@acme.com>', providerMessageId: 'draft-1', threadId: 'conv-1' });
    expect(context.recordedIds).toEqual(['<ms@acme.com>']);
    expect(requests.map((request) => request.url)).toEqual([
      `${GRAPH}/me/messages`,
      `${GRAPH}/me/messages/draft-1/send`,
    ]);
    expect(bodyOf(requests[0]?.init)).toMatchObject({
      subject: 'Lunch',
      body: { contentType: 'Text', content: 'Free Friday?' },
      toRecipients: [{ emailAddress: { address: 'seed@example.com' } }],
    });
    // Graph takes only X- headers, so the standard List-Unsubscribe header is left out rather than refused.
    expect(bodyOf(requests[0]?.init)).not.toHaveProperty('internetMessageHeaders');
    // Immutable ids keep the stored id valid once the draft moves to Sent Items.
    expect(headerOf(requests[1], 'prefer')).toBe('IdType="ImmutableId"');
  });

  it('builds a reply from the parent message so Outlook threads it', async () => {
    const { fetch, requests } = scriptedFetch([json(201, draft), new Response(null, { status: 202 })]);
    const reply = outboundEmailSchema.parse({
      ...email,
      replyTo: { parentMessageId: '<p@example.com>', graphMessageId: 'parent-1' },
    });

    await createGraphAdapter({ tokens: tokens(), fetch }).send(
      recordingContext(oneMailbox, secret),
      reply,
      '<x@acme.com>'
    );

    expect(requests[0]?.url).toBe(`${GRAPH}/me/messages/parent-1/createReply`);
    expect(bodyOf(requests[0]?.init).message).toMatchObject({ body: { content: 'Free Friday?' } });
  });

  it('refuses a reply it cannot thread, before calling Microsoft', async () => {
    const { fetch, requests } = scriptedFetch([]);
    const reply = outboundEmailSchema.parse({ ...email, replyTo: { parentMessageId: '<p@example.com>' } });

    const error = await createGraphAdapter({ tokens: tokens(), fetch })
      .send(recordingContext(oneMailbox, secret), reply, '<x@acme.com>')
      .catch((thrown: unknown) => thrown);

    expect((error as SendFailure).kind).toBe('rejected');
    expect(requests).toHaveLength(0);
  });

  it('sends a whole-company mailbox with the organisation token and no secret', async () => {
    const { fetch, requests } = scriptedFetch([json(201, draft), new Response(null, { status: 202 })]);
    const context = recordingContext(orgMailbox);

    await createGraphAdapter({ tokens: tokens(), fetch }).send(context, email, '<x@acme.com>');

    expect(requests[0]?.url).toBe(`${GRAPH}/users/jane%40acme.com/messages`);
    expect(headerOf(requests[0], 'authorization')).toBe('Bearer org-token-tenant-1');
    expect(context.opened).toBe(0);
  });

  it.each([
    ['a throttled draft', [json(429, {})], 'not_sent'],
    ['a server error creating the draft', [json(503, {})], 'not_sent'],
    ['a server error on the send call', [json(201, draft), json(503, {})], 'ambiguous'],
    ['a throttled send call', [json(201, draft), json(429, {})], 'not_sent'],
    [
      'a dropped connection on the send call',
      [json(201, draft), Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })],
      'ambiguous',
    ],
    [
      'a revoked permission',
      [json(403, { error: { code: 'ErrorAccessDenied', message: 'Access is denied.' } })],
      'auth_failed',
    ],
  ] as const)('classifies %s as %s', async (_case, replies, kind) => {
    const { fetch } = scriptedFetch([...replies]);

    const error = await createGraphAdapter({ tokens: tokens(), fetch })
      .send(recordingContext(oneMailbox, secret), email, '<x@acme.com>')
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(SendFailure);
    expect((error as SendFailure).kind).toBe(kind);
  });
});
