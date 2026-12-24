import { headerOf, json, recordingContext, scriptedFetch } from '@leadoko/testing/sending';
import { describe, expect, it } from 'vitest';
import { createGraphActions } from './graph-actions.js';
import type { ActionTarget } from './mail-actions.js';

const ME = 'https://graph.microsoft.com/v1.0/me';
const mailbox = { id: 'm1', address: 'seed@seeds.example', provider: 'microsoft', auth: 'oauth' } as const;
const secret = { kind: 'microsoft_oauth', refreshToken: 'refresh-1' } as const;
const target: ActionTarget = { providerMessageId: 'AAkALg==/id+1', warmupToken: 'tok-1' };
const MESSAGE_URL = `${ME}/messages/${encodeURIComponent('AAkALg==/id+1')}`;

const message = (
  parentFolderId: string,
  isRead = false,
  refCode: string | null = 'tok-1',
  extra: { importance?: string; flag?: { flagStatus: string } } = {}
) =>
  json(200, {
    parentFolderId,
    isRead,
    importance: 'normal',
    flag: { flagStatus: 'notFlagged' },
    ...extra,
    internetMessageHeaders: refCode === null ? [] : [{ name: 'X-Ref-Code', value: refCode }],
  });
const folder = (id: string) => json(200, { id });

function actionsWith(replies: (Response | Error)[]) {
  const scripted = scriptedFetch(replies);
  const actions = createGraphActions({
    tokens: {
      mailbox: async () => 'access-1',
      organisation: async () => 'org-token',
    },
    fetch: scripted.fetch,
  });
  return { actions, requests: scripted.requests, context: recordingContext(mailbox, secret) };
}

const bodyOf = (request: { init: RequestInit } | undefined) => JSON.parse(String(request?.init.body));

describe('Graph seed actions', () => {
  it('rescues: checks the message is in Junk Email, then moves it to the inbox by its immutable id', async () => {
    const { actions, requests, context } = actionsWith([message('junk-id'), folder('junk-id'), json(201, {})]);

    expect(await actions.rescue(context, target)).toEqual({ result: 'done' });
    expect(requests[0]?.url).toBe(
      `${MESSAGE_URL}?$select=parentFolderId,isRead,importance,flag,internetMessageHeaders`
    );
    expect(headerOf(requests[0], 'prefer')).toBe('IdType="ImmutableId"');
    expect(requests[1]?.url).toBe(`${ME}/mailFolders/junkemail?$select=id`);
    expect(requests[2]?.url).toBe(`${MESSAGE_URL}/move`);
    expect(bodyOf(requests[2])).toEqual({ destinationId: 'inbox' });
  });

  it('knows an email already in the inbox, and leaves one the person filed elsewhere alone', async () => {
    const inInbox = actionsWith([message('inbox-id'), folder('junk-id'), folder('inbox-id')]);
    expect(await inInbox.actions.rescue(inInbox.context, target)).toEqual({ result: 'already_done' });

    const elsewhere = actionsWith([message('archive-id'), folder('junk-id'), folder('inbox-id')]);
    expect(await elsewhere.actions.rescue(elsewhere.context, target)).toEqual({ result: 'not_found' });
    expect(elsewhere.requests).toHaveLength(3);
  });

  it('marks read with PATCH isRead, once', async () => {
    const unread = actionsWith([message('inbox-id'), json(200, { isRead: true })]);
    expect(await unread.actions.markRead(unread.context, target)).toEqual({ result: 'done' });
    expect(unread.requests[1]?.init.method).toBe('PATCH');
    expect(bodyOf(unread.requests[1])).toEqual({ isRead: true });

    const read = actionsWith([message('inbox-id', true)]);
    expect(await read.actions.markRead(read.context, target)).toEqual({ result: 'already_done' });
  });

  it('marks important with PATCH importance high, and stars with PATCH flag flagged, by immutable id', async () => {
    const important = actionsWith([message('inbox-id'), json(200, {})]);
    expect(await important.actions.markImportant(important.context, target)).toEqual({ result: 'done' });
    expect(important.requests[1]?.url).toBe(MESSAGE_URL);
    expect(important.requests[1]?.init.method).toBe('PATCH');
    expect(headerOf(important.requests[1], 'prefer')).toBe('IdType="ImmutableId"');
    expect(bodyOf(important.requests[1])).toEqual({ importance: 'high' });

    const star = actionsWith([message('warm-id', true), json(200, {})]);
    expect(await star.actions.star(star.context, target)).toEqual({ result: 'done' });
    expect(bodyOf(star.requests[1])).toEqual({ flag: { flagStatus: 'flagged' } });
  });

  it('leaves an email already high importance, flagged, or flagged and completed alone', async () => {
    const important = actionsWith([message('inbox-id', false, 'tok-1', { importance: 'high' })]);
    expect(await important.actions.markImportant(important.context, target)).toEqual({ result: 'already_done' });
    expect(important.requests).toHaveLength(1);

    for (const flagStatus of ['flagged', 'complete']) {
      const star = actionsWith([message('inbox-id', false, 'tok-1', { flag: { flagStatus } })]);
      expect(await star.actions.star(star.context, target)).toEqual({ result: 'already_done' });
      expect(star.requests).toHaveLength(1);
    }
  });

  it('does not mark important or star a deleted or foreign message', async () => {
    const gone = actionsWith([json(404, { error: { code: 'ErrorItemNotFound', message: 'Not found.' } })]);
    expect(await gone.actions.star(gone.context, target)).toEqual({ result: 'not_found' });

    const foreign = actionsWith([message('inbox-id', false, 'someone-else')]);
    expect(await foreign.actions.markImportant(foreign.context, target)).toEqual({ result: 'not_found' });
    expect(foreign.requests).toHaveLength(1);

    const midway = actionsWith([message('inbox-id'), json(404, { error: { code: 'ErrorItemNotFound' } })]);
    expect(await midway.actions.markImportant(midway.context, target)).toEqual({ result: 'not_found' });
  });

  it('treats a deleted message as not found, including one deleted between the check and the change', async () => {
    const gone = actionsWith([json(404, { error: { code: 'ErrorItemNotFound', message: 'Not found.' } })]);
    expect(await gone.actions.markRead(gone.context, target)).toEqual({ result: 'not_found' });

    const midway = actionsWith([
      message('junk-id'),
      folder('junk-id'),
      json(404, { error: { code: 'ErrorItemNotFound' } }),
    ]);
    expect(await midway.actions.rescue(midway.context, target)).toEqual({ result: 'not_found' });
  });

  it('never touches a message whose header names another token; a missing header trusts the stored id', async () => {
    const other = actionsWith([message('junk-id', false, 'someone-else')]);
    expect(await other.actions.rescue(other.context, target)).toEqual({ result: 'not_found' });
    expect(other.requests).toHaveLength(1);

    const internal = actionsWith([message('inbox-id', false, null), json(200, {})]);
    expect(await internal.actions.markRead(internal.context, target)).toEqual({ result: 'done' });
  });

  it('files from the inbox into the warm-up folder, creating it the first time', async () => {
    const { actions, requests, context } = actionsWith([
      message('inbox-id'),
      json(200, { value: [] }),
      json(201, { id: 'warm-id', displayName: 'Warm-up' }),
      folder('inbox-id'),
      json(201, {}),
    ]);

    expect(await actions.file(context, target)).toEqual({ result: 'done' });
    expect(new URL(requests[1]?.url ?? '').searchParams.get('$filter')).toBe("displayName eq 'Warm-up'");
    expect(bodyOf(requests[2])).toEqual({ displayName: 'Warm-up' });
    expect(bodyOf(requests[4])).toEqual({ destinationId: 'warm-id' });
  });

  it('does not file an email still in Junk Email, and knows one already filed', async () => {
    const junk = actionsWith([message('junk-id'), json(200, { value: [{ id: 'warm-id' }] }), folder('inbox-id')]);
    expect(await junk.actions.file(junk.context, target)).toEqual({ result: 'not_found' });

    const filed = actionsWith([message('warm-id'), json(200, { value: [{ id: 'warm-id' }] })]);
    expect(await filed.actions.file(filed.context, target)).toEqual({ result: 'already_done' });
  });

  it('uses /users/{address} with the organisation token for a whole-company mailbox', async () => {
    const company = { ...mailbox, auth: 'delegation', tenantId: 'tenant-1' } as const;
    const scripted = scriptedFetch([message('inbox-id', true)]);
    const actions = createGraphActions({
      tokens: { mailbox: async () => '', organisation: async () => 'org-token' },
      fetch: scripted.fetch,
    });

    await actions.markRead(recordingContext(company), target);
    expect(scripted.requests[0]?.url).toContain('/users/seed%40seeds.example/messages/');
    expect(headerOf(scripted.requests[0], 'authorization')).toBe('Bearer org-token');
  });

  it('classifies a refused token as auth_failed', async () => {
    const { actions, context } = actionsWith([json(401, { error: { code: 'InvalidAuthenticationToken' } })]);
    await expect(actions.rescue(context, target)).rejects.toMatchObject({ kind: 'auth_failed' });
  });
});
