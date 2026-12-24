import { secretKeyFromBase64 } from '@leadoko/application-generic/crypto/secrets';
import { DomainsService } from '@leadoko/application-generic/mailboxes/domains/domains.service';
import { OAuthStateStore } from '@leadoko/application-generic/mailboxes/grants/oauth-state';
import { ImportsService } from '@leadoko/application-generic/mailboxes/imports/imports.service';
import { LoginChecksService } from '@leadoko/application-generic/mailboxes/login-checks.service';
import { sealMailboxSecret } from '@leadoko/application-generic/mailboxes/mailbox-secret';
import { MailboxesService } from '@leadoko/application-generic/mailboxes/mailboxes.service';
import { newId } from '@leadoko/dal/ids';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/connect.md. Success paths that need real accounts (a real app password, a finished Microsoft sign-in, an
// approved company grant) are checked by hand; everything else is here.

// Tests that really contact Gmail's servers. Skip them offline with E2E_OFFLINE=1.
const online = !process.env.E2E_OFFLINE;
const NOBODY_AT_GMAIL = 'leadoko.nobody.test.0427@gmail.com';

let api: TestApi;
let anna: Client;
let ben: Client;
let annaWorkspace: string;
let annaUserId: string;

beforeAll(async () => {
  api = await startTestApi();
  anna = await signIn(api, 'anna.mb@example.com', 'Anna Mailbox');
  ben = await signIn(api, 'ben.mb@example.com', 'Ben Mailbox');
  annaWorkspace = (await anna.get('/workspaces/current')).json.id;
  annaUserId = (await anna.get('/me')).json.user.userId;
});

afterAll(async () => {
  await api?.app.close();
});

/** Puts a mailbox straight into the test database, for routes that need one to exist. */
async function seedMailbox(address: string) {
  const created = await testDb(api).mailbox.create({
    data: {
      workspaceId: annaWorkspace,
      address,
      kind: 'client',
      provider: 'google',
      auth: 'app_password',
      status: 'connected',
    },
  });
  return created.id;
}

describe('GET /mailboxes/connect/methods', () => {
  it('lists every method that is switched on', async () => {
    const reply = await anna.get('/mailboxes/connect/methods');

    expect(reply.json).toMatchObject({ googleAppPassword: true, microsoft: true, bulkImport: { maxRows: 500 } });
  });
});

describe('POST /mailboxes/google/app-password', () => {
  it.each([
    ['a bad address', { address: 'not-an-email', appPassword: 'x' }, 'VALIDATION_FAILED'],
    ['a normal Google password', { address: 'x@gmail.com', appPassword: 'MyPassword123' }, 'MAILBOX_NOT_APP_PASSWORD'],
    ['a Yahoo inbox', { address: 'x@yahoo.com', appPassword: 'abcdabcdabcdabcd' }, 'MAILBOX_PROVIDER_UNSUPPORTED'],
    [
      'a Microsoft inbox',
      { address: 'x@hotmail.com', appPassword: 'abcdabcdabcdabcd' },
      'MAILBOX_PROVIDER_UNSUPPORTED',
    ],
  ])('refuses %s before any login', async (_case, body, code) => {
    expect((await anna.post('/mailboxes/google/app-password', body)).json.code).toBe(code);
  });

  it.skipIf(!online)('logs in to Gmail for real and explains a wrong app password', async () => {
    const reply = await anna.post('/mailboxes/google/app-password', {
      address: NOBODY_AT_GMAIL,
      appPassword: 'abcd efgh ijkl mnop',
    });
    expect(reply.json.code).toBe('MAILBOX_WRONG_APP_PASSWORD');
  });
});

describe('GET /mailboxes, PUT /mailboxes/:id/app-password, DELETE /mailboxes/:id', () => {
  it('lists, reconnects and disconnects, never across workspaces and never showing a secret', async () => {
    const id = await seedMailbox('seed.mb@gmail.com');

    const list = await anna.get('/mailboxes');
    expect(list.json).toEqual({
      items: [expect.objectContaining({ id, address: 'seed.mb@gmail.com' })],
      nextCursor: null,
      counts: { all: 1, ready: 0, warming: 0, reconnect: 0, paused: 0 },
    });
    expect(list.json.items[0]).not.toHaveProperty('secretSealed');
    expect((await ben.get('/mailboxes')).json).toEqual({
      items: [],
      nextCursor: null,
      counts: { all: 0, ready: 0, warming: 0, reconnect: 0, paused: 0 },
    });

    expect((await ben.put(`/mailboxes/${id}/app-password`, { appPassword: 'abcdabcdabcdabcd' })).status).toBe(404);
    expect((await anna.put('/mailboxes/not-an-id/app-password', { appPassword: 'abcdabcdabcdabcd' })).status).toBe(404);

    expect((await ben.delete(`/mailboxes/${id}`)).status).toBe(404);
    expect((await anna.delete(`/mailboxes/${id}`)).status).toBe(204);
    expect((await anna.get('/mailboxes')).json.items).toEqual([]);
    expect((await anna.delete(`/mailboxes/${id}`)).status).toBe(404);
  });

  it.skipIf(!online)('tests a reconnect against Gmail before saving it', async () => {
    const id = await seedMailbox('seed2.mb@gmail.com');

    const reply = await anna.put(`/mailboxes/${id}/app-password`, { appPassword: 'abcdabcdabcdabcd' });
    expect(reply.json.code).toBe('MAILBOX_WRONG_APP_PASSWORD');
    await anna.delete(`/mailboxes/${id}`);
  });
});

describe('PATCH /mailboxes/:id', () => {
  it('changes the name people see, cleaned; an empty one removes it; another workspace gets 404', async () => {
    const id = await seedMailbox(`rename-${Date.now()}@gmail.com`);

    const renamed = await anna.patch(`/mailboxes/${id}`, { displayName: '  Sam   Carter ' });
    expect(renamed.status).toBe(200);
    expect(renamed.json.displayName).toBe('Sam Carter');

    const cleared = await anna.patch(`/mailboxes/${id}`, { displayName: '' });
    expect(cleared.json.displayName).toBeUndefined();

    expect((await ben.patch(`/mailboxes/${id}`, { displayName: 'Taken over' })).status).toBe(404);
    expect((await anna.patch(`/mailboxes/${id}`, { displayName: 'x'.repeat(81) })).json.code).toBe('VALIDATION_FAILED');
  });
});

describe('GET /mailboxes paging', () => {
  it('pages newest first with a cursor, filters by address and status, and refuses a forged cursor', async () => {
    const ids = [];
    for (const n of [1, 2, 3]) ids.push(await seedMailbox(`page${n}.mb@gmail.com`));

    const first = (await anna.get('/mailboxes?limit=2&search=PAGE')).json;
    expect(first.items.map((m: { id: string }) => m.id)).toEqual([ids[2], ids[1]]);
    const second = (await anna.get(`/mailboxes?limit=2&search=page&cursor=${first.nextCursor}`)).json;
    expect(second).toEqual({
      items: [expect.objectContaining({ id: ids[0] })],
      nextCursor: null,
      // Other tests' leftovers also count, so only the shape is pinned here.
      counts: expect.objectContaining({ ready: 0, warming: 0 }),
    });

    expect((await anna.get('/mailboxes?search=page&status=reconnect')).json.items).toEqual([]);
    expect((await anna.get('/mailboxes?search=.*')).json.items).toEqual([]);
    expect((await anna.get('/mailboxes?cursor=not-a-cursor')).json.code).toBe('INVALID_CURSOR');
    expect((await anna.get('/mailboxes?limit=101')).json.code).toBe('VALIDATION_FAILED');
    expect((await anna.get('/mailboxes?status=sending')).json.code).toBe('VALIDATION_FAILED');
    for (const id of ids) await anna.delete(`/mailboxes/${id}`);
  });
});

describe('Other providers (IMAP and SMTP)', () => {
  const server = { imapHost: 'imap.example.com', imapPort: 993, smtpHost: 'smtp.example.com', smtpPort: 465 };

  it('lists Zoho and Namecheap with their settings, and recognises a provider from the address', async () => {
    const methods = (await anna.get('/mailboxes/connect/methods')).json;
    expect(methods.otherProviders.listed.map((listed: { preset: string }) => listed.preset)).toEqual([
      'zoho',
      'namecheap',
    ]);

    const yahoo = (await anna.get('/mailboxes/server/settings?address=x@yahoo.com')).json;
    expect(yahoo).toMatchObject({ provider: 'other', preset: 'yahoo', settings: { imap: { port: 993 } } });
    expect((await anna.get('/mailboxes/server/settings?address=x@gmail.com')).json).toEqual({ provider: 'google' });
    expect((await anna.get('/mailboxes/server/settings?address=nope')).json.code).toBe('VALIDATION_FAILED');
  });

  it.each([
    ['a Gmail inbox', { address: 'x@gmail.com', password: 'p' }, 'MAILBOX_PROVIDER_UNSUPPORTED'],
    ['a Microsoft inbox', { address: 'x@outlook.com', password: 'p' }, 'MAILBOX_PROVIDER_UNSUPPORTED'],
    ['Gmail as a preset', { address: 'x@nowhere.example', password: 'p', preset: 'gmail' }, 'VALIDATION_FAILED'],
    ['a provider we do not know', { address: 'x@nowhere.example', password: 'p' }, 'MAILBOX_SERVER_SETTINGS_NEEDED'],
    [
      'a port that is not a mail port',
      { address: 'x@nowhere.example', password: 'p', server: { ...server, imapPort: 6379 } },
      'VALIDATION_FAILED',
    ],
    [
      'a server inside our network',
      { address: 'x@nowhere.example', password: 'p', server: { ...server, imapHost: 'localhost' } },
      'MAILBOX_SERVER_NOT_ALLOWED',
    ],
    [
      'a typed IP address',
      { address: 'x@nowhere.example', password: 'p', server: { ...server, imapHost: '169.254.169.254' } },
      'MAILBOX_SERVER_NOT_ALLOWED',
    ],
  ])('refuses %s before any login', async (_case, body, code) => {
    expect((await anna.post('/mailboxes/server', body)).json.code).toBe(code);
  });

  it.skipIf(!online)('refuses a public name that points inside our network', async () => {
    // localtest.me is a public DNS name that answers 127.0.0.1.
    const body = { address: 'x@nowhere.example', password: 'p', server: { ...server, imapHost: 'localtest.me' } };
    expect((await anna.post('/mailboxes/server', body)).json.code).toBe('MAILBOX_SERVER_NOT_ALLOWED');
  });

  it.skipIf(!online)('logs in to Zoho for real and explains a wrong password', async () => {
    const body = { address: 'leadoko.nobody.test.0427@zohomail.com', password: 'not-the-password' };
    expect((await anna.post('/mailboxes/server', body)).json.code).toBe('MAILBOX_WRONG_PASSWORD');
  });

  it('reconnects only inboxes connected with a server password', async () => {
    const id = await seedMailbox('seed4.mb@gmail.com');

    expect((await anna.put(`/mailboxes/${id}/password`, { password: 'p' })).status).toBe(404);
    expect((await ben.put(`/mailboxes/${id}/password`, { password: 'p' })).status).toBe(404);
    await anna.delete(`/mailboxes/${id}`);
  });
});

describe('Sign in with Microsoft', () => {
  it('starts with a link carrying PKCE and a one-time state', async () => {
    const url = new URL((await anna.post('/mailboxes/microsoft/start')).json.url);

    expect(url.host).toBe('login.microsoftonline.com');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBeTruthy();
  });

  it('pre-fills the address on reconnect, only for our own inbox', async () => {
    const id = await seedMailbox('seed3.mb@gmail.com');

    expect((await anna.post('/mailboxes/microsoft/start', { mailboxId: id })).json.url).toContain(
      'login_hint=seed3.mb%40gmail.com'
    );
    expect((await ben.post('/mailboxes/microsoft/start', { mailboxId: id })).status).toBe(404);
    await anna.delete(`/mailboxes/${id}`);
  });

  it('refuses a callback with no session, a reused state, a forged state and a refused code', async () => {
    const state = () =>
      anna.post('/mailboxes/microsoft/start').then((r) => new URL(r.json.url).searchParams.get('state'));
    const anonymous = (await import('./client.js')).Client;

    const first = await state();
    expect((await new anonymous(api).get(`/mailboxes/microsoft/callback?code=x&state=${first}`)).location).toContain(
      'error=CONNECT_EXPIRED'
    );
    expect((await anna.get(`/mailboxes/microsoft/callback?code=x&state=${first}`)).location).toContain(
      'error=CONNECT_EXPIRED'
    );
    expect((await anna.get('/mailboxes/microsoft/callback?code=x&state=forged-state-value-123456')).location).toContain(
      'error=CONNECT_EXPIRED'
    );
    if (online) {
      expect((await anna.get(`/mailboxes/microsoft/callback?code=not-real&state=${await state()}`)).location).toContain(
        'error=CONNECT_EXPIRED'
      );
    }
  });

  it('recognises "Need admin approval" and offers the approval link', async () => {
    const state = new URL((await anna.post('/mailboxes/microsoft/start')).json.url).searchParams.get('state');
    const reply = await anna.get(
      `/mailboxes/microsoft/callback?error=access_denied&error_description=AADSTS65001+admin&state=${state}`
    );

    expect(reply.location).toContain('error=MICROSOFT_ADMIN_APPROVAL_NEEDED');

    const cancelState = new URL((await anna.post('/mailboxes/microsoft/start')).json.url).searchParams.get('state');
    const cancelled = await anna.get(
      `/mailboxes/microsoft/callback?error=access_denied&error_subcode=cancel&error_description=AADSTS65004&state=${cancelState}`
    );
    expect(cancelled.location).toContain('error=CONNECT_CANCELLED');
    expect((await anna.get('/mailboxes/microsoft/admin-approval-link')).json.url).toContain('/adminconsent');
    expect(
      (await anna.get('/mailboxes/microsoft/callback?state=admin-approval&admin_consent=True')).location
    ).toContain('approved=microsoft');
  });
});

describe('Bulk import', () => {
  it('refuses more than 500 inboxes and a file without its column names', async () => {
    const csv = ['email,password', ...Array.from({ length: 501 }, (_, i) => `u${i}@gmail.com,abcdabcdabcdabcd`)].join(
      '\n'
    );

    expect((await anna.post('/mailboxes/imports', { csv })).json.message).toContain('up to 500');
    expect((await anna.post('/mailboxes/imports/check', { csv: 'u@gmail.com,secret' })).json.message).toContain(
      'first row must name the columns'
    );
  });

  it('checks a file first, saying which rows are ready and why the others are not, and creates nothing', async () => {
    const csv = 'email,password\nready@gmail.com,abcdabcdabcdabcd\nnot-an-email,x\nnopassword@gmail.com,';
    const check = await anna.post('/mailboxes/imports/check', { csv });

    expect(check.status).toBe(200);
    expect(check.json).toEqual({
      ready: 1,
      total: 3,
      problems: [
        { line: 3, address: 'not-an-email', reason: 'This is not an email address.' },
        { line: 4, address: 'nopassword@gmail.com', reason: 'There is no password.' },
      ],
    });
    expect((await anna.get('/mailboxes')).json.items.map((m: { address: string }) => m.address)).not.toContain(
      'ready@gmail.com'
    );
  });

  it('imports the ready rows, sorts each one and keeps results private to the workspace', async () => {
    const started = await anna.post('/mailboxes/imports', {
      csv: 'email,password\nperson@outlook.com,whatever\nperson@nowhere.example,secret\nnot-an-email,x',
    });
    expect(started.json.rows).toHaveLength(2);

    // The engine runs imports; here the same service runs in the test, so it finishes before we look.
    const userId = (await anna.get('/me')).json.user.userId;
    await api.app.get(ImportsService).run({ importId: started.json.id, workspaceId: annaWorkspace, userId });

    const result = await anna.get(`/mailboxes/imports/${started.json.id}`);
    expect(result.json.status).toBe('finished');
    expect(result.json.counts).toEqual({ needs_sign_in: 1, unsupported: 1 });
    expect((await ben.get(`/mailboxes/imports/${started.json.id}`)).status).toBe(404);
  });
});

describe('Company connections', () => {
  it('validates the request', async () => {
    expect((await anna.post('/mailbox-grants', { provider: 'google', domain: 'g-test.com' })).json.code).toBe(
      'VALIDATION_FAILED'
    );
    expect(
      (await anna.post('/mailbox-grants', { provider: 'google', domain: 'not a domain', adminEmail: 'a@b.com' })).json
        .code
    ).toBe('VALIDATION_FAILED');
  });

  it('creates a grant with its own DNS proof, once per domain, never for two workspaces', async () => {
    const body = { provider: 'google', domain: 'g-test.com', adminEmail: 'admin@g-test.com' };
    const grant = (await anna.post('/mailbox-grants', body)).json;

    expect(grant).toMatchObject({ status: 'pending', dnsRecord: { type: 'TXT', name: '_leadoko.g-test.com' } });
    expect(grant.dnsRecord.value).toMatch(/^leadoko-verify=/);
    expect((await anna.post('/mailbox-grants', body)).json.id).toBe(grant.id);
    expect((await ben.post('/mailbox-grants', { ...body, adminEmail: 'x@g-test.com' })).json.code).toBe(
      'GRANT_DOMAIN_TAKEN'
    );
    expect((await ben.get(`/mailbox-grants/${grant.id}`)).status).toBe(404);
    expect((await ben.get('/mailbox-grants')).json).toEqual({ items: [], nextCursor: null });
  });

  it('will not activate without the DNS record, and saves the reason', async () => {
    const grant = (
      await anna.post('/mailbox-grants', { provider: 'google', domain: 'g-test.com', adminEmail: 'admin@g-test.com' })
    ).json;

    expect((await anna.post(`/mailbox-grants/${grant.id}/check`)).json.code).toBe('GRANT_PROOF_MISSING');
    expect((await anna.get(`/mailbox-grants/${grant.id}`)).json.lastError).toContain('DNS record');
    expect((await ben.post(`/mailbox-grants/${grant.id}/check`)).status).toBe(404);
  });

  it('starts "Sign in with Google" for any admin, limited to a connection only by the workspace that owns it', async () => {
    const start = await anna.post('/mailbox-grants/google-sign-in', {});
    if (!process.env.GOOGLE_SIGNIN_CLIENT_ID) {
      expect(start.json.code).toBe('CONNECT_METHOD_OFF');
      return;
    }
    const url = new URL(start.json.url);
    expect(url.hostname).toBe('accounts.google.com');
    expect(url.searchParams.get('scope')).toBe('openid email');
    expect(url.searchParams.get('prompt')).toBe('select_account');
    expect(url.searchParams.get('state')).toMatch(/^[\w-]{20,64}$/);

    const grant = (
      await anna.post('/mailbox-grants', { provider: 'google', domain: 'g-test.com', adminEmail: 'admin@g-test.com' })
    ).json;
    const again = new URL((await anna.post('/mailbox-grants/google-sign-in', { grantId: grant.id })).json.url);
    expect(again.searchParams.get('hd')).toBe('g-test.com');
    expect((await ben.post('/mailbox-grants/google-sign-in', { grantId: grant.id })).status).toBe(404);
  });

  it('refuses staff lists and connects until the grant is active', async () => {
    const grant = (
      await anna.post('/mailbox-grants', { provider: 'google', domain: 'g-test.com', adminEmail: 'admin@g-test.com' })
    ).json;

    expect((await anna.get(`/mailbox-grants/${grant.id}/users`)).json.code).toBe('GRANT_NOT_APPROVED');
    expect((await anna.post(`/mailbox-grants/${grant.id}/mailboxes`, { addresses: ['a@g-test.com'] })).json.code).toBe(
      'GRANT_NOT_APPROVED'
    );
    expect((await anna.post(`/mailbox-grants/${grant.id}/mailboxes`, { addresses: [] })).json.code).toBe(
      'VALIDATION_FAILED'
    );
  });

  it('gives a Microsoft consent link only for a Microsoft grant', async () => {
    const microsoft = (await anna.post('/mailbox-grants', { provider: 'microsoft', domain: 'm-test.com' })).json;
    const google = (await anna.get('/mailbox-grants?search=G-TEST')).json.items.find(
      (g: { provider: string }) => g.provider === 'google'
    );

    // The admin signs in first, so the link is a sign-in, not the approval itself.
    const link = new URL((await anna.post(`/mailbox-grants/${microsoft.id}/microsoft-consent`)).json.url);
    expect(link.pathname).toBe('/organizations/oauth2/v2.0/authorize');
    expect(link.searchParams.get('scope')).toBe('openid profile email');
    expect((await anna.post(`/mailbox-grants/${google.id}/microsoft-consent`)).status).toBe(404);
  });

  it('never takes a typed-in approval as proof, with or without the admin sign-in state', async () => {
    // Anyone can type admin_consent=True&tenant=… into the callback address, so it never activates a connection.
    const microsoft = (await anna.get('/mailbox-grants')).json.items.find(
      (g: { provider: string }) => g.provider === 'microsoft'
    );
    const forge = (state: string) =>
      anna.get(
        `/mailboxes/microsoft/callback?admin_consent=True&tenant=33333333-3333-3333-3333-333333333333&state=${state}`
      );

    const signIn = new URL((await anna.post(`/mailbox-grants/${microsoft.id}/microsoft-consent`)).json.url);
    const skippedSignIn = await forge(signIn.searchParams.get('state') ?? '');
    expect(skippedSignIn.location).toContain('error=CONNECT_EXPIRED');

    // Even holding an approval state, a grant whose admin never signed in is not approved.
    const approval = await api.app.get(OAuthStateStore).create({
      purpose: 'microsoft_org',
      userId: annaUserId,
      workspaceId: annaWorkspace,
      grantId: microsoft.id,
    });
    const forged = await forge(approval);
    expect(forged.location).toContain('error=GRANT_NOT_APPROVED');
    expect(forged.location).not.toContain('active=true');
  });

  it('removes a grant, only from its own workspace, and records it', async () => {
    const microsoft = (await anna.get('/mailbox-grants?status=pending')).json.items.find(
      (g: { provider: string }) => g.provider === 'microsoft'
    );

    expect((await ben.delete(`/mailbox-grants/${microsoft.id}`)).status).toBe(404);
    expect((await anna.delete(`/mailbox-grants/${microsoft.id}`)).status).toBe(204);
    expect((await anna.get(`/mailbox-grants/${microsoft.id}`)).status).toBe(404);

    const entries = await testDb(api).auditEntry.findMany({
      where: { workspaceId: annaWorkspace },
      distinct: ['action'],
      select: { action: true },
    });
    const actions = entries.map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['grant.created', 'grant.removed', 'mailbox.disconnected']));
  });
});

describe('Domain records', () => {
  const domains = () => api.app.get(DomainsService);

  it('gives shared mail services no domain, and a business domain exactly one owner', async () => {
    const annaId = annaWorkspace;
    const benId = (await ben.get('/workspaces/current')).json.id;

    expect((await domains().attachMailbox(annaId, 'someone@gmail.com', 'google')) ?? undefined).toBeUndefined();
    const first = await domains().attachMailbox(annaId, 'a@example.com', 'google');
    expect(first).toBeDefined();
    expect(await domains().attachMailbox(annaId, 'b@example.com', 'google')).toBe(first);
    // Another workspace on the same domain still connects its inbox, just without the domain record.
    expect((await domains().attachMailbox(benId, 'c@example.com', 'google')) ?? undefined).toBeUndefined();

    const list = (await anna.get('/domains')).json;
    expect(list.items).toEqual([
      expect.objectContaining({ name: 'example.com', dns: expect.objectContaining({ state: 'unknown' }) }),
    ]);
    expect((await anna.get('/domains?status=failing')).json.items).toEqual([]);
    expect((await anna.get('/domains?search=KITE')).json.items).toHaveLength(1);
    expect((await ben.get('/domains')).json).toEqual({ items: [], nextCursor: null });
    expect((await ben.post(`/domains/${first}/check`)).status).toBe(404);
  });

  it.skipIf(!online)('checks the real records on demand', async () => {
    const [domain] = (await anna.get('/domains')).json.items;
    const checked = (await anna.post(`/domains/${domain.id}/check`)).json;

    expect(checked.dns).toMatchObject({ state: 'passing', spf: true, dmarc: true, problems: [] });
    expect(checked.dns.checkedAt).toBeTruthy();
  });
});

describe('Reconnect needed', () => {
  it.skipIf(!online)('marks an inbox whose password is refused twice, and leaves others alone', async () => {
    const db = testDb(api);
    const key = secretKeyFromBase64(process.env.MAILBOX_ENCRYPTION_KEY ?? '');
    const refused = await db.mailbox.create({
      data: {
        workspaceId: annaWorkspace,
        address: NOBODY_AT_GMAIL,
        kind: 'client',
        provider: 'google',
        auth: 'app_password',
        status: 'connected',
        secretSealed: sealMailboxSecret({ kind: 'app_password', password: 'abcdefghijklmnop' }, key),
      },
    });
    // A server that cannot be found says nothing about the login, so this one must stay as it is.
    const unreachable = await db.mailbox.create({
      data: {
        workspaceId: annaWorkspace,
        address: 'x@nowhere.example',
        kind: 'client',
        provider: 'imap',
        auth: 'password',
        status: 'connected',
        server: {
          imapHost: 'imap.nowhere.example',
          imapPort: 993,
          imapSecurity: 'tls',
          smtpHost: 'smtp.nowhere.example',
          smtpPort: 465,
          smtpSecurity: 'tls',
          username: 'x@nowhere.example',
        },
        secretSealed: sealMailboxSecret({ kind: 'server_password', imapPassword: 'p', smtpPassword: 'p' }, key),
      },
    });
    const workspaceId = annaWorkspace;
    const read = async () => ({
      refused: await db.mailbox.findFirst({ where: { id: refused.id, workspaceId } }),
      unreachable: await db.mailbox.findFirst({ where: { id: unreachable.id, workspaceId } }),
    });

    await api.app.get(LoginChecksService).checkAll();
    let now = await read();
    expect(now.refused).toMatchObject({ status: 'connected', authFailingSince: expect.any(Date) });
    expect(now.unreachable?.authFailingSince).toBeNull();

    await api.app.get(LoginChecksService).checkAll();
    now = await read();
    expect(now.refused?.status).toBe('reconnect');
    expect(now.unreachable?.status).toBe('connected');

    await db.mailbox.deleteMany({ where: { id: { in: [refused.id, unreachable.id] }, workspaceId } });
  });
});

describe('Names from the company directory', () => {
  it('fills in a missing name on a whole-company connect, and never replaces one already set', async () => {
    const service = api.app.get(MailboxesService);
    const workspace = { id: annaWorkspace, role: 'owner' as const };
    const grantId = newId();
    const connect = (address: string, displayName?: string) =>
      service.connectThroughGrant({ workspace, userId: 'u', address, provider: 'google', grantId, displayName });

    expect((await connect('dir.name@grant-test.co.uk', 'Priya Shah')).displayName).toBe('Priya Shah');
    // A reconnect with a different directory name keeps the name already there.
    expect((await connect('dir.name@grant-test.co.uk', 'P Shah')).displayName).toBe('Priya Shah');
    expect((await connect('no.name@grant-test.co.uk')).displayName ?? undefined).toBeUndefined();
  });
});

describe('POST /mailboxes/:id/placement-test', () => {
  it('starts the 3-day test once on a connected inbox, never across workspaces, and refuses a second start', async () => {
    const id = await seedMailbox('placement.mb@gmail.com');

    expect((await ben.post(`/mailboxes/${id}/placement-test`)).status).toBe(404);
    const started = await anna.post(`/mailboxes/${id}/placement-test`);
    expect(started.json).toMatchObject({ id, status: 'testing' });
    expect(started.json).not.toHaveProperty('secretSealed');
    const stored = await testDb(api).mailbox.findFirst({ where: { id, workspaceId: annaWorkspace } });
    expect(stored?.warmup.test).toMatchObject({ daysPlanned: 0 });
    expect(stored?.warmup.test?.startedAt).toBeInstanceOf(Date);

    expect((await anna.post(`/mailboxes/${id}/placement-test`)).json.code).toBe('MAILBOX_NOT_TESTABLE');
    expect(
      await testDb(api).auditEntry.count({
        where: { workspaceId: annaWorkspace, action: 'mailbox.placement_test_started' },
      })
    ).toBe(1);
    await anna.delete(`/mailboxes/${id}`);
  });
});
