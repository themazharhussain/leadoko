import { HTTP_CALL_TIMEOUT_MS } from '../limits.js';
import { classifyFetchError, classifyHttpReply, type HttpStage } from '../send-errors.js';

// One JSON call to Gmail or Graph, with every failure classified by whether the email could have gone out.

export type Fetch = typeof fetch;

export type ProviderCall = {
  method: 'GET' | 'POST' | 'PATCH';
  url: string;
  token: string;
  body?: unknown;
  headers?: Record<string, string>;
};

/** The reply's JSON, or {} for an empty or unreadable success: the call worked even if its answer cannot be read. */
export async function callProvider(
  fetcher: Fetch,
  call: ProviderCall,
  stage: HttpStage
): Promise<Record<string, unknown>> {
  const response = await requestProvider(fetcher, call, stage);
  if (!response.ok) throw classifyHttpReply(response.status, await response.text().catch(() => ''), stage);
  return parseObject(await response.text().catch(() => ''));
}

/** The raw reply, for a caller that treats some error statuses itself. Only a failed connection throws. */
export async function requestProvider(fetcher: Fetch, call: ProviderCall, stage: HttpStage): Promise<Response> {
  try {
    return await fetcher(call.url, {
      method: call.method,
      headers: {
        authorization: `Bearer ${call.token}`,
        ...(call.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...call.headers,
      },
      ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
      signal: AbortSignal.timeout(HTTP_CALL_TIMEOUT_MS),
    });
  } catch (error) {
    throw classifyFetchError(error, stage);
  }
}

/** A JSON object from a reply body; anything else is {}. Replies are untrusted shapes. */
export function parseObject(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = text ? JSON.parse(text) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** A string field from a provider reply, or undefined. Replies are untrusted shapes. */
export function stringField(reply: Record<string, unknown>, field: string): string | undefined {
  const value = reply[field];
  return typeof value === 'string' && value ? value : undefined;
}
