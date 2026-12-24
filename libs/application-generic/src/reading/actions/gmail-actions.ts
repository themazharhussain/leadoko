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

// Google whole company (docs/reading.md, Seed actions): labels are the folders. Each action reads the message's
// labels and our hidden header first, then changes only what is still needed with one messages.modify.

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';

export type GmailActionsDeps = {
  // An access token acting as this address (the same delegated token sending and reading use).
  accessToken: (address: string) => Promise<string>;
  fetch: Fetch;
};

type Labels = Set<string>;
type Change = { addLabelIds?: string[]; removeLabelIds?: string[] };

const NOT_FOUND: ActionOutcome = { result: 'not_found' };
const ALREADY: ActionOutcome = { result: 'already_done' };

export function createGmailActions(deps: GmailActionsDeps): MailActions {
  const act = async (
    address: string,
    target: ActionTarget,
    decide: (labels: Labels, token: string) => Promise<Change | ActionOutcome>
  ): Promise<ActionOutcome> => {
    const token = await deps.accessToken(address);
    const labels = await labelsOf(deps.fetch, token, target);
    // In the bin counts as gone: putting it back would undo what the person did.
    if (!labels || labels.has('TRASH')) return NOT_FOUND;
    const change = await decide(labels, token);
    if ('result' in change) return change;
    return modify(deps.fetch, token, target.providerMessageId, change);
  };

  return {
    rescue: (context, target) =>
      act(context.mailbox.address, target, async (labels) => {
        if (!labels.has('SPAM')) return ALREADY;
        return { addLabelIds: ['INBOX'], removeLabelIds: ['SPAM'] };
      }),
    markRead: (context, target) =>
      act(context.mailbox.address, target, async (labels) =>
        labels.has('UNREAD') ? { removeLabelIds: ['UNREAD'] } : ALREADY
      ),
    file: (context, target) =>
      act(context.mailbox.address, target, async (labels, token) => {
        // Still in spam (not rescued): filing it would take it out of spam without the rescue.
        if (labels.has('SPAM')) return NOT_FOUND;
        const folder = await warmupLabelId(deps.fetch, token, folderNameOf(target));
        if (labels.has(folder) && !labels.has('INBOX')) return ALREADY;
        if (!labels.has('INBOX')) return NOT_FOUND;
        return { addLabelIds: [folder], removeLabelIds: ['INBOX'] };
      }),
    markImportant: (context, target) =>
      act(context.mailbox.address, target, async (labels) => addLabel(labels, 'IMPORTANT')),
    star: (context, target) => act(context.mailbox.address, target, async (labels) => addLabel(labels, 'STARRED')),
    // Not through act(): there, being in the bin means gone; here it means done.
    bin: async (context, target) => {
      const token = await deps.accessToken(context.mailbox.address);
      const labels = await labelsOf(deps.fetch, token, target);
      if (!labels) return NOT_FOUND;
      if (labels.has('TRASH')) return ALREADY;
      const reply = await callJson(deps.fetch, {
        method: 'POST',
        url: `${messageUrl(target.providerMessageId)}/trash`,
        token,
      });
      if (reply.status === 404) return NOT_FOUND;
      if (!reply.ok) failWith(reply);
      return { result: 'done' };
    },
  };
}

/** One system label added, wherever the message is now; already there changes nothing. */
function addLabel(labels: Labels, label: 'IMPORTANT' | 'STARRED'): Change | ActionOutcome {
  return labels.has(label) ? ALREADY : { addLabelIds: [label] };
}

/** The message's labels, or undefined when it is gone or is not the warm-up email we stored. */
async function labelsOf(fetcher: Fetch, token: string, target: ActionTarget): Promise<Labels | undefined> {
  const query = new URLSearchParams({ format: 'metadata', metadataHeaders: REF_CODE_HEADER });
  const reply = await callJson(fetcher, {
    method: 'GET',
    url: `${messageUrl(target.providerMessageId)}?${query}`,
    token,
  });
  // 404 gone, or 400 for an id Gmail no longer knows.
  if (reply.status === 404 || reply.status === 400) return undefined;
  if (!reply.ok) failWith(reply);
  const headers = objectsIn((reply.json.payload ?? {}) as Record<string, unknown>, 'headers');
  const refCode = headerLookup(headers as { name?: string; value?: string }[])(REF_CODE_HEADER);
  if (isOtherMessage(refCode, target)) return undefined;
  const labelIds = Array.isArray(reply.json.labelIds) ? reply.json.labelIds : [];
  return new Set(labelIds.filter((label): label is string => typeof label === 'string'));
}

async function modify(fetcher: Fetch, token: string, id: string, change: Change): Promise<ActionOutcome> {
  const reply = await callJson(fetcher, { method: 'POST', url: `${messageUrl(id)}/modify`, token, body: change });
  // Deleted between the read and the change: nothing left to do.
  if (reply.status === 404) return NOT_FOUND;
  if (!reply.ok) failWith(reply);
  return { result: 'done' };
}

/** The id of the label warm-up email is filed under (its topic folder), created the first time it is needed. */
export async function warmupLabelId(fetcher: Fetch, token: string, name = WARMUP_FOLDER_NAME): Promise<string> {
  const existing = await findLabel(fetcher, token, name);
  if (existing) return existing;
  const body = { name, labelListVisibility: 'labelShow', messageListVisibility: 'show' };
  const created = await callJson(fetcher, { method: 'POST', url: `${GMAIL}/labels`, token, body });
  const id = created.ok ? stringField(created.json, 'id') : undefined;
  if (id) return id;
  // 409: another action created it a moment ago.
  if (created.status === 409) {
    const raced = await findLabel(fetcher, token, name);
    if (raced) return raced;
  }
  return failWith(created);
}

async function findLabel(fetcher: Fetch, token: string, name: string): Promise<string | undefined> {
  const reply = await callJson(fetcher, { method: 'GET', url: `${GMAIL}/labels`, token });
  if (!reply.ok) failWith(reply);
  const wanted = name.toLowerCase();
  const label = objectsIn(reply.json, 'labels').find((item) => stringField(item, 'name')?.toLowerCase() === wanted);
  return label ? stringField(label, 'id') : undefined;
}

function messageUrl(id: string): string {
  return `${GMAIL}/messages/${encodeURIComponent(id)}`;
}
