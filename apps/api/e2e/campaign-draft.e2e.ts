import { KIND_OF_BUSINESS_QUESTION } from '@leadoko/application-generic/campaigns/campaign-draft';
import { loadConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG } from '@leadoko/application-generic/config/config.module';
import { LEAD_AI, type LeadAi } from '@leadoko/application-generic/providers/ai/lead-ai';
import { HTTP_FETCH } from '@leadoko/application-generic/providers/http-fetch';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, giveKeys, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/sending.md, Draft: "Tell us about your campaign" against the test database with Claude and Hunter replaced
// by scripts. Nothing is ever spent: the fake answers from a list, and the "off" api has paid calls disabled.

const ANSWER = {
  name: 'Vegan cafés in Bristol',
  business: 'Vegan cafés',
  place: 'Bristol',
  who: 'Owner',
  offer: 'a free case of oat milk',
  subject: 'Something for {{company}}',
  body: 'Hi {{firstName}},\n\nWould {{company}} like a free case to try?\n\nThanks,',
  filters: { countries: ['GB'], cities: ['Bristol'], industries: ['Food & Beverages'] },
};

/** Answers each question from a script and keeps what it was asked. */
class ScriptedAi implements LeadAi {
  readonly asked: string[] = [];
  readonly script: (string | Error)[] = [];

  async ask(prompt: { user: string }) {
    this.asked.push(prompt.user);
    const next = this.script.shift();
    if (next instanceof Error) throw next;
    return { text: next ?? null, model: 'claude-haiku-5-5', inputTokens: 500, outputTokens: 80 };
  }
}

const scripted = new ScriptedAi();
let discoverResults: number | null = 240;
const fakeFetch: typeof fetch = async (input) => {
  const url = String(input);
  if (url.includes('/discover')) {
    return new Response(JSON.stringify({ data: [], meta: { results: discoverResults } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }
  throw new Error(`Unexpected request to ${url}`);
};
const onConfig = {
  ...loadConfig(process.env),
  PAID_CALLS_DISABLED: false,
};

let api: TestApi;
let anna: Client;

beforeAll(async () => {
  api = await startTestApi([
    { provide: APP_CONFIG, useValue: onConfig },
    { provide: LEAD_AI, useValue: () => scripted },
    { provide: HTTP_FETCH, useValue: fakeFetch },
  ]);
  anna = await signIn(api, 'anna.draft@example.com', 'Anna Draft');
  await giveKeys(api, (await anna.get('/workspaces/current')).json.id, ['anthropic', 'hunter']);
});

afterAll(async () => {
  await api?.app.close();
});

describe('POST /campaigns/draft', () => {
  it('turns what was said into a draft in our merge tags, with Discover’s count, and writes the ledger', async () => {
    scripted.script.push(JSON.stringify(ANSWER));
    const reply = await anna.post('/campaigns/draft', { said: 'Owners of vegan cafés in Bristol, free oat milk.' });
    expect(reply.status).toBe(201);
    const { filters: _filters, ...fields } = ANSWER;
    expect(reply.json).toEqual({
      outcome: 'draft',
      ...fields,
      estimate: 240,
      widened: false,
      why: '',
      // What was really searched, shown under the count.
      searched: { industries: ['Food & Beverages'], keywords: [], places: ['Bristol', 'GB'] },
    });
    expect(reply.json.body).toContain('{{firstName}}');
    expect(scripted.asked.at(-1)).toContain('<what_they_said>\nOwners of vegan cafés in Bristol, free oat milk.');
    expect(scripted.asked.at(-1)).not.toContain('<current_draft>');
    expect(await testDb(api).usageEntry.count({ where: { op: 'draft_campaign', result: 'draft' } })).toBe(1);

    // The same words again: the same plan, without asking Claude a second time.
    const asked = scripted.asked.length;
    const again = await anna.post('/campaigns/draft', { said: 'Owners of vegan cafés in Bristol, free oat milk.' });
    expect(again.json).toEqual(reply.json);
    expect(scripted.asked).toHaveLength(asked);
  });

  it('changes the draft so far when asked, and hides the count rather than guess it', async () => {
    discoverResults = null;
    scripted.script.push(JSON.stringify({ ...ANSWER, name: 'Bristol cafés' }));
    const { filters: _filters, ...current } = ANSWER;
    const reply = await anna.post('/campaigns/draft', { said: 'call it Bristol cafés', current });
    expect(reply.json.name).toBe('Bristol cafés');
    expect(reply.json.estimate).toBeNull();
    expect(scripted.asked.at(-1)).toContain('<current_draft>');
    discoverResults = 240;
  });

  it('asks one question, or says no kindly, instead of guessing a plan', async () => {
    const question = {
      outcome: 'question',
      message: 'What kind of business is Landa Bazar? For example, grocery shops.',
    };
    scripted.script.push(JSON.stringify(question));
    expect((await anna.post('/campaigns/draft', { said: 'I want to reach Landa Bazar in London' })).json).toEqual(
      question
    );
    const no = { outcome: 'cannot', message: 'Leadoko emails businesses only, not members of the public.' };
    scripted.script.push(JSON.stringify(no));
    expect((await anna.post('/campaigns/draft', { said: 'Every mum in Leeds who just had a baby' })).json).toEqual(no);

    // A "plan" with no kind of business to search for is turned into the question, never counted as the world.
    scripted.script.push(JSON.stringify({ ...ANSWER, filters: { countries: ['GB'], cities: ['London'] } }));
    const vague = await anna.post('/campaigns/draft', { said: 'Businesses in London please' });
    expect(vague.json).toEqual({ outcome: 'question', message: KIND_OF_BUSINESS_QUESTION });
  });

  it('refuses too little said, and an answer in the wrong shape is a plain error, never shown', async () => {
    expect((await anna.post('/campaigns/draft', { said: 'cafés' })).json.code).toBe('VALIDATION_FAILED');
    scripted.script.push(JSON.stringify({ ...ANSWER, body: 'Hi {{frstName}}' }));
    const bad = await anna.post('/campaigns/draft', { said: 'Owners of vegan cafés in Bristol.' });
    expect(bad.json.code).toBe('DRAFT_FAILED');
    // Asked once more before giving up, and both tries are on the ledger.
    expect(await testDb(api).usageEntry.count({ where: { op: 'draft_campaign', result: 'unusable' } })).toBe(2);
  });

  it('a member who is not an owner or admin cannot draft', async () => {
    const annaWorkspace = (await anna.get('/workspaces/current')).json.id;
    const cara = await signIn(api, 'cara.draft@example.com', 'Cara Draft');
    const me = (await cara.get('/me')).json.user.userId;
    await testDb(api).member.create({ data: { workspaceId: annaWorkspace, userId: me, role: 'member' } });
    const headers = { 'x-workspace-id': annaWorkspace };
    expect((await cara.post('/campaigns/draft', { said: 'Owners of vegan cafés in Bristol.' }, headers)).status).toBe(
      403
    );
  });
});

describe("without the workspace's own Anthropic key", () => {
  it('is refused with a message that names the key and where to add it, and asks nothing', async () => {
    const ben = await signIn(api, 'ben.draft@example.com', 'Ben Draft');
    const before = scripted.asked.length;
    const reply = await ben.post('/campaigns/draft', { said: 'Owners of vegan cafés in Bristol.' });
    expect(reply.status).toBe(409);
    expect(reply.json.code).toBe('ANTHROPIC_KEY_MISSING');
    expect(reply.json.message).toContain('Settings, API keys');
    expect(scripted.asked.length).toBe(before);
  });
});

describe('with paid calls switched off', () => {
  let offApi: TestApi;
  let carl: Client;

  beforeAll(async () => {
    offApi = await startTestApi([
      { provide: APP_CONFIG, useValue: { ...onConfig, PAID_CALLS_DISABLED: true } },
      { provide: LEAD_AI, useValue: () => scripted },
    ]);
    carl = await signIn(offApi, 'carl.draft@example.com', 'Carl Draft');
    await giveKeys(offApi, (await carl.get('/workspaces/current')).json.id, ['anthropic']);
  });

  afterAll(async () => {
    await offApi?.app.close();
  });

  it('says so in plain words and asks Claude nothing', async () => {
    const before = scripted.asked.length;
    const reply = await carl.post('/campaigns/draft', { said: 'Owners of vegan cafés in Bristol.' });
    expect(reply.status).toBe(503);
    expect(reply.json.code).toBe('DRAFT_UNAVAILABLE');
    expect(reply.json.message).toBe('Leadoko can’t set this up right now. Try again later.');
    expect(scripted.asked.length).toBe(before);
  });
});
