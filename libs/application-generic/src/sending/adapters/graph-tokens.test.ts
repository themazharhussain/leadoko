import { randomBytes } from 'node:crypto';
import { json } from '@leadoko/testing/sending';
import { describe, expect, it } from 'vitest';
import type { MailboxSecret } from '../../mailboxes/mailbox-secret.js';
import {
  MICROSOFT_REFRESH_WAIT_MS,
  MICROSOFT_SECRET_SAVE_ATTEMPTS,
  MICROSOFT_TOKEN_EXPIRY_MARGIN_MS,
} from '../limits.js';
import { SendFailure } from '../send-errors.js';
import type { SendingMailbox } from './adapter.js';
import { createGraphTokens, type TokenContext, type TokenStore } from './graph-tokens.js';

const app = { clientId: 'client', clientSecret: 'secret', tenant: 'common', redirectUri: 'https://x/cb' };
const mailbox: SendingMailbox = { id: 'm1', address: 'jane@acme.com', provider: 'microsoft', auth: 'oauth' };
const key = randomBytes(32);
const HOUR_S = 3600;

/** Valkey as the tokens use it, with expiry on the test's clock. */
function memoryStore(clock: { now: number }) {
  const values = new Map<string, { value: string; until: number }>();
  const live = (k: string) => {
    const entry = values.get(k);
    return entry && entry.until > clock.now ? entry : undefined;
  };
  const store: TokenStore & { values: typeof values; failing: boolean } = {
    values,
    failing: false,
    async get(k) {
      if (store.failing) throw new Error('Valkey went away');
      return live(k)?.value ?? null;
    },
    async set(k, value, ttlMs) {
      values.set(k, { value, until: clock.now + ttlMs });
    },
    async claim(k, owner, ttlMs) {
      if (live(k)) return false;
      values.set(k, { value: owner, until: clock.now + ttlMs });
      return true;
    },
    async release(k, owner) {
      if (live(k)?.value === owner) values.delete(k);
    },
  };
  return store;
}

/** Microsoft's token service from a script; each answer arrives a tick later, as a real reply would. */
function tokenService(replies: (Response | Error)[]) {
  const forms: URLSearchParams[] = [];
  const fetcher = async (_url: string | URL | Request, init?: RequestInit) => {
    forms.push(new URLSearchParams(String(init?.body)));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const reply = replies.shift();
    if (!reply) throw new Error('Unexpected token request');
    if (reply instanceof Error) throw reply;
    return reply;
  };
  return { fetch: fetcher as typeof fetch, forms };
}

const granted = (access: string, refresh?: string, expiresIn = HOUR_S) =>
  json(200, { access_token: access, ...(refresh ? { refresh_token: refresh } : {}), expires_in: expiresIn });
const refused = (error: string, status = 400) => json(status, { error, error_description: 'AADSTS: refused' });

/** One mailbox record shared by every job; each job leases its own copy of the secret, as the services do. */
function storedMailbox(refreshToken: string) {
  const record = { refreshToken, saves: 0, failSaves: 0 };
  const job = (): TokenContext => {
    let leased: MailboxSecret = { kind: 'microsoft_oauth', refreshToken: record.refreshToken };
    return {
      mailbox,
      openSecret: () => leased,
      reloadSecret: async () => {
        leased = { kind: 'microsoft_oauth', refreshToken: record.refreshToken };
        return leased;
      },
      saveSecret: async (secret) => {
        record.saves += 1;
        if (record.failSaves > 0) {
          record.failSaves -= 1;
          throw new Error('the database went away');
        }
        if (secret.kind === 'microsoft_oauth') record.refreshToken = secret.refreshToken;
        leased = secret;
      },
    };
  };
  return { record, job };
}

function setup(replies: (Response | Error)[]) {
  const clock = { now: Date.parse('2026-11-02T09:00:00Z') };
  const store = memoryStore(clock);
  const service = tokenService(replies);
  const logged: { level: string; fields: object; message: string }[] = [];
  const tokens = createGraphTokens({
    app,
    store,
    key,
    fetch: service.fetch,
    now: () => clock.now,
    sleep: async (ms) => {
      clock.now += ms;
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
    logger: {
      warn: (fields: object, message: string) => logged.push({ level: 'warn', fields, message }),
      error: (fields: object, message: string) => logged.push({ level: 'error', fields, message }),
    },
  });
  return { tokens, store, clock, forms: service.forms, logged };
}

const failureOf = (promise: Promise<unknown>) => promise.then(() => undefined).catch((error: unknown) => error);

describe('Microsoft mailbox tokens', () => {
  it('renews once when a send, a read and a seed action ask at the same moment, and all get the token', async () => {
    const { tokens, forms } = setup([granted('access-1', 'refresh-2')]);
    const { record, job } = storedMailbox('refresh-1');

    const answers = await Promise.all([tokens.mailbox(job()), tokens.mailbox(job()), tokens.mailbox(job())]);

    expect(answers).toEqual(['access-1', 'access-1', 'access-1']);
    expect(forms).toHaveLength(1);
    expect(record.refreshToken).toBe('refresh-2');
  });

  it('uses the cached token without calling Microsoft', async () => {
    const { tokens, forms } = setup([granted('access-1')]);
    const { job } = storedMailbox('refresh-1');

    await tokens.mailbox(job());
    expect(await tokens.mailbox(job())).toBe('access-1');
    expect(forms).toHaveLength(1);
  });

  it('keeps the token cached sealed, never as plain text', async () => {
    const { tokens, store } = setup([granted('access-plain', 'refresh-plain')]);
    await tokens.mailbox(storedMailbox('refresh-1').job());

    const cached = [...store.values.values()].map((entry) => entry.value).join(' ');
    expect(cached).not.toContain('access-plain');
    expect(cached).not.toContain('refresh-plain');
  });

  it('renews again once the token is within the safety margin of its expiry', async () => {
    const { tokens, clock, forms } = setup([granted('access-1'), granted('access-2')]);
    const { job } = storedMailbox('refresh-1');
    const cachedFor = HOUR_S * 1000 - MICROSOFT_TOKEN_EXPIRY_MARGIN_MS;

    await tokens.mailbox(job());
    clock.now += cachedFor - 1;
    expect(await tokens.mailbox(job())).toBe('access-1');
    clock.now += 1;
    expect(await tokens.mailbox(job())).toBe('access-2');
    expect(forms).toHaveLength(2);
  });

  it('does not cache a token that expires inside the safety margin', async () => {
    const shortLived = MICROSOFT_TOKEN_EXPIRY_MARGIN_MS / 1000 - 1;
    const { tokens, forms } = setup([granted('access-1', undefined, shortLived), granted('access-2')]);
    const { job } = storedMailbox('refresh-1');

    await tokens.mailbox(job());
    expect(await tokens.mailbox(job())).toBe('access-2');
    expect(forms).toHaveLength(2);
  });

  it('stores a rotated refresh token and renews with it next time', async () => {
    const { tokens, clock, forms } = setup([granted('access-1', 'refresh-2'), granted('access-2', 'refresh-3')]);
    const { record, job } = storedMailbox('refresh-1');

    await tokens.mailbox(job());
    expect(record.refreshToken).toBe('refresh-2');
    clock.now += HOUR_S * 1000;
    await tokens.mailbox(job());

    expect(forms.map((form) => form.get('refresh_token'))).toEqual(['refresh-1', 'refresh-2']);
    expect(record.refreshToken).toBe('refresh-3');
  });

  it('a job that leased before a rotation uses the token cached for the stored sign-in', async () => {
    const { tokens, forms } = setup([granted('access-1', 'refresh-2')]);
    const { job } = storedMailbox('refresh-1');
    const early = job();

    await tokens.mailbox(job());
    expect(await tokens.mailbox(early)).toBe('access-1');
    expect(forms).toHaveLength(1);
  });

  it('retries a failed save of the rotated token', async () => {
    const { tokens } = setup([granted('access-1', 'refresh-2')]);
    const { record, job } = storedMailbox('refresh-1');
    record.failSaves = 1;

    expect(await tokens.mailbox(job())).toBe('access-1');
    expect(record.refreshToken).toBe('refresh-2');
  });

  it('gives up without using the token when the rotated one cannot be stored', async () => {
    const { tokens, store, logged } = setup([granted('access-1', 'refresh-2')]);
    const { record, job } = storedMailbox('refresh-1');
    record.failSaves = MICROSOFT_SECRET_SAVE_ATTEMPTS;

    const failure = await failureOf(tokens.mailbox(job()));

    expect(failure).toBeInstanceOf(SendFailure);
    expect((failure as SendFailure).kind).toBe('not_sent');
    expect(record.saves).toBe(MICROSOFT_SECRET_SAVE_ATTEMPTS);
    expect([...store.values.keys()].some((k) => k.startsWith('graph:token:'))).toBe(false);
    expect(logged).toEqual([
      {
        level: 'error',
        fields: { mailboxId: 'm1', attempts: MICROSOFT_SECRET_SAVE_ATTEMPTS, reason: 'Error' },
        message: 'Rotated Microsoft sign-in could not be stored',
      },
    ]);
  });

  it('retries once with the stored sign-in after a refusal, and does not ask for a reconnect', async () => {
    const { tokens, forms } = setup([refused('invalid_grant'), granted('access-2')]);
    const { record, job } = storedMailbox('refresh-old');
    const leased = job();
    // Another worker rotated the token after this job read it, but before its renewal.
    record.refreshToken = 'refresh-new';
    const reloadOnce = leased.reloadSecret;
    let reloads = 0;
    leased.reloadSecret = async () => {
      reloads += 1;
      // The first read under the lock still sees the old one, as when the other worker's save lands a moment later.
      return reloads === 1 ? { kind: 'microsoft_oauth', refreshToken: 'refresh-old' } : reloadOnce();
    };

    expect(await tokens.mailbox(leased)).toBe('access-2');
    expect(forms.map((form) => form.get('refresh_token'))).toEqual(['refresh-old', 'refresh-new']);
  });

  it('asks for a reconnect only when the stored sign-in is refused a second time', async () => {
    const { tokens, forms } = setup([refused('invalid_grant'), refused('interaction_required')]);

    const failure = await failureOf(tokens.mailbox(storedMailbox('refresh-1').job()));

    expect((failure as SendFailure).kind).toBe('auth_failed');
    expect((failure as SendFailure).code).toBe('MAILBOX_AUTH_FAILED');
    expect(forms).toHaveLength(2);
  });

  it.each([
    ['a 503', [refused('temporarily_unavailable', 503)]],
    ['a 429', [json(429, {})]],
    ['a 500 that names invalid_grant', [refused('invalid_grant', 500)]],
    ['a refusal followed by a 503', [refused('invalid_grant'), json(503, {})]],
    ['no answer at all', [Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })]],
    ['an answer without a token', [json(200, {})]],
  ] as const)('treats %s from the token service as temporary', async (_case, replies) => {
    const { tokens } = setup([...replies]);

    const failure = await failureOf(tokens.mailbox(storedMailbox('refresh-1').job()));

    expect((failure as SendFailure).kind).toBe('not_sent');
  });

  it('waits for another renewal, then asks the job to retry later rather than renewing beside it', async () => {
    const { tokens, store, forms } = setup([]);
    await store.claim('lock:graph-refresh:m1', 'another-engine', MICROSOFT_REFRESH_WAIT_MS * 2);

    const failure = await failureOf(tokens.mailbox(storedMailbox('refresh-1').job()));

    expect((failure as SendFailure).kind).toBe('not_sent');
    expect(forms).toHaveLength(0);
  });

  it('treats Valkey being away as temporary', async () => {
    const { tokens, store } = setup([]);
    store.failing = true;

    const failure = await failureOf(tokens.mailbox(storedMailbox('refresh-1').job()));

    expect((failure as SendFailure).kind).toBe('not_sent');
  });
});

// A token whose payload carries these application roles; Microsoft signs it, we only read it.
const orgToken = (roles: string[]) => `h.${Buffer.from(JSON.stringify({ roles })).toString('base64url')}.s`;
const ALL_ROLES = ['Mail.Send', 'Mail.ReadWrite', 'User.Read.All'];

describe('Microsoft organisation tokens', () => {
  it('caches the app token per organisation', async () => {
    const token = orgToken(ALL_ROLES);
    const { tokens, forms } = setup([json(200, { access_token: token, expires_in: HOUR_S })]);

    expect(await tokens.organisation('tenant-1')).toBe(token);
    expect(await tokens.organisation('tenant-1')).toBe(token);
    expect(forms).toHaveLength(1);
  });

  it.each([
    ['a 503', [json(503, { error: 'temporarily_unavailable' })], 'not_sent'],
    ['a 429', [json(429, {})], 'not_sent'],
    ['a refused consent', [json(400, { error: 'invalid_grant' })], 'auth_failed'],
    ['a consent missing a permission', [json(200, { access_token: orgToken(['Mail.Send']) })], 'auth_failed'],
  ] as const)('classifies %s as %s', async (_case, replies, kind) => {
    const { tokens } = setup([...replies]);

    const failure = await failureOf(tokens.organisation('tenant-1'));

    expect((failure as SendFailure).kind).toBe(kind);
  });
});
