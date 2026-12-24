import type { FastifyReply, FastifyRequest } from 'fastify';

// Better Auth speaks the web standard Request/Response; Fastify has its own objects. These two functions are the
// only bridge between them.

const BODYLESS_METHODS = new Set(['GET', 'HEAD']);
// Fastify has already read the body, so its original length no longer applies to the body we rebuild.
const SKIPPED_HEADERS = new Set(['content-length', 'connection', 'transfer-encoding']);

// Headers that say which address a request came from. Better Auth reads them for its own rate limit and for the
// address stored with a session, so only the address our proxy saw (request.ip, app-setup.ts) may reach it.
const CLIENT_ADDRESS_HEADERS = new Set([
  'x-forwarded-for',
  'x-real-ip',
  'x-client-ip',
  'cf-connecting-ip',
  'fastly-client-ip',
  'x-cluster-client-ip',
  'x-forwarded',
  'forwarded',
  'true-client-ip',
]);

/** The request's headers for Better Auth: every one as sent, except the client address, which is ours. */
export function trustedHeaders(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || CLIENT_ADDRESS_HEADERS.has(name)) continue;
    for (const item of [value].flat()) headers.append(name, item);
  }
  if (request.ip) headers.set('x-forwarded-for', request.ip);
  return headers;
}

export function toWebRequest(request: FastifyRequest, baseUrl: string): Request {
  const headers = trustedHeaders(request);
  for (const name of SKIPPED_HEADERS) headers.delete(name);

  const hasBody = !BODYLESS_METHODS.has(request.method) && request.body !== undefined;
  const body = typeof request.body === 'string' ? request.body : JSON.stringify(request.body);
  return new Request(new URL(request.url, baseUrl), {
    method: request.method,
    headers,
    body: hasBody ? body : undefined,
  });
}

export async function sendWebResponse(response: Response, reply: FastifyReply): Promise<void> {
  reply.status(response.status);
  response.headers.forEach((value, name) => {
    if (name !== 'set-cookie') reply.header(name, value);
  });
  // Several cookies must stay separate headers; joining them with commas would break them.
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) reply.header('set-cookie', cookies);

  await reply.send(response.body ? Buffer.from(await response.arrayBuffer()) : undefined);
}
