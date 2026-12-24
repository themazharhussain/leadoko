import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, forgetLinkLimits, openLink, requestLink, signIn, testDb, testIp } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

let api: TestApi;

beforeAll(async () => {
  api = await startTestApi();
});

afterAll(async () => {
  await api?.app.close();
});

describe('Sign-in', () => {
  it('signs in through the emailed link and gets a session', async () => {
    const anna = await signIn(api, 'anna.auth@example.com', 'Anna Auth');

    const session = await anna.get('/auth/get-session');
    expect(session.status).toBe(200);
    expect(session.json.user.email).toBe('anna.auth@example.com');
  });

  it('sends a link that works once only', async () => {
    await signIn(api, 'once.auth@example.com');
    const link = new URL(api.mailer.lastLinkTo('once.auth@example.com'));

    const again = await new Client(api).get(link.pathname + link.search);
    // A used or expired link lands on the sign-in page, which explains it, never on a dashboard that bounces.
    const landing = new URL(again.location);
    expect(landing.pathname).toBe('/login');
    expect(landing.searchParams.get('error')).toBe('INVALID_TOKEN');
  });

  it('refuses a callback address outside our own app, so a real sign-in email can never lead elsewhere', async () => {
    for (const callbackURL of ['https://evil.example/steal', '//evil.example']) {
      const signInReply = await requestLink(api, 'sign-in', { email: 'evil.auth@example.com', callbackURL });
      const signUpReply = await requestLink(api, 'sign-up', {
        email: 'evil.auth@example.com',
        name: 'Eve',
        callbackURL,
      });
      expect(signInReply.json.code, callbackURL).toBe('INVALID_CALLBACK_URL');
      expect(signUpReply.json.code, callbackURL).toBe('INVALID_CALLBACK_URL');
    }
    expect(api.mailer.sentTo('evil.auth@example.com')).toEqual([]);
  });

  it('signs out', async () => {
    const ben = await signIn(api, 'ben.auth@example.com');

    expect((await ben.post('/auth/sign-out')).status).toBe(200);
  });

  it('keeps every Better Auth route we do not use closed', async () => {
    const anonymous = new Client(api);
    // Sign-in links are asked for through /sign-in/link and /sign-up/link only, never Better Auth's own route.
    for (const path of [
      '/auth/sign-in/magic-link',
      '/auth/sign-in/social',
      '/auth/sign-up/email',
      '/auth/delete-user',
    ]) {
      expect((await anonymous.post(path, {})).status, path).toBe(404);
    }
  });

  it('refuses a cross-site request carrying a valid session', async () => {
    const anna = await signIn(api, 'anna.auth@example.com');

    const reply = await anna.patch('/workspaces/current', { name: 'Hacked' });
    expect(reply.status).toBe(200);
    const crossSite = await anna.request(
      'PATCH',
      '/workspaces/current',
      { name: 'Hacked' },
      {
        origin: 'https://evil.example',
        'sec-fetch-site': 'cross-site',
      }
    );
    expect(crossSite.status).toBe(403);
  });
});

// docs/security.md: which email each request gets, while every reply looks the same.
describe('Sign-in and sign-up emails', () => {
  const countUsers = (email: string) => testDb(api).user.count({ where: { email } });
  const countWorkspaces = () => testDb(api).workspace.count();
  const lastSubjectTo = (email: string) => api.mailer.sentTo(email).at(-1)?.subject;

  it('signs a person with an account in through the sign-in page', async () => {
    const before = await signIn(api, 'sally.auth@example.com', 'Sally Signin');
    const userId = (await before.get('/auth/get-session')).json.user.id;

    await forgetLinkLimits(api);
    await requestLink(api, 'sign-in', { email: 'Sally.Auth@Example.com ' });
    expect(lastSubjectTo('sally.auth@example.com')).toBe('Your Leadoko sign-in link');
    const after = await openLink(api, api.mailer.lastLinkTo('sally.auth@example.com'));
    expect((await after.get('/auth/get-session')).json.user.id).toBe(userId);
  });

  it('sends nothing to an address signing in without an account, and creates nothing', async () => {
    const workspacesBefore = await countWorkspaces();

    await requestLink(api, 'sign-in', { email: 'nobody.auth@example.com' });
    expect(api.mailer.sentTo('nobody.auth@example.com')).toEqual([]);
    expect(await countUsers('nobody.auth@example.com')).toBe(0);
    expect(await countWorkspaces()).toBe(workspacesBefore);
  });

  it('creates the account from the sign-up page with the name typed', async () => {
    await requestLink(api, 'sign-up', { email: 'nina.auth@example.com', name: 'Nina New' });
    expect(lastSubjectTo('nina.auth@example.com')).toBe('Your Leadoko sign-in link');
    expect(await countUsers('nina.auth@example.com')).toBe(0);

    const nina = await openLink(api, api.mailer.lastLinkTo('nina.auth@example.com'));
    const me = (await nina.get('/me')).json;
    expect(me.user.name).toBe('Nina New');
    expect(me.workspaces).toEqual([expect.objectContaining({ name: "Nina's workspace", role: 'owner' })]);
  });

  it('signs a person who signs up again in to the account they have, without renaming it', async () => {
    const first = await signIn(api, 'olga.auth@example.com', 'Olga Original');
    const userId = (await first.get('/auth/get-session')).json.user.id;

    await forgetLinkLimits(api);
    await requestLink(api, 'sign-up', {
      email: 'olga.auth@example.com',
      name: 'Someone Else',
      callbackURL: 'http://localhost:3000/interested?welcome=1',
    });
    expect(lastSubjectTo('olga.auth@example.com')).toBe('You already have a Leadoko account');
    // The welcome state is for new accounts only, so the link lands on the normal page.
    const landing = new URL(api.mailer.lastLinkTo('olga.auth@example.com')).searchParams.get('callbackURL');
    expect(landing).toBe('http://localhost:3000/interested');
    const again = await openLink(api, api.mailer.lastLinkTo('olga.auth@example.com'));
    const session = (await again.get('/auth/get-session')).json;
    expect(session.user.id).toBe(userId);
    expect(session.user.name).toBe('Olga Original');
    expect(await countUsers('olga.auth@example.com')).toBe(1);
  });

  it('answers all four cases with the same reply', async () => {
    await signIn(api, 'same.auth@example.com');
    await forgetLinkLimits(api);
    const replies = [
      await requestLink(api, 'sign-in', { email: 'same.auth@example.com' }),
      await requestLink(api, 'sign-in', { email: 'same.none@example.com' }),
      await requestLink(api, 'sign-up', { email: 'same.new@example.com', name: 'Sam New' }),
      await forgetLinkLimits(api).then(() =>
        requestLink(api, 'sign-up', { email: 'same.auth@example.com', name: 'Sam Again' })
      ),
    ];

    for (const reply of replies) {
      expect({ status: reply.status, json: reply.json, cookies: reply.cookies }).toEqual({
        status: 200,
        json: { status: true },
        cookies: [],
      });
    }
  });

  it('sends up to 10 links a minute to an address, and says how long to wait', async () => {
    const replies = [];
    for (let attempt = 0; attempt < 13; attempt++) {
      replies.push(
        // From the sign-up page, so every request under the limit sends an email (signing in without an account sends
        // none); the limit itself counts both pages alike.
        await requestLink(api, 'sign-up', { email: 'flood.auth@example.com', name: 'Flo' })
      );
    }

    expect(api.mailer.sentTo('flood.auth@example.com')).toHaveLength(10);
    expect(replies.slice(0, 10).map((reply) => reply.status)).toEqual(Array(10).fill(200));
    for (const reply of replies.slice(10)) {
      expect(reply.status).toBe(429);
      expect(reply.json.code).toBe('SIGN_IN_LINKS_LIMITED');
      expect(reply.json.message).toBe('Too many links asked for. Try again in 1 minute.');
    }
  });

  it('says the same about the limit whether or not the address has an account', async () => {
    await signIn(api, 'limit.known@example.com', 'Known Person');
    const ask = (email: string) => requestLink(api, 'sign-in', { email });
    for (let attempt = 0; attempt < 5; attempt++) {
      await ask('limit.known@example.com');
      await ask('limit.unknown@example.com');
    }
    const known = await ask('limit.known@example.com');
    const unknown = await ask('limit.unknown@example.com');
    expect([known.status, known.json.code]).toEqual([unknown.status, unknown.json.code]);
  });

  it('sends up to 10 links a minute from one IP', async () => {
    const ip = testIp();
    const emails = Array.from({ length: 13 }, (_, index) => `ip${index}.auth@example.com`);
    const statuses = [];
    for (const email of emails) statuses.push((await requestLink(api, 'sign-up', { email, name: 'Ivy' }, ip)).status);

    expect(statuses).toEqual([...Array(10).fill(200), 429, 429, 429]);
    expect(emails.filter((email) => api.mailer.sentTo(email).length > 0)).toHaveLength(10);
  });
});
