import { json, recordingContext, scriptedFetch } from '@leadoko/testing/sending';
import { describe, expect, it } from 'vitest';
import { SendFailure } from '../../sending/send-errors.js';
import { createGmailActions } from './gmail-actions.js';
import type { ActionTarget } from './mail-actions.js';

const mailbox = { id: 'm1', address: 'seed@seeds.example', provider: 'google', auth: 'delegation' } as const;
const target: ActionTarget = { providerMessageId: 'g-1', warmupToken: 'tok-1', messageId: '<w1@client.com>' };
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';

const message = (labelIds: string[], refCode = 'tok-1') =>
  json(200, { id: 'g-1', labelIds, payload: { headers: [{ name: 'X-Ref-Code', value: refCode }] } });

function actionsWith(replies: (Response | Error)[]) {
  const scripted = scriptedFetch(replies);
  const tokens: string[] = [];
  const actions = createGmailActions({
    accessToken: async (address) => {
      tokens.push(address);
      return 'token-1';
    },
    fetch: scripted.fetch,
  });
  return { actions, requests: scripted.requests, tokens, context: recordingContext(mailbox) };
}

const bodyOf = (request: { init: RequestInit } | undefined) => JSON.parse(String(request?.init.body));

describe('Gmail seed actions', () => {
  it('rescues: reads the labels and our header, then moves SPAM to INBOX on that one message', async () => {
    const { actions, requests, tokens, context } = actionsWith([message(['SPAM', 'UNREAD']), json(200, {})]);

    expect(await actions.rescue(context, target)).toEqual({ result: 'done' });
    expect(tokens).toEqual(['seed@seeds.example']);
    expect(requests[0]?.url).toBe(`${GMAIL}/messages/g-1?format=metadata&metadataHeaders=X-Ref-Code`);
    expect(requests[1]?.url).toBe(`${GMAIL}/messages/g-1/modify`);
    expect(bodyOf(requests[1])).toEqual({ addLabelIds: ['INBOX'], removeLabelIds: ['SPAM'] });
  });

  it('does nothing to an email already out of spam', async () => {
    const { actions, requests, context } = actionsWith([message(['INBOX', 'UNREAD'])]);

    expect(await actions.rescue(context, target)).toEqual({ result: 'already_done' });
    expect(requests).toHaveLength(1);
  });

  it('marks read by removing UNREAD, and leaves an already-read email alone', async () => {
    const first = actionsWith([message(['INBOX', 'UNREAD']), json(200, {})]);
    expect(await first.actions.markRead(first.context, target)).toEqual({ result: 'done' });
    expect(bodyOf(first.requests[1])).toEqual({ removeLabelIds: ['UNREAD'] });

    const second = actionsWith([message(['INBOX'])]);
    expect(await second.actions.markRead(second.context, target)).toEqual({ result: 'already_done' });
  });

  it('treats a deleted or binned message as not found, never as an error', async () => {
    const gone = actionsWith([json(404, { error: { code: 404, message: 'Requested entity was not found.' } })]);
    expect(await gone.actions.rescue(gone.context, target)).toEqual({ result: 'not_found' });

    const binned = actionsWith([message(['TRASH', 'SPAM'])]);
    expect(await binned.actions.rescue(binned.context, target)).toEqual({ result: 'not_found' });

    const deletedMidway = actionsWith([message(['SPAM']), json(404, { error: { message: 'Not Found' } })]);
    expect(await deletedMidway.actions.rescue(deletedMidway.context, target)).toEqual({ result: 'not_found' });
  });

  it('never touches a message whose header names another token', async () => {
    const { actions, requests, context } = actionsWith([message(['SPAM'], 'someone-else')]);

    expect(await actions.rescue(context, target)).toEqual({ result: 'not_found' });
    expect(requests).toHaveLength(1);
  });

  it('files into the warm-up label, creating it the first time', async () => {
    const { actions, requests, context } = actionsWith([
      message(['INBOX']),
      json(200, { labels: [{ id: 'INBOX', name: 'INBOX' }] }),
      json(200, { id: 'Label_9', name: 'Warm-up' }),
      json(200, {}),
    ]);

    expect(await actions.file(context, target)).toEqual({ result: 'done' });
    expect(requests[2]?.url).toBe(`${GMAIL}/labels`);
    expect(bodyOf(requests[2])).toMatchObject({ name: 'Warm-up' });
    expect(bodyOf(requests[3])).toEqual({ addLabelIds: ['Label_9'], removeLabelIds: ['INBOX'] });
  });

  it('reuses the label when another action created it at the same moment (409)', async () => {
    const { actions, requests, context } = actionsWith([
      message(['INBOX']),
      json(200, { labels: [] }),
      json(409, { error: { code: 409, message: 'Label name exists or conflicts' } }),
      json(200, { labels: [{ id: 'Label_9', name: 'warm-up' }] }),
      json(200, {}),
    ]);

    expect(await actions.file(context, target)).toEqual({ result: 'done' });
    expect(bodyOf(requests[4])).toEqual({ addLabelIds: ['Label_9'], removeLabelIds: ['INBOX'] });
  });

  it('does not file an email still in spam, and knows one already filed', async () => {
    const spam = actionsWith([message(['SPAM'])]);
    expect(await spam.actions.file(spam.context, target)).toEqual({ result: 'not_found' });

    const filed = actionsWith([message(['Label_9']), json(200, { labels: [{ id: 'Label_9', name: 'Warm-up' }] })]);
    expect(await filed.actions.file(filed.context, target)).toEqual({ result: 'already_done' });
  });

  it('marks important by adding IMPORTANT, and stars by adding STARRED, to that one message only', async () => {
    const important = actionsWith([message(['INBOX', 'UNREAD']), json(200, {})]);
    expect(await important.actions.markImportant(important.context, target)).toEqual({ result: 'done' });
    expect(important.requests[0]?.url).toBe(`${GMAIL}/messages/g-1?format=metadata&metadataHeaders=X-Ref-Code`);
    expect(important.requests[1]?.url).toBe(`${GMAIL}/messages/g-1/modify`);
    expect(bodyOf(important.requests[1])).toEqual({ addLabelIds: ['IMPORTANT'] });

    const star = actionsWith([message(['Label_9']), json(200, {})]);
    expect(await star.actions.star(star.context, target)).toEqual({ result: 'done' });
    expect(bodyOf(star.requests[1])).toEqual({ addLabelIds: ['STARRED'] });
  });

  it('leaves an email already important or starred alone', async () => {
    const important = actionsWith([message(['INBOX', 'IMPORTANT'])]);
    expect(await important.actions.markImportant(important.context, target)).toEqual({ result: 'already_done' });
    expect(important.requests).toHaveLength(1);

    const star = actionsWith([message(['INBOX', 'STARRED'])]);
    expect(await star.actions.star(star.context, target)).toEqual({ result: 'already_done' });
    expect(star.requests).toHaveLength(1);
  });

  it('does not mark important or star a deleted, binned or foreign message', async () => {
    const gone = actionsWith([json(404, { error: { code: 404, message: 'Requested entity was not found.' } })]);
    expect(await gone.actions.markImportant(gone.context, target)).toEqual({ result: 'not_found' });

    const binned = actionsWith([message(['TRASH'])]);
    expect(await binned.actions.star(binned.context, target)).toEqual({ result: 'not_found' });

    const foreign = actionsWith([message(['INBOX'], 'someone-else')]);
    expect(await foreign.actions.star(foreign.context, target)).toEqual({ result: 'not_found' });
    expect(foreign.requests).toHaveLength(1);

    const deletedMidway = actionsWith([message(['INBOX']), json(404, { error: { message: 'Not Found' } })]);
    expect(await deletedMidway.actions.markImportant(deletedMidway.context, target)).toEqual({ result: 'not_found' });
  });

  it('classifies a refused token as auth_failed and an outage as retryable', async () => {
    const refused = actionsWith([json(401, { error: { message: 'Invalid Credentials' } })]);
    await expect(refused.actions.markRead(refused.context, target)).rejects.toMatchObject({ kind: 'auth_failed' });

    const outage = actionsWith([message(['SPAM']), json(503, { error: { message: 'Backend Error' } })]);
    const failure = await outage.actions.rescue(outage.context, target).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(SendFailure);
    expect(failure).toMatchObject({ kind: 'not_sent', serverText: '503 Backend Error' });
  });
});
