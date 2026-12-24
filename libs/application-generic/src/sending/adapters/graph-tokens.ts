import { createHash, randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { openSecret, type SecretKey, sealSecret } from '../../crypto/secrets.js';
import type { MailboxSecret } from '../../mailboxes/mailbox-secret.js';
import { hasRequiredAppRoles } from '../../mailboxes/microsoft/microsoft-org.js';
import {
  GRAPH,
  type MicrosoftApp,
  postTokenForm,
  REQUESTED_SCOPES,
  type TokenReply,
} from '../../mailboxes/microsoft/microsoft-signin.js';
import { releaseIfOwner } from '../../queues/leader-lock.js';
import {
  MICROSOFT_REFRESH_LOCK_TTL_MS,
  MICROSOFT_REFRESH_POLL_MS,
  MICROSOFT_REFRESH_WAIT_MS,
  MICROSOFT_SECRET_SAVE_ATTEMPTS,
  MICROSOFT_SECRET_SAVE_RETRY_MS,
  MICROSOFT_TOKEN_EXPIRY_MARGIN_MS,
  MICROSOFT_TOKEN_TIMEOUT_MS,
} from '../limits.js';
import { classifyFetchError, classifyTokenReply, SendFailure } from '../send-errors.js';
import type { SendContext } from './adapter.js';
import type { Fetch } from './http-call.js';

// The one place a Microsoft Graph token comes from, for sending, reading and seed actions alike
// (docs/sending.md, Microsoft tokens). Access tokens are cached sealed in Valkey until shortly before they expire, a
// mailbox's sign-in is renewed by one job at a time across every engine, and a rotated refresh token is stored
// before the access token that came with it is used.

/** The one shared GraphTokens in a process (SendingModule). */
export const GRAPH_TOKENS = Symbol('GRAPH_TOKENS');

export type TokenContext = Pick<SendContext, 'mailbox' | 'openSecret' | 'saveSecret' | 'reloadSecret'>;

export type GraphTokens = {
  /** An access token for a mailbox signed in on its own ("Sign in with Microsoft"). */
  mailbox: (context: TokenContext) => Promise<string>;
  /** An app token for a whole-company organisation. */
  organisation: (tenantId: string) => Promise<string>;
};

/** What the tokens need from Valkey. Values written here are always sealed. */
export type TokenStore = {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string, ttlMs: number) => Promise<void>;
  /** Takes a lock that expires on its own after `ttlMs`; false when someone else holds it. */
  claim: (key: string, owner: string, ttlMs: number) => Promise<boolean>;
  release: (key: string, owner: string) => Promise<void>;
};

export type GraphTokenDeps = {
  app: MicrosoftApp | null;
  store: TokenStore;
  // MAILBOX_ENCRYPTION_KEY: cached tokens are sealed exactly like stored ones.
  key: SecretKey;
  fetch: Fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  logger?: Pick<Logger, 'warn' | 'error'>;
};

// The sign-in a cached access token came from (a hash of its refresh token), so a token cached for a sign-in that
// has since been replaced, by a reconnect or a rotation, is never handed out for the new one.
type CachedMailboxToken = { token: string; signIn: string };
type CachedOrgToken = { token: string };

const mailboxTokenKey = (mailboxId: string) => `graph:token:mailbox:${mailboxId}`;
const orgTokenKey = (tenantId: string) => `graph:token:org:${tenantId}`;
const refreshLockKey = (mailboxId: string) => `lock:graph-refresh:${mailboxId}`;

export function valkeyTokenStore(valkey: Redis): TokenStore {
  return {
    get: (key) => valkey.get(key),
    async set(key, value, ttlMs) {
      await valkey.set(key, value, 'PX', Math.ceil(ttlMs));
    },
    async claim(key, owner, ttlMs) {
      return (await valkey.set(key, owner, 'PX', ttlMs, 'NX')) === 'OK';
    },
    release: (key, owner) => releaseIfOwner(valkey, key, owner),
  };
}

export function createGraphTokens(deps: GraphTokenDeps): GraphTokens {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const logger = deps.logger ?? new Logger('GraphTokens');

  async function readCache<T extends object>(key: string): Promise<T | null> {
    const sealed = await deps.store.get(key);
    if (!sealed) return null;
    try {
      return JSON.parse(openSecret(sealed, deps.key)) as T;
    } catch {
      // Sealed with another key or damaged: no better than a miss, and the next renewal overwrites it.
      return null;
    }
  }

  /** Caches a token until the margin before Microsoft's expiry. Failing to cache only costs a later renewal. */
  async function remember(key: string, value: object, expiresIn: TokenReply['expires_in'], ids: object) {
    const ttlMs = Number(expiresIn) * 1000 - MICROSOFT_TOKEN_EXPIRY_MARGIN_MS;
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) return;
    try {
      await deps.store.set(key, sealSecret(JSON.stringify(value), deps.key), ttlMs);
    } catch (error) {
      logger.warn({ ...ids, reason: errorName(error) }, 'Could not cache a Microsoft token');
    }
  }

  async function cachedFor(mailboxId: string, refreshToken: string): Promise<string | undefined> {
    const entry = await readCache<CachedMailboxToken>(mailboxTokenKey(mailboxId));
    return entry?.signIn === signInOf(refreshToken) ? entry.token : undefined;
  }

  async function requestToken(tenant: string, form: Record<string, string>) {
    try {
      return await postTokenForm(deps.fetch, tenant, form, MICROSOFT_TOKEN_TIMEOUT_MS);
    } catch (error) {
      // No answer at all (network, timeout): nothing about the sign-in is known, so it is tried again later.
      throw classifyFetchError(error, 'before_send');
    }
  }

  function requireApp(): MicrosoftApp {
    if (!deps.app) throw new SendFailure('not_sent', 'Microsoft sending is not configured');
    return deps.app;
  }

  /** One renewal with this refresh token. A rotated refresh token is stored before the access token is returned. */
  async function renew(context: TokenContext, refreshToken: string): Promise<string> {
    const app = requireApp();
    const { status, reply } = await requestToken(app.tenant, {
      client_id: app.clientId,
      client_secret: app.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      scope: REQUESTED_SCOPES.join(' '),
    });
    if (!reply.access_token) throw classifyTokenReply(status, reply.error);

    const next = reply.refresh_token ?? refreshToken;
    // Microsoft may already have retired the old refresh token, so the new one is stored before anything uses the
    // access token. If it cannot be stored, the access token is not used either: the job retries later.
    if (next !== refreshToken) await storeRotated(context, next);
    const mailboxId = context.mailbox.id;
    await remember(
      mailboxTokenKey(mailboxId),
      { token: reply.access_token, signIn: signInOf(next) },
      reply.expires_in,
      {
        mailboxId,
      }
    );
    return reply.access_token;
  }

  async function storeRotated(context: TokenContext, refreshToken: string): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await context.saveSecret({ kind: 'microsoft_oauth', refreshToken });
        return;
      } catch (error) {
        if (attempt >= MICROSOFT_SECRET_SAVE_ATTEMPTS) {
          // Ids and the error's name only: a database error can quote the update, which holds the sealed secret.
          logger.error(
            { mailboxId: context.mailbox.id, attempts: attempt, reason: errorName(error) },
            'Rotated Microsoft sign-in could not be stored'
          );
          throw new SendFailure('not_sent', 'Renewed Microsoft sign-in could not be stored', 'token_save_failed');
        }
        await sleep(MICROSOFT_SECRET_SAVE_RETRY_MS);
      }
    }
  }

  /**
   * Renews, giving a refusal one second chance. Microsoft rotates refresh tokens, so "invalid_grant" can mean another
   * job has just replaced the one we used. Only a second refusal, with the token stored now, means the sign-in is gone.
   */
  async function renewWithSecondChance(context: TokenContext, refreshToken: string): Promise<string> {
    try {
      return await renew(context, refreshToken);
    } catch (error) {
      if (!(error instanceof SendFailure) || error.kind !== 'auth_failed') throw error;
      const current = microsoftSecret(await context.reloadSecret()).refreshToken;
      const renewed = await cachedFor(context.mailbox.id, current);
      if (renewed) return renewed;
      logger.warn(
        { mailboxId: context.mailbox.id, code: error.code },
        'Microsoft refused a sign-in renewal; trying the stored sign-in once more'
      );
      return await renew(context, current);
    }
  }

  /** While another job renews: its token, once cached for the sign-in stored now, or undefined. */
  async function tokenFromHolder(context: TokenContext, known: string): Promise<string | undefined> {
    const entry = await readCache<CachedMailboxToken>(mailboxTokenKey(context.mailbox.id));
    if (!entry) return undefined;
    if (entry.signIn === signInOf(known)) return entry.token;
    // The holder may have rotated the refresh token, so its token belongs to the stored sign-in, not to ours.
    const stored = microsoftSecret(await context.reloadSecret()).refreshToken;
    return entry.signIn === signInOf(stored) ? entry.token : undefined;
  }

  async function mailboxToken(context: TokenContext): Promise<string> {
    const mailboxId = context.mailbox.id;
    const known = microsoftSecret(context.openSecret()).refreshToken;
    const hit = await cachedFor(mailboxId, known);
    if (hit) return hit;

    const lock = refreshLockKey(mailboxId);
    const owner = randomUUID();
    const giveUpAt = now() + MICROSOFT_REFRESH_WAIT_MS;
    while (!(await deps.store.claim(lock, owner, MICROSOFT_REFRESH_LOCK_TTL_MS))) {
      if (now() >= giveUpAt) throw new SendFailure('not_sent', 'Microsoft sign-in is being renewed by another job');
      await sleep(MICROSOFT_REFRESH_POLL_MS);
      const shared = await tokenFromHolder(context, known);
      if (shared) return shared;
    }
    try {
      // Read again under the lock: another job may have renewed and stored a newer sign-in since this one started.
      const stored = microsoftSecret(await context.reloadSecret()).refreshToken;
      const renewed = await cachedFor(mailboxId, stored);
      if (renewed) return renewed;
      return await renewWithSecondChance(context, stored);
    } finally {
      // A release that fails is harmless: the lock expires on its own.
      await deps.store.release(lock, owner).catch(() => undefined);
    }
  }

  async function organisationToken(tenantId: string): Promise<string> {
    const key = orgTokenKey(tenantId);
    const hit = await readCache<CachedOrgToken>(key);
    if (hit?.token) return hit.token;
    // App tokens never rotate anything, so two jobs fetching one at the same moment is harmless and needs no lock.
    const app = requireApp();
    const { status, reply } = await requestToken(tenantId, {
      client_id: app.clientId,
      client_secret: app.clientSecret,
      grant_type: 'client_credentials',
      scope: 'https://graph.microsoft.com/.default',
    });
    if (!reply.access_token) {
      if (status === 429 || status >= 500) throw classifyTokenReply(status, reply.error);
      throw new SendFailure('auth_failed', 'Organisation token refused', reply.error ?? 'GRANT_NOT_APPROVED');
    }
    // A consent given before a permission was added to our app does not include it.
    if (!hasRequiredAppRoles(reply.access_token)) {
      throw new SendFailure('auth_failed', 'Organisation token refused', 'GRANT_NOT_APPROVED');
    }
    await remember(key, { token: reply.access_token }, reply.expires_in, { tenantId });
    return reply.access_token;
  }

  return {
    mailbox: (context) => classified(() => mailboxToken(context)),
    organisation: (tenantId) => classified(() => organisationToken(tenantId)),
  };
}

/** A Graph token and the mailbox's base url: /me for one inbox, /users/{address} for a whole company. */
export async function graphAccessFor(
  context: TokenContext,
  tokens: GraphTokens
): Promise<{ token: string; base: string }> {
  const { mailbox } = context;
  if (mailbox.auth === 'delegation') {
    if (!mailbox.tenantId) throw new SendFailure('auth_failed', 'Company grant has no organisation');
    const token = await tokens.organisation(mailbox.tenantId);
    return { token, base: `${GRAPH}/users/${encodeURIComponent(mailbox.address)}` };
  }
  return { token: await tokens.mailbox(context), base: `${GRAPH}/me` };
}

function microsoftSecret(secret: MailboxSecret): Extract<MailboxSecret, { kind: 'microsoft_oauth' }> {
  if (secret.kind !== 'microsoft_oauth') throw new SendFailure('rejected', 'Mailbox login is not a Microsoft sign-in');
  return secret;
}

function signInOf(refreshToken: string): string {
  return createHash('sha256').update(refreshToken).digest('base64url');
}

// Getting a token always happens before anything is sent, so a failure we did not classify (Valkey or the database
// briefly away) is a "try again later", never an unclear send.
async function classified(get: () => Promise<string>): Promise<string> {
  try {
    return await get();
  } catch (error) {
    if (error instanceof SendFailure) throw error;
    throw new SendFailure('not_sent', 'Could not get a Microsoft token', errorName(error));
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}
