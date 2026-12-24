import { randomUUID } from 'node:crypto';
import { loadConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG } from '@leadoko/application-generic/config/config.module';
import { LEAD_AI, type LeadAi } from '@leadoko/application-generic/providers/ai/lead-ai';
import { newId } from '@leadoko/dal/ids';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, giveKeys, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/sending.md, Writing help: the routes against the test database with Claude replaced by a script. Nothing is
// ever spent: the fake answers from a list, and the "off" api has no model at all.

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
const onConfig = { ...loadConfig(process.env), PAID_CALLS_DISABLED: false };

let api: TestApi;
let anna: Client;
let ben: Client;
let workspaceId: string;

beforeAll(async () => {
  api = await startTestApi([
    { provide: APP_CONFIG, useValue: onConfig },
    { provide: LEAD_AI, useValue: () => scripted },
  ]);
  anna = await signIn(api, 'anna.writing@example.com', 'Anna Writing');
  ben = await signIn(api, 'ben.writing@example.com', 'Ben Writing');
  workspaceId = (await anna.get('/workspaces/current')).json.id;
  await giveKeys(api, workspaceId, ['anthropic']);
});

afterAll(async () => {
  await api?.app.close();
});

async function seedReply(): Promise<string> {
  const db = testDb(api);
  const mailbox = await db.mailbox.create({
    data: {
      workspaceId,
      address: `${randomUUID()}@ours.com`,
      kind: 'client',
      provider: 'imap',
      auth: 'password',
      status: 'ready',
    },
  });
  const stored = await db.inboundMessage.create({
    data: {
      workspaceId,
      mailboxId: mailbox.id,
      kind: 'reply',
      providerMessageId: `imap-${randomUUID()}`,
      placement: 'inbox',
      receivedAt: new Date(),
      fromAddress: 'tom@prospect.com',
      excerpt: 'Yes, Thursday works. Call me after 2.',
      outboundKey: `campaign:${newId()}:${newId()}:0`,
      announcedAt: new Date(),
    },
  });
  return stored.id;
}

describe('writing help', () => {
  it('writes a first email in the chosen tone, with the campaign’s tags, and writes a ledger row', async () => {
    scripted.script.push(
      JSON.stringify({
        subject: 'Quick one, {{firstName}}',
        body: 'Hi {{firstName}},\n\nWorth a chat about {{company}} — soon?\n\nThanks,',
      })
    );
    const reply = await anna.post('/writing/email', { who: 'Gyms in Leeds', tone: 'short', variant: 1 });
    expect(reply.status).toBe(201);
    expect(reply.json).toEqual({
      subject: 'Quick one, {{firstName}}',
      body: 'Hi {{firstName}},\n\nWorth a chat about {{company}}, soon?\n\nThanks,',
    });
    expect(scripted.asked.at(-1)).toContain('<who_it_is_for>\nGyms in Leeds\n</who_it_is_for>');
    const row = await testDb(api).usageEntry.findFirst({
      where: { billedWorkspaceId: workspaceId, op: 'write_email' },
    });
    expect(row).toMatchObject({ provider: 'claude', result: 'answered', inputTokens: 500, outputTokens: 80 });
    expect(row?.costMicroUsd).toBeGreaterThan(0);
  });

  it('answers a reply from what the person said; another workspace’s reply is 404', async () => {
    const replyId = await seedReply();
    scripted.script.push(
      JSON.stringify({ body: 'Hi Tom,\n\nThursday after 2 is great. I will call you then.\n\nThanks,' })
    );
    const reply = await anna.post('/writing/reply', { replyId });
    expect(reply.status).toBe(201);
    expect(reply.json.body).toContain('Thursday after 2');
    expect(scripted.asked.at(-1)).toContain('<their_reply>\nYes, Thursday works. Call me after 2.\n</their_reply>');

    expect((await ben.post('/writing/reply', { replyId })).status).toBe(404);
    expect((await anna.post('/writing/reply', { replyId: 'nope' })).json.code).toBe('VALIDATION_FAILED');
  });

  it('turns an unusable answer or a failed call into one plain error, and still records the spend', async () => {
    scripted.script.push(JSON.stringify({ subject: 'Hi', body: 'Hi {{frstName}}' }));
    const unusable = await anna.post('/writing/email', { who: 'Gyms', tone: 'friendly' });
    expect(unusable.status).toBe(502);
    expect(unusable.json.code).toBe('WRITING_FAILED');
    expect(
      await testDb(api).usageEntry.count({
        where: { billedWorkspaceId: workspaceId, op: 'write_email', result: 'unusable' },
      })
    ).toBe(1);

    scripted.script.push(new Error('overloaded'));
    expect((await anna.post('/writing/email', { who: 'Gyms', tone: 'friendly' })).json.code).toBe('WRITING_FAILED');
  });

  it('refuses a request without who it is for or with an unknown tone', async () => {
    expect((await anna.post('/writing/email', { who: '', tone: 'short' })).json.code).toBe('VALIDATION_FAILED');
    expect((await anna.post('/writing/email', { who: 'Gyms', tone: 'shouty' })).json.code).toBe('VALIDATION_FAILED');
    expect(scripted.asked).toHaveLength(4);
  });
});

describe("without the workspace's own Anthropic key", () => {
  it('is refused with a message that names the key and where to add it, and asks nothing', async () => {
    const asked = scripted.asked.length;
    const reply = await ben.post('/writing/email', { who: 'Gyms in Leeds', tone: 'friendly' });
    expect(reply.status).toBe(409);
    expect(reply.json.code).toBe('ANTHROPIC_KEY_MISSING');
    expect(reply.json.message).toContain('Settings, API keys');
    expect(scripted.asked).toHaveLength(asked);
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
    carl = await signIn(offApi, 'carl.writing@example.com', 'Carl Writing');
    await giveKeys(offApi, (await carl.get('/workspaces/current')).json.id, ['anthropic']);
  });

  afterAll(async () => {
    await offApi?.app.close();
  });

  it('says so in plain words and asks Claude nothing', async () => {
    const asked = scripted.asked.length;
    const reply = await carl.post('/writing/email', { who: 'Gyms in Leeds', tone: 'friendly' });
    expect(reply.status).toBe(503);
    expect(reply.json.code).toBe('WRITING_OFF');
    expect(reply.json.message).toContain('switched off');
    expect(scripted.asked).toHaveLength(asked);
  });
});
