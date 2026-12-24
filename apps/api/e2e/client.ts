import { ProviderKeyStore } from '@leadoko/application-generic/provider-keys/provider-key-store';
import { KEY_PROVIDERS, type KeyProvider, lastFour } from '@leadoko/application-generic/provider-keys/provider-keys';
import { VALKEY } from '@leadoko/application-generic/queues/valkey.module';
import { DB, type Db } from '@leadoko/dal/db';
import type { Redis } from 'ioredis';
import { versionedPath } from '../src/app-setup.js';
import type { TestApi } from './test-api.js';

export type Reply = {
  status: number;
  // biome-ignore lint/suspicious/noExplicitAny: test replies are read field by field; typing every shape adds nothing.
  json: any;
  location: string;
  // Cookies the reply set, as name=value pairs, for flows that replace the session.
  cookies: string[];
};

// Every request comes from our own app's address, as the browser would send it, so CSRF protection lets it through.
const APP_ORIGIN = 'http://localhost:3000';
const CALLBACK_URL = `${APP_ORIGIN}/campaigns`;

/** The api's own database client, for a test that sets up or checks rows directly. Shares the tenancy guard. */
export function testDb(api: TestApi): Db {
  return api.app.get<Db>(DB);
}

/** Gives a workspace its own provider keys, sealed the way the key routes seal them, without calling any provider. */
export async function giveKeys(
  api: TestApi,
  workspaceId: string,
  providers: readonly KeyProvider[] = KEY_PROVIDERS
): Promise<void> {
  const store = api.app.get(ProviderKeyStore);
  for (const provider of providers) {
    const apiKey = `test-${provider}-key-0123456789`;
    const data = { sealed: store.seal(workspaceId, provider, apiKey), last4: lastFour(apiKey), setBy: 'test-setup' };
    await testDb(api).providerKey.upsert({
      where: { workspaceId_provider: { workspaceId, provider }, workspaceId },
      create: { workspaceId, provider, ...data },
      update: data,
    });
  }
}

/** A signed-in (or anonymous) browser talking to the test api. */
export class Client {
  // Each browser has its own address, as real ones do, so no two tests share the per-address backstop on every route.
  private readonly address = testIp();

  constructor(
    private readonly api: TestApi,
    private readonly cookie = ''
  ) {}

  get = (path: string, headers: Record<string, string> = {}) => this.request('GET', path, undefined, headers);
  post = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
    this.request('POST', path, body ?? {}, headers);
  put = (path: string, body?: unknown) => this.request('PUT', path, body ?? {});
  patch = (path: string, body?: unknown) => this.request('PATCH', path, body ?? {});
  delete = (path: string, headers: Record<string, string> = {}) => this.request('DELETE', path, undefined, headers);

  async request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    const response = await this.api.app
      .getHttpAdapter()
      .getInstance()
      .inject({
        method: method as 'GET',
        url: versionedPath(path),
        headers: {
          origin: APP_ORIGIN,
          ...(this.cookie ? { cookie: this.cookie } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...this.address,
          ...headers,
        },
        payload: body === undefined ? undefined : JSON.stringify(body),
      });
    let json: unknown;
    try {
      json = response.json();
    } catch {
      json = response.body;
    }
    return {
      status: response.statusCode,
      json,
      location: String(response.headers.location ?? ''),
      cookies: cookiePairs(response.headers['set-cookie']),
    };
  }
}

// Each link request comes from its own address. Every file loads this anew, so each starts at a random point: files
// starting from the same address would fill its per-IP limit when the whole suite runs.
let nextIp = 1 + Math.floor(Math.random() * 16_000_000);
export function testIp(): Record<string, string> {
  const ip = nextIp++;
  return { 'x-forwarded-for': `10.${(ip >> 16) & 255}.${(ip >> 8) & 255}.${ip & 255}` };
}

/** Asks the sign-in or sign-up page's route for a link, as the browser would, and waits for the email to go out. */
export async function requestLink(
  api: TestApi,
  intent: 'sign-in' | 'sign-up',
  body: Record<string, unknown>,
  headers: Record<string, string> = testIp()
): Promise<Reply> {
  const reply = await new Client(api).post(`/${intent}/link`, { callbackURL: CALLBACK_URL, ...body }, headers);
  await api.linksSent();
  return reply;
}

/**
 * Clears every sign-in link limit (1 a minute, 30 an hour, per address and per IP), so a test can sign the same
 * person in twice without waiting a minute. Only the limit tests leave them in place.
 */
export async function forgetLinkLimits(api: TestApi): Promise<void> {
  const valkey = api.app.get<Redis>(VALKEY);
  const keys = await valkey.keys('auth:link:*');
  if (keys.length) await valkey.del(...keys);
}

/**
 * Signs in through the real emailed link flow and returns that person's browser. A new address goes through the
 * sign-up page (which creates the account with `name`), an existing one through the sign-in page.
 */
export async function signIn(api: TestApi, email: string, name = 'Test Person'): Promise<Client> {
  await forgetLinkLimits(api);
  const exists = (await testDb(api).user.count({ where: { email: email.toLowerCase() } })) > 0;
  const sent = exists
    ? await requestLink(api, 'sign-in', { email })
    : await requestLink(api, 'sign-up', { email, name });
  if (sent.status !== 200) throw new Error(`Sign-in link refused: ${JSON.stringify(sent.json)}`);
  return openLink(api, api.mailer.lastLinkTo(email));
}

/** Opens an emailed sign-in link and returns the browser it signed in. */
export async function openLink(api: TestApi, url: string): Promise<Client> {
  const link = new URL(url);
  const verified = await api.app
    .getHttpAdapter()
    .getInstance()
    .inject({ method: 'GET', url: link.pathname + link.search });
  const cookies = cookiePairs(verified.headers['set-cookie']);
  if (!cookies.some((cookie) => cookie.includes('session_token'))) throw new Error('Sign-in did not set a session');
  return new Client(api, cookies.join('; '));
}

function cookiePairs(header: string | string[] | undefined): string[] {
  return [header ?? []].flat().map((cookie) => String(cookie).split(';')[0] ?? '');
}
