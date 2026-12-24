import { type Fetch, type ProviderCall, parseObject, requestProvider } from '../../sending/adapters/http-call.js';
import { classifyHttpReply } from '../../sending/send-errors.js';

// Calls to Gmail and Graph that send no email: the readers' GETs and the seed actions. None of them sends anything,
// so every failure is classified as "before send": an auth failure stops the mailbox, anything else is retried.

export type ReadReply = { status: number; ok: boolean; text: string; json: Record<string, unknown> };

/** The reply whatever its status, so the caller can handle 404 and 410 itself. Only a failed connection throws. */
export async function getJson(fetcher: Fetch, url: string, token: string, headers?: Record<string, string>) {
  return callJson(fetcher, { method: 'GET', url, token, headers });
}

/**
 * Any call that sends no email (a read, or a seed action such as a move), with the reply whatever its status. Its
 * failures are classified "before send": nothing reaches a recipient, so a server error is safe to retry.
 */
export async function callJson(fetcher: Fetch, call: ProviderCall): Promise<ReadReply> {
  const response = await requestProvider(fetcher, call, 'before_send');
  const text = await response.text().catch(() => '');
  return { status: response.status, ok: response.ok, text, json: parseObject(text) };
}

/** Throws the classified failure for a reply the caller did not expect. */
export function failWith(reply: ReadReply): never {
  throw classifyHttpReply(reply.status, reply.text, 'before_send');
}

/** A reply that must succeed. */
export async function getOk(fetcher: Fetch, url: string, token: string, headers?: Record<string, string>) {
  const reply = await getJson(fetcher, url, token, headers);
  if (!reply.ok) failWith(reply);
  return reply.json;
}

/** One message's details, or undefined when that message cannot be read (gone, refused). A refused login throws. */
export async function getIfReadable(fetcher: Fetch, url: string, token: string, headers?: Record<string, string>) {
  const reply = await getJson(fetcher, url, token, headers);
  if (reply.ok) return reply.json;
  const failure = classifyHttpReply(reply.status, reply.text, 'before_send');
  // Only a definite 4xx is about this message. A rate limit or an outage stops the run, and the next one reads it.
  if (failure.kind !== 'rejected') throw failure;
  return undefined;
}

/**
 * The first `maxBytes` of a body, read as a stream and cut off there, so a large message is never downloaded.
 * Undefined when that one message cannot be read; only a refused login throws.
 */
export async function getCappedText(
  fetcher: Fetch,
  url: string,
  token: string,
  maxBytes: number,
  headers?: Record<string, string>
): Promise<string | undefined> {
  const response = await requestProvider(fetcher, { method: 'GET', url, token, headers }, 'before_send');
  if (!response.ok) {
    const failure = classifyHttpReply(response.status, await response.text().catch(() => ''), 'before_send');
    if (failure.kind === 'auth_failed') throw failure;
    return undefined;
  }
  return readCapped(response, maxBytes);
}

async function readCapped(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < maxBytes) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  return Buffer.concat(chunks).subarray(0, maxBytes).toString('utf8');
}

/** An array field from an untrusted reply, as objects. */
export function objectsIn(reply: Record<string, unknown>, field: string): Record<string, unknown>[] {
  const value = reply[field];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object');
}
