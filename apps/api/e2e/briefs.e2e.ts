import { DailyNeedService } from '@leadoko/application-generic/briefs/daily-need.service';
import { MorningService } from '@leadoko/application-generic/briefs/morning.service';
import { WaitlistService } from '@leadoko/application-generic/briefs/waitlist.service';
import { LEAD_AI, type LeadAi } from '@leadoko/application-generic/providers/ai/lead-ai';
import { HTTP_FETCH } from '@leadoko/application-generic/providers/http-fetch';
import { RESOLVE_HOST } from '@leadoko/application-generic/providers/website/website-check.service';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/outreach.md: briefs, the waiting list, the morning pick, review-first and credits. Hunter, MillionVerifier
// and Claude are fakes here, so nothing is ever spent; the real calls are checked by hand with real keys.

const PLAN = {
  summary: 'UK cleaning firms with 11 to 200 staff; reach the operations lead.',
  filters: { countries: ['GB'], industries: ['Cleaning'] },
  sliceIndustries: ['Cleaning', 'Facilities'],
  sliceRegions: [
    { country: 'GB', city: 'Manchester' },
    { country: 'GB', city: 'Leeds' },
  ],
  sliceHeadcounts: ['11-50', '51-200'],
  targetRoles: { departments: ['operations'], seniority: ['senior', 'executive'], titles: [] },
  exclusions: [],
};

// What each fake provider answers, by what was asked; a test changes these before it runs.
const answers = {
  ai: { plan: PLAN as unknown, score: { score: 80, reason: 'A cleaning firm in the North West' } as unknown },
  discover: [] as { domain: string; organization: string; emails_count: { personal: number; total: number } }[],
  // Domain Search answers, by domain; a domain not listed has nobody.
  peopleByDomain: {} as Record<string, Record<string, unknown>[]>,
  verify: 'ok',
};

const fakeAi: LeadAi = {
  async ask(prompt) {
    const which = prompt.system.includes('search plan')
      ? answers.ai.plan
      : prompt.system.includes('fits a customer')
        ? answers.ai.score
        : prompt.system.includes('rank people')
          ? { ranked: [0] }
          : { lines: ['Saw your team works across the North West.'] };
    return { text: JSON.stringify(which), model: 'claude-sonnet-5-5', inputTokens: 10, outputTokens: 5 };
  },
};

const fakeFetch: typeof fetch = async (input) => {
  const url = String(input);
  const reply = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  if (url.includes('/discover')) return reply({ data: answers.discover, meta: { results: answers.discover.length } });
  if (url.includes('/domain-search')) {
    const domain = new URL(url).searchParams.get('domain') ?? '';
    return reply({ data: { domain, emails: answers.peopleByDomain[domain] ?? [] }, meta: {} });
  }
  if (url.includes('millionverifier')) return reply({ email: 'x', result: answers.verify, credits: 100, error: '' });
  // A company's homepage, read by the website check: a working business site.
  if (new URL(url).pathname === '/') {
    return new Response('<html><head><title>Cleaning services</title></head></html>', { status: 200 });
  }
  throw new Error(`Unexpected request to ${url}`);
};

let api: TestApi;
let anna: Client;
let ben: Client;
let annaWorkspace: string;
let campaignId: string;

beforeAll(async () => {
  Object.assign(process.env, {
    PAID_CALLS_DISABLED: 'false',
    ANTHROPIC_API_KEY: 'test-key',
    HUNTER_API_KEY: 'test-key',
    // Hunter is faked here, so its paid calls are switched on whatever .env.local says.
    HUNTER_CREDITS_DISABLED: 'false',
    MILLIONVERIFIER_API_KEY: 'test-key',
  });
  api = await startTestApi([
    { provide: LEAD_AI, useValue: fakeAi },
    { provide: HTTP_FETCH, useValue: fakeFetch },
    { provide: RESOLVE_HOST, useValue: async () => [{ address: '93.184.216.34' }] },
  ]);
  anna = await signIn(api, 'anna.brief@example.com', 'Anna Brief');
  ben = await signIn(api, 'ben.brief@example.com', 'Ben Brief');
  annaWorkspace = (await anna.get('/workspaces/current')).json.id;
  const db = testDb(api);
  const ready = await db.mailbox.create({
    data: {
      workspaceId: annaWorkspace,
      address: 'ready.brief@hf-test.co.uk',
      kind: 'client',
      provider: 'google',
      auth: 'app_password',
      status: 'ready',
      warmup: { readyAt: new Date(Date.now() - 86_400_000), day: 21, target: 40, mode: 'normal' },
    },
  });
  const campaign = await db.campaign.create({
    data: {
      workspaceId: annaWorkspace,
      name: 'Cleaning firms',
      status: 'active',
      mailboxIds: [ready.id],
      steps: [{ subject: 'Hello', body: 'Hi', offsetDays: 0 }],
      openTracking: false,
      createdBy: 'anna',
    },
  });
  campaignId = campaign.id;
});

afterAll(async () => {
  await api?.app.close();
});

describe('POST and GET /briefs', () => {
  it('turns plain words into a plan with slices, and answers 404 for a campaign in another workspace', async () => {
    const created = await anna.post('/briefs', {
      text: 'UK cleaning firms with field teams. Reach the operations lead.',
      campaignId,
    });
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({
      status: 'on',
      mode: 'auto',
      plan: { summary: PLAN.summary },
      counts: { slicesOpen: 8, waiting: 0 },
    });

    const listed = await anna.get('/briefs');
    expect(listed.json.items.map((brief: { id: string }) => brief.id)).toContain(created.json.id);
    expect((await ben.get(`/briefs/${created.json.id}`)).json.code).toBe('NOT_FOUND');
    expect((await ben.get('/briefs')).json.items).toEqual([]);
    expect((await ben.post('/briefs', { text: 'Anything at all for a brief', campaignId })).json.code).toBe(
      'NOT_FOUND'
    );
  });

  it('refuses a brief without a usable plan and a short brief', async () => {
    answers.ai.plan = { nonsense: true };
    expect((await anna.post('/briefs', { text: 'Reach everyone everywhere please', campaignId })).json.code).toBe(
      'AI_UNAVAILABLE'
    );
    answers.ai.plan = PLAN;
    expect((await anna.post('/briefs', { text: 'short', campaignId })).json.code).toBe('VALIDATION_FAILED');
  });
});

describe('the waiting list and the morning pick', () => {
  let briefId: string;

  beforeAll(async () => {
    const created = await anna.post('/briefs', {
      text: 'North West cleaning firms, 11 to 200 staff. Reach operations.',
      campaignId,
    });
    briefId = created.json.id;
  });

  it('fills the waiting list from Discover, skipping companies with no personal emails, scored once', async () => {
    answers.discover = [
      { domain: 'sparkle.co.uk', organization: 'Sparkle Ltd', emails_count: { personal: 3, total: 4 } },
      { domain: 'nobody.co.uk', organization: 'Nobody Ltd', emails_count: { personal: 0, total: 1 } },
      { domain: 'shine.co.uk', organization: 'Shine Ltd', emails_count: { personal: 2, total: 2 } },
    ];
    const outcome = await api.app.get(WaitlistService).fill(annaWorkspace, briefId);
    expect(outcome.added).toBe(2);

    const waitlist = await anna.get(`/briefs/${briefId}/waitlist?status=waiting`);
    expect(waitlist.json.items.map((entry: { domain: string }) => entry.domain).sort()).toEqual([
      'shine.co.uk',
      'sparkle.co.uk',
    ]);
    expect(waitlist.json.items[0]).toMatchObject({
      score: 80,
      reason: 'A cleaning firm in the North West',
      scored: true,
    });
    expect((await ben.get(`/briefs/${briefId}/waitlist`)).json.code).toBe('NOT_FOUND');
    // Every Discover call is on the ledger, free.
    expect(
      await testDb(api).usageEntry.count({
        where: { billedWorkspaceId: annaWorkspace, provider: 'hunter', op: 'discover' },
      })
    ).toBeGreaterThan(0);
  });

  it('counts one search per company, not when nobody is found, checks the address, and hands over', async () => {
    answers.peopleByDomain = {
      'sparkle.co.uk': [
        {
          value: 'jo@sparkle.co.uk',
          type: 'personal',
          confidence: 90,
          first_name: 'Jo',
          last_name: 'Bloggs',
          position: 'Operations Director',
          department: 'operations',
          seniority: 'executive',
        },
        { value: 'info@sparkle.co.uk', type: 'generic', confidence: 80 },
      ],
    };
    answers.verify = 'ok';
    const before = (await anna.get('/credits')).json;
    const tally = await api.app.get(MorningService).run(annaWorkspace, briefId, '2026-11-03');
    // Sparkle gives Jo; Shine has nobody, so its search does not count and the list is empty.
    expect(tally).toMatchObject({
      taken: 1,
      creditsUsed: 1,
      skipped: { nobody_found: 1 },
      stoppedBecause: 'waitlist_empty',
    });

    const picks = await anna.get(`/briefs/${briefId}/picks?status=queued`);
    expect(picks.json.items).toHaveLength(1);
    expect(picks.json.items[0]).toMatchObject({
      email: 'jo@sparkle.co.uk',
      firstName: 'Jo',
      verification: 'valid',
      companyDomain: 'sparkle.co.uk',
      openingLines: ['Saw your team works across the North West.'],
    });
    // Finding people never uses the month's emails; only sending does.
    expect((await anna.get('/credits')).json.remaining).toBe(before.remaining);
    expect((await testDb(api).company.findFirst({ where: { domain: 'shine.co.uk' } }))?.noEmails).toBe(true);
    const shine = await testDb(api).waitlistEntry.findFirst({
      where: { workspaceId: annaWorkspace, domain: 'shine.co.uk' },
    });
    expect(shine?.status).toBe('skipped');

    const queue = api.app.get<Queue>(getQueueToken(QUEUES.LEADS_ADD));
    const jobs = await queue.getJobs(['waiting', 'delayed', 'active', 'completed']);
    expect(jobs.some((job) => job.data.email === 'jo@sparkle.co.uk' && job.data.source === 'finder')).toBe(true);

    const runs = await anna.get(`/briefs/${briefId}/runs`);
    expect(runs.json.items[0]).toMatchObject({ day: '2026-11-03', taken: 1, creditsUsed: 1 });
    // The same day never runs twice.
    expect(await api.app.get(MorningService).run(annaWorkspace, briefId, '2026-11-03')).toBeNull();
  });
});

describe('review-first is off: a brief asked to wait for a tick still hands people over', () => {
  let briefId: string;

  beforeAll(async () => {
    const created = await anna.post('/briefs', {
      text: 'Leeds facilities firms, 11 to 200 staff. Reach the head of operations.',
      campaignId,
      mode: 'review',
    });
    briefId = created.json.id;
    expect(created.json.mode).toBe('auto');
    answers.discover = [{ domain: 'tidy.co.uk', organization: 'Tidy Ltd', emails_count: { personal: 1, total: 1 } }];
    await api.app.get(WaitlistService).fill(annaWorkspace, briefId);
    answers.peopleByDomain['tidy.co.uk'] = [
      {
        value: 'sam@tidy.co.uk',
        type: 'personal',
        confidence: 85,
        first_name: 'Sam',
        position: 'Head of Operations',
        department: 'operations',
        seniority: 'senior',
      },
    ];
    answers.verify = 'catch_all';
  });

  it('holds a risky address unless allowed, then queues the pick at once, even for a brief stored as review', async () => {
    const strict = await api.app.get(MorningService).run(annaWorkspace, briefId, '2026-11-05');
    expect(strict).toMatchObject({ taken: 0, skipped: { risky_not_allowed: 1, all_unusable: 1 } });

    expect((await anna.patch(`/briefs/${briefId}`, { allowRisky: true, mode: 'review' })).json.mode).toBe('auto');
    // A brief written before the switch may still say review in the database; it is handed over all the same.
    await testDb(api).brief.updateMany({
      where: { id: briefId, workspaceId: annaWorkspace },
      data: { mode: 'review' },
    });
    await testDb(api).waitlistEntry.updateMany({
      where: { workspaceId: annaWorkspace, domain: 'tidy.co.uk' },
      data: { status: 'waiting' },
    });
    const lenient = await api.app.get(MorningService).run(annaWorkspace, briefId, '2026-11-06');
    expect(lenient).toMatchObject({ taken: 1 });

    expect((await anna.get(`/briefs/${briefId}/picks?status=review`)).json.items).toHaveLength(0);
    const queued = await anna.get(`/briefs/${briefId}/picks?status=queued`);
    expect(queued.json.items).toHaveLength(1);
    const pickId = queued.json.items[0].id;
    expect((await anna.post(`/briefs/${briefId}/picks/approve`, { ids: [pickId] })).json).toEqual({ count: 0 });
    expect((await testDb(api).pick.findFirst({ where: { id: pickId, workspaceId: annaWorkspace } }))?.status).toBe(
      'queued'
    );
    const jobs = await api.app
      .get<Queue>(getQueueToken(QUEUES.LEADS_ADD))
      .getJobs(['waiting', 'delayed', 'active', 'completed']);
    expect(jobs.some((job) => job.data.email === 'sam@tidy.co.uk' && job.data.verification === 'risky')).toBe(true);
  });
});

describe('daily need', () => {
  it('counts every ready inbox for a campaign that sends from all of them, as a new campaign does', async () => {
    const all = await testDb(api).campaign.create({
      data: {
        workspaceId: annaWorkspace,
        name: 'Every ready inbox',
        status: 'active',
        sendFrom: 'all',
        mailboxIds: [],
        steps: [{ subject: 'Hello', body: 'Hi', offsetDays: 0 }],
        openTracking: false,
        createdBy: 'anna',
      },
    });
    const need = api.app.get(DailyNeedService);
    expect(await need.readySlots(annaWorkspace, all.id)).toBeGreaterThan(0);
    expect(await need.readySlots(annaWorkspace, all.id)).toBe(await need.readySlots(annaWorkspace, campaignId));
  });
});

describe('PATCH and DELETE /briefs/:id', () => {
  it('pauses, resumes, re-plans on an edit note, and deletes; another workspace sees nothing', async () => {
    const created = await anna.post('/briefs', {
      text: 'Catering firms in Liverpool with 20 to 100 staff. Reach the owner.',
      campaignId,
    });
    const briefId = created.json.id;
    expect((await anna.patch(`/briefs/${briefId}`, { status: 'paused' })).json).toMatchObject({
      status: 'paused',
      pausedReason: 'customer',
    });
    expect((await anna.patch(`/briefs/${briefId}`, { status: 'on' })).json).toMatchObject({ status: 'on' });

    answers.ai.plan = { ...PLAN, sliceRegions: [...PLAN.sliceRegions, { country: 'GB', city: 'Glasgow' }] };
    const widened = await anna.patch(`/briefs/${briefId}`, { editNote: 'also include Scotland' });
    expect(widened.json.counts.slicesOpen).toBe(12);
    answers.ai.plan = PLAN;

    expect((await ben.patch(`/briefs/${briefId}`, { status: 'paused' })).json.code).toBe('NOT_FOUND');
    expect((await ben.delete(`/briefs/${briefId}`)).json.code).toBe('NOT_FOUND');
    expect((await anna.delete(`/briefs/${briefId}`)).status).toBe(200);
    expect(await testDb(api).brief.count({ where: { workspaceId: annaWorkspace, id: briefId } })).toBe(0);
  });
});

describe('GET /credits', () => {
  it('shows the current allowance: a fresh workspace starts on its full free trial', async () => {
    const credits = await ben.get('/credits');
    expect(credits.json).toMatchObject({ allowance: 100, used: 0, remaining: 100, searchesToday: 0, dailyCap: 150 });
    expect(credits.json).toMatchObject({ month: 'trial', canSend: true });
  });
});
