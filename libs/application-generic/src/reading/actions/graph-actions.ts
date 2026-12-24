import { type GraphTokens, graphAccessFor } from '../../sending/adapters/graph-tokens.js';
import { type Fetch, stringField } from '../../sending/adapters/http-call.js';
import { WARMUP_FOLDER_NAME } from '../../warmup/shared/limits.js';
import { headerLookup, REF_CODE_HEADER } from '../headers.js';
import { callJson, failWith, objectsIn } from '../readers/http-read.js';
import {
  type ActionOutcome,
  type ActionTarget,
  folderNameOf,
  isOtherMessage,
  type MailActions,
} from './mail-actions.js';

// Microsoft one mailbox and whole company (docs/reading.md, Seed actions). The stored id is immutable, so it still
// finds the message after a move. Each action reads the message's folder, read state, importance and flag first,
// then changes only what is still needed.

// Immutable ids, as reading and sending use, so a move never changes the id we hold.
const IMMUTABLE_IDS = { prefer: 'IdType="ImmutableId"' };
const NOT_FOUND: ActionOutcome = { result: 'not_found' };
const ALREADY: ActionOutcome = { result: 'already_done' };
const DONE: ActionOutcome = { result: 'done' };

export type GraphActionsDeps = { tokens: GraphTokens; fetch: Fetch };

type Access = { fetch: Fetch; token: string; base: string };
type GraphMessage = { parentFolderId: string; isRead: boolean; importance?: string; flagStatus?: string };

export function createGraphActions(deps: GraphActionsDeps): MailActions {
  const open = async (context: Parameters<MailActions['rescue']>[0], target: ActionTarget) => {
    const { token, base } = await graphAccessFor(context, deps.tokens);
    const access: Access = { fetch: deps.fetch, token, base };
    return { access, message: await messageOf(access, target) };
  };

  return {
    async rescue(context, target) {
      const { access, message } = await open(context, target);
      if (!message) return NOT_FOUND;
      if (message.parentFolderId !== (await folderId(access, 'junkemail'))) {
        // Already in the inbox, or the person put it somewhere else, which we leave alone.
        return message.parentFolderId === (await folderId(access, 'inbox')) ? ALREADY : NOT_FOUND;
      }
      return move(access, target, 'inbox');
    },

    async markRead(context, target) {
      const { access, message } = await open(context, target);
      if (!message) return NOT_FOUND;
      if (message.isRead) return ALREADY;
      return patch(access, target, { isRead: true });
    },

    async file(context, target) {
      const { access, message } = await open(context, target);
      if (!message) return NOT_FOUND;
      const folder = await warmupFolderId(access, folderNameOf(target));
      if (message.parentFolderId === folder) return ALREADY;
      // Only from the inbox: still in junk means not rescued, anywhere else is the person's choice.
      if (message.parentFolderId !== (await folderId(access, 'inbox'))) return NOT_FOUND;
      return move(access, target, folder);
    },

    async bin(context, target) {
      const { access, message } = await open(context, target);
      if (!message) return NOT_FOUND;
      if (message.parentFolderId === (await folderId(access, 'deleteditems'))) return ALREADY;
      return move(access, target, 'deleteditems');
    },

    async markImportant(context, target) {
      const { access, message } = await open(context, target);
      if (!message) return NOT_FOUND;
      if (message.importance === 'high') return ALREADY;
      return patch(access, target, { importance: 'high' });
    },

    async star(context, target) {
      const { access, message } = await open(context, target);
      if (!message) return NOT_FOUND;
      // Already flagged, or flagged and completed by the person: either way it is not ours to flag again.
      if (message.flagStatus === 'flagged' || message.flagStatus === 'complete') return ALREADY;
      return patch(access, target, { flag: { flagStatus: 'flagged' } });
    },
  };
}

/** The message's folder, read state, importance and flag, or undefined when it is gone or is not ours. */
async function messageOf(access: Access, target: ActionTarget): Promise<GraphMessage | undefined> {
  const url = `${messageUrl(access, target)}?$select=parentFolderId,isRead,importance,flag,internetMessageHeaders`;
  const reply = await callJson(access.fetch, { method: 'GET', url, token: access.token, headers: IMMUTABLE_IDS });
  // 404 gone; 400 an id Graph no longer accepts (ErrorInvalidIdMalformed).
  if (reply.status === 404 || reply.status === 400) return undefined;
  if (!reply.ok) failWith(reply);
  const headers = objectsIn(reply.json, 'internetMessageHeaders') as { name?: string; value?: string }[];
  if (isOtherMessage(headerLookup(headers)(REF_CODE_HEADER), target)) return undefined;
  const parentFolderId = stringField(reply.json, 'parentFolderId');
  // Without its folder we cannot tell spam from the inbox, so it is left alone.
  if (!parentFolderId) return undefined;
  const flag = reply.json.flag;
  return {
    parentFolderId,
    isRead: reply.json.isRead === true,
    importance: stringField(reply.json, 'importance'),
    flagStatus:
      flag && typeof flag === 'object' ? stringField(flag as Record<string, unknown>, 'flagStatus') : undefined,
  };
}

/** One change to the message's own properties, by its immutable id. */
async function patch(access: Access, target: ActionTarget, body: Record<string, unknown>): Promise<ActionOutcome> {
  const reply = await callJson(access.fetch, {
    method: 'PATCH',
    url: messageUrl(access, target),
    token: access.token,
    body,
    headers: IMMUTABLE_IDS,
  });
  if (reply.status === 404) return NOT_FOUND;
  if (!reply.ok) failWith(reply);
  return DONE;
}

async function move(access: Access, target: ActionTarget, destinationId: string): Promise<ActionOutcome> {
  const reply = await callJson(access.fetch, {
    method: 'POST',
    url: `${messageUrl(access, target)}/move`,
    token: access.token,
    body: { destinationId },
    headers: IMMUTABLE_IDS,
  });
  if (reply.status === 404) return NOT_FOUND;
  if (!reply.ok) failWith(reply);
  return DONE;
}

/** A well-known folder's id, to compare with a message's parentFolderId. */
async function folderId(
  access: Access,
  wellKnown: 'inbox' | 'junkemail' | 'deleteditems'
): Promise<string | undefined> {
  const url = `${access.base}/mailFolders/${wellKnown}?$select=id`;
  const reply = await callJson(access.fetch, { method: 'GET', url, token: access.token });
  if (!reply.ok) failWith(reply);
  return stringField(reply.json, 'id');
}

/** The id of the folder warm-up email is filed in (its topic folder), created at the top level when first needed. */
export async function warmupFolderId(access: Access, name = WARMUP_FOLDER_NAME): Promise<string> {
  const existing = await findWarmupFolder(access, name);
  if (existing) return existing;
  const url = `${access.base}/mailFolders`;
  const body = { displayName: name };
  const created = await callJson(access.fetch, { method: 'POST', url, token: access.token, body });
  const id = created.ok ? stringField(created.json, 'id') : undefined;
  if (id) return id;
  // 409 ErrorFolderExists: another action created it a moment ago.
  if (created.status === 409) {
    const raced = await findWarmupFolder(access, name);
    if (raced) return raced;
  }
  return failWith(created);
}

async function findWarmupFolder(access: Access, name: string): Promise<string | undefined> {
  // OData quotes a single quote by doubling it.
  const query = new URLSearchParams({
    $filter: `displayName eq '${name.replace(/'/g, "''")}'`,
    $select: 'id,displayName',
  });
  const reply = await callJson(access.fetch, {
    method: 'GET',
    url: `${access.base}/mailFolders?${query}`,
    token: access.token,
  });
  if (!reply.ok) failWith(reply);
  const [folder] = objectsIn(reply.json, 'value');
  return folder ? stringField(folder, 'id') : undefined;
}

function messageUrl(access: Access, target: ActionTarget): string {
  return `${access.base}/messages/${encodeURIComponent(target.providerMessageId)}`;
}
