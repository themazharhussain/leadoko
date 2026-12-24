import type { MailboxSecret } from '@leadoko/application-generic/mailboxes/mailbox-secret';
import type { SendContext, SendingMailbox } from '@leadoko/application-generic/sending/adapters/adapter';

// Shared by the sending tests (unit and e2e): a send context that records what an adapter did with the login.

export type RecordingContext = SendContext & { opened: number; saved: MailboxSecret[]; recordedIds: string[] };

export function recordingContext(mailbox: SendingMailbox, secret?: MailboxSecret): RecordingContext {
  const context: RecordingContext = {
    mailbox,
    opened: 0,
    saved: [],
    recordedIds: [],
    openSecret: () => {
      context.opened += 1;
      if (!secret) throw new Error('This mailbox has no secret');
      return secret;
    },
    saveSecret: async (next) => {
      context.saved.push(next);
    },
    reloadSecret: async () => context.openSecret(),
    recordMessageId: async (id) => {
      context.recordedIds.push(id);
    },
  };
  return context;
}

/** A fetch that answers from a script, in order, and keeps every request. */
export function scriptedFetch(replies: (Response | Error)[]) {
  const requests: { url: string; init: RequestInit }[] = [];
  const fetcher = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    requests.push({ url: String(url), init: init ?? {} });
    const reply = replies.shift();
    if (!reply) throw new Error(`Unexpected request to ${String(url)}`);
    if (reply instanceof Error) throw reply;
    return reply;
  };
  return { fetch: fetcher as typeof fetch, requests };
}

export function json(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** One header of a recorded request. */
export function headerOf(request: { init: RequestInit } | undefined, name: string): string | undefined {
  return (request?.init.headers as Record<string, string> | undefined)?.[name];
}
