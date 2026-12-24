import { headerOf, json, recordingContext, scriptedFetch } from '@leadoko/testing/sending';
import { describe, expect, it } from 'vitest';
import { outboundEmailSchema } from '../outbound-email.js';
import { SendFailure } from '../send-errors.js';
import type { SendingMailbox } from './adapter.js';
import { createGmailApiAdapter } from './gmail-api-adapter.js';

const mailbox: SendingMailbox = { id: 'm1', address: 'jane@acme.com', provider: 'google', auth: 'delegation' };
const email = outboundEmailSchema.parse({ to: 'seed@example.com', subject: 'Lunch', text: 'Free Friday?' });
const tokenFor = async (address: string) => `token-for-${address}`;

function sentBody(init: RequestInit): { raw: string; threadId?: string } {
  return JSON.parse(String(init.body)) as { raw: string; threadId?: string };
}

describe('Gmail API adapter', () => {
  it('sends the raw message as the person and reads back the delivered Message-ID', async () => {
    const { fetch, requests } = scriptedFetch([
      json(200, { id: 'g-1', threadId: 't-1' }),
      json(200, { payload: { headers: [{ name: 'Message-Id', value: '<mine@acme.com>' }] } }),
    ]);
    const context = recordingContext(mailbox);

    const sent = await createGmailApiAdapter({ accessToken: tokenFor, fetch }).send(context, email, '<mine@acme.com>');

    expect(sent).toEqual({ messageId: '<mine@acme.com>', providerMessageId: 'g-1', threadId: 't-1' });
    expect(requests[0]?.url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    expect(headerOf(requests[0], 'authorization')).toBe('Bearer token-for-jane@acme.com');
    const raw = Buffer.from(sentBody(requests[0]?.init ?? {}).raw, 'base64url').toString();
    expect(raw).toContain('Message-ID: <mine@acme.com>');
    expect(sentBody(requests[0]?.init ?? {}).threadId).toBeUndefined();
    // Whole-company mailboxes have no secret of their own.
    expect(context.opened).toBe(0);
  });

  it('puts a reply in the Gmail thread with In-Reply-To and References', async () => {
    const { fetch, requests } = scriptedFetch([json(200, { id: 'g-2', threadId: 't-9' }), json(200, {})]);
    const reply = outboundEmailSchema.parse({
      ...email,
      replyTo: { parentMessageId: '<p@example.com>', references: [], gmailThreadId: 't-9' },
    });

    const sent = await createGmailApiAdapter({ accessToken: tokenFor, fetch }).send(
      recordingContext(mailbox),
      reply,
      '<r@acme.com>'
    );

    const body = sentBody(requests[0]?.init ?? {});
    expect(body.threadId).toBe('t-9');
    const raw = Buffer.from(body.raw, 'base64url').toString();
    expect(raw).toContain('In-Reply-To: <p@example.com>');
    expect(raw).toContain('References: <p@example.com>');
    expect(raw).toContain('Subject: Re: Lunch');
    // Reading the Message-ID back failed to find one, so the minted one stands.
    expect(sent.messageId).toBe('<r@acme.com>');
  });

  it.each([
    [429, 'not_sent'],
    [401, 'auth_failed'],
    [400, 'rejected'],
    [500, 'ambiguous'],
  ] as const)('classifies a %i from the send call as %s', async (status, kind) => {
    const { fetch } = scriptedFetch([json(status, { error: { message: 'nope' } })]);

    const error = await createGmailApiAdapter({ accessToken: tokenFor, fetch })
      .send(recordingContext(mailbox), email, '<m@acme.com>')
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(SendFailure);
    expect((error as SendFailure).kind).toBe(kind);
  });

  it('sends nothing when no token can be had', async () => {
    const { fetch, requests } = scriptedFetch([]);
    const accessToken = async () => {
      throw new SendFailure('auth_failed', 'refused', 'unauthorized_client');
    };

    const error = await createGmailApiAdapter({ accessToken, fetch })
      .send(recordingContext(mailbox), email, '<m@acme.com>')
      .catch((thrown: unknown) => thrown);

    expect((error as SendFailure).kind).toBe('auth_failed');
    expect(requests).toHaveLength(0);
  });
});
