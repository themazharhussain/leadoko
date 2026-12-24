import { randomUUID } from 'node:crypto';
import { SERIES_DAYS } from '@leadoko/application-generic/health/mailbox-series';
import { addDays, localDay } from '@leadoko/application-generic/warmup/shared/local-time';
import type { Prisma } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/admin.md, Inboxes, Alerts and Seed load: staff see every inbox, seeds included, what needs a look, and how
// hard the seed network is working. Every route answers 404 to a customer.

let api: TestApi;
let staff: Client;
let customer: Client;
let customerWorkspace: string;

const seedWorkspace = newId();
const today = localDay(new Date(), 'UTC').key;
const DAY_MS = 86_400_000;

// Addresses are unique across the test database, so each run makes its own.
const address = (name: string) => `${name}-${randomUUID()}@admin-inboxes.example`;

let sendingInbox: string;
let pausedInbox: string;
let seedIds: string[];

beforeAll(async () => {
  api = await startTestApi();
  customer = await signIn(api, 'dana.inboxes@example.com', 'Dana Customer');
  customerWorkspace = (await customer.get('/workspaces/current')).json.id;
  staff = await signIn(api, 'inboxes.staff@example.com', 'Staff Person');
  const db = testDb(api);
  await db.user.updateMany({ where: { email: 'inboxes.staff@example.com' }, data: { role: 'super_admin' } });

  const inbox = (overrides: { address: string } & Partial<Prisma.MailboxUncheckedCreateInput>) => ({
    workspaceId: customerWorkspace,
    kind: 'client',
    provider: 'google',
    auth: 'app_password',
    secretSealed: 'sealed-value',
    ...overrides,
  });
  sendingInbox = newId();
  pausedInbox = newId();
  const idleInbox = newId();
  await db.mailbox.createMany({
    data: [
      inbox({
        id: sendingInbox,
        address: address('sending'),
        status: 'ready',
        dailyLimit: 30,
        warmup: { day: 25, target: 12, mode: 'normal' },
      }),
      inbox({ id: idleInbox, address: address('idle'), status: 'ready', dailyLimit: 30 }),
      inbox({
        id: pausedInbox,
        address: address('paused'),
        status: 'paused',
        warmup: { day: 9, target: 20, mode: 'normal', health: 'paused', healthReason: 'bounces_high' },
        health: { band: 'quarantined', reason: 'bounces_high', coldFactor: 0, checkedAt: new Date() },
      }),
    ],
  });
  await db.mailboxDay.createMany({
    data: [
      {
        workspaceId: customerWorkspace,
        mailboxId: sendingInbox,
        day: today,
        warmupSent: 10,
        campaignSent: 4,
        byProvider: { google: { inbox: 7, tab: 1, spam: 2, missing: 0 } },
      },
      { workspaceId: customerWorkspace, mailboxId: sendingInbox, day: addDays(today, -3), warmupSent: 8 },
      // Older than the window, so the series leaves it out.
      { workspaceId: customerWorkspace, mailboxId: sendingInbox, day: addDays(today, -SERIES_DAYS), warmupSent: 99 },
      { workspaceId: customerWorkspace, mailboxId: idleInbox, day: today, warmupSent: 10, campaignSent: 0 },
    ],
  });

  const seeds = await db.mailbox.createManyAndReturn({
    data: Array.from({ length: 3 }, (_, index) =>
      inbox({
        workspaceId: seedWorkspace,
        kind: 'seed',
        provider: index === 2 ? 'microsoft' : 'google',
        auth: 'delegation',
        status: index === 2 ? 'paused' : 'ready',
        address: address(`seed-${index}`),
      })
    ),
  });
  seedIds = seeds.map((seed) => seed.id);
});

afterAll(async () => {
  await api?.app.close();
});

describe('GET /admin/mailboxes', () => {
  it('lists seeds and clients together, by kind, and shows a ready inbox that sent today as sending', async () => {
    const all = (await staff.get(`/admin/mailboxes?search=admin-inboxes.example&limit=50`)).json;
    const kinds = new Set(all.items.map((row: { kind: string }) => row.kind));
    expect(kinds).toEqual(new Set(['client', 'seed']));
    expect(JSON.stringify(all)).not.toContain('sealed-value');

    const sending = all.items.find((row: { id: string }) => row.id === sendingInbox);
    expect(sending).toMatchObject({ status: 'ready', displayStatus: 'sending', sentToday: 4, dailyLimit: 30 });
    const seedRows = all.items.filter((row: { kind: string }) => row.kind === 'seed');
    expect(seedRows.map((row: { displayStatus: string }) => row.displayStatus).sort()).toEqual([
      'paused',
      'ready',
      'ready',
    ]);

    const seedsOnly = (await staff.get('/admin/mailboxes?kind=seed&search=admin-inboxes.example')).json;
    expect(seedsOnly.items).toHaveLength(3);
    const clientsOnly = (await staff.get('/admin/mailboxes?kind=client&search=admin-inboxes.example')).json;
    expect(clientsOnly.items.every((row: { kind: string }) => row.kind === 'client')).toBe(true);
    expect((await staff.get('/admin/mailboxes?kind=robot')).json.code).toBe('VALIDATION_FAILED');
  });

  it('filters on the shown "sending" status without storing it', async () => {
    const sending = (await staff.get('/admin/mailboxes?status=sending&search=admin-inboxes.example')).json;
    expect(sending.items.map((row: { id: string }) => row.id)).toEqual([sendingInbox]);
    const stored = await testDb(api).mailbox.findFirst({ where: { id: sendingInbox, workspaceId: customerWorkspace } });
    expect(stored?.status).toBe('ready');
    // A cursor and the sending filter both narrow by id: one page of one, then nothing after it.
    const first = (await staff.get('/admin/mailboxes?status=sending&limit=1&search=admin-inboxes.example')).json;
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).toBeNull();
  });

  it('is hidden from customers', async () => {
    expect((await customer.get('/admin/mailboxes?kind=seed')).status).toBe(404);
  });
});

describe('GET /admin/mailboxes/:id', () => {
  it('gives the warm-up state, daily volume and a 30-day series, oldest first', async () => {
    const detail = (await staff.get(`/admin/mailboxes/${sendingInbox}`)).json;
    expect(detail).toMatchObject({
      id: sendingInbox,
      kind: 'client',
      displayStatus: 'sending',
      dailyLimit: 30,
      warmupTarget: 12,
      warmup: { day: 25, target: 12, mode: 'normal' },
    });
    expect(detail.workspaceName).toBeTruthy();
    expect(detail.series).toHaveLength(SERIES_DAYS);
    expect(detail.series.at(-1)).toEqual({ day: today, warmupSent: 10, campaignSent: 4, inboxRate: 0.8 });
    expect(detail.series.at(-4)).toEqual({ day: addDays(today, -3), warmupSent: 8, campaignSent: 0, inboxRate: null });
    expect(detail.series.at(-2)).toMatchObject({ warmupSent: 0, inboxRate: null });
    expect(detail.series.some((point: { warmupSent: number }) => point.warmupSent === 99)).toBe(false);
    expect(JSON.stringify(detail)).not.toContain('sealed-value');
  });

  it('shows a seed too, and answers 404 for an unknown id or a customer', async () => {
    const seed = (await staff.get(`/admin/mailboxes/${seedIds[0]}`)).json;
    expect(seed).toMatchObject({ kind: 'seed', displayStatus: 'ready' });
    expect((await staff.get(`/admin/mailboxes/${newId()}`)).status).toBe(404);
    expect((await staff.get('/admin/mailboxes/not-an-id')).status).toBe(404);
    expect((await customer.get(`/admin/mailboxes/${sendingInbox}`)).status).toBe(404);
  });
});

describe('GET /admin/alerts', () => {
  it('lists paused inboxes, reputation bounces and failing domains, each with a plain reason', async () => {
    const db = testDb(api);
    const pausedAt = new Date(Date.now() - 2 * DAY_MS);
    await db.healthEvent.create({
      data: {
        workspaceId: customerWorkspace,
        mailboxId: pausedInbox,
        type: 'paused',
        reason: 'bounces_high',
        band: 'quarantined',
        at: pausedAt,
      },
    });
    // One bounce blames reputation, the other a dead address: only the first is an alert.
    for (const cause of ['reputation_block', 'recipient_invalid'] as const) {
      await db.inboundMessage.create({
        data: {
          workspaceId: customerWorkspace,
          mailboxId: sendingInbox,
          kind: 'bounce',
          providerMessageId: `bounce-${randomUUID()}`,
          placement: 'inbox',
          receivedAt: new Date(),
          bounceCause: cause,
        },
      });
    }
    const domainName = `failing-${randomUUID()}.example`;
    await db.domain.create({
      data: {
        workspaceId: customerWorkspace,
        name: domainName,
        provider: 'google',
        dns: {
          state: 'failing',
          spf: false,
          dkim: false,
          dkimSelectors: [],
          dmarc: false,
          mx: false,
          problems: ['Add an SPF record.'],
          failingSince: new Date(Date.now() - DAY_MS),
        },
      },
    });

    const reply = (await staff.get('/admin/alerts')).json;
    const mine = reply.items.filter((alert: { workspaceId: string }) => alert.workspaceId === customerWorkspace);
    expect(mine).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'mailbox_paused',
          mailboxId: pausedInbox,
          at: pausedAt.toISOString(),
          reason:
            'Warm-up for this inbox is now paused for 7 days because too many of the emails it sent have bounced.',
        }),
        expect.objectContaining({
          kind: 'reputation_block',
          mailboxId: sendingInbox,
          reason: 'One bounce in 30 days said the receiving server refused it for its reputation or a blocklist.',
        }),
        expect.objectContaining({ kind: 'dns_failing', domain: domainName, reason: 'Add an SPF record.' }),
      ])
    );
    for (const alert of mine) expect(alert.workspaceName).toBeTruthy();
    const times = reply.items.map((alert: { at: string }) => alert.at);
    expect(times).toEqual([...times].sort().reverse());
    expect(reply.counts.mailbox_paused).toBeGreaterThan(0);
    expect((await customer.get('/admin/alerts')).status).toBe(404);
  });
});

describe('GET /admin/seed-load', () => {
  it("averages what each provider's seeds received over 7 days and flags a pool over 40 a day", async () => {
    const conversationId = newId();
    const message = (seedMailboxId: string, daysAgo: number) => ({
      workspaceId: customerWorkspace,
      fromMailboxId: sendingInbox,
      seedMailboxId,
      token: randomUUID(),
      conversationId,
      turn: 1,
      sentAt: new Date(Date.now() - daysAgo * DAY_MS),
    });
    // Google: 2 seeds, 7 + 7 emails in the window plus one too old; Microsoft: 1 seed, 7 * 41 emails.
    await testDb(api).warmupMessage.createMany({
      data: [
        ...Array.from({ length: 7 }, (_, i) => message(seedIds[0] as string, i * 0.5)),
        ...Array.from({ length: 7 }, (_, i) => message(seedIds[1] as string, i * 0.5)),
        message(seedIds[1] as string, 9),
        ...Array.from({ length: 7 * 41 }, (_, i) => message(seedIds[2] as string, (i % 6) * 0.9)),
      ],
    });

    const reply = (await staff.get('/admin/seed-load')).json;
    expect(reply).toMatchObject({ windowDays: 7, buyMoreAbove: 40 });
    const google = reply.providers.find((row: { provider: string }) => row.provider === 'google');
    const microsoft = reply.providers.find((row: { provider: string }) => row.provider === 'microsoft');
    expect(google).toMatchObject({ seeds: 2, received: 14, averagePerSeedPerDay: 1, buyMore: false });
    expect(microsoft).toMatchObject({ seeds: 1, received: 287, averagePerSeedPerDay: 41, buyMore: true });
    expect(reply.providers.map((row: { provider: string }) => row.provider)).toEqual([
      'google',
      'microsoft',
      'yahoo',
      'other',
    ]);
    expect((await customer.get('/admin/seed-load')).status).toBe(404);
  });
});
