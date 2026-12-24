import { randomUUID } from 'node:crypto';
import { SERIES_DAYS } from '@leadoko/application-generic/health/mailbox-series';
import { addDays, localDay } from '@leadoko/application-generic/shared/local-time';
import type { Prisma } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/security.md, Inboxes and Alerts: staff see every inbox and what needs a look. Every route answers 404 to a customer.

let api: TestApi;
let staff: Client;
let customer: Client;
let customerWorkspace: string;

const today = localDay(new Date(), 'UTC').key;
const DAY_MS = 86_400_000;

// Addresses are unique across the test database, so each run makes its own.
const address = (name: string) => `${name}-${randomUUID()}@admin-inboxes.example`;

let sendingInbox: string;
let pausedInbox: string;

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
        readyAt: new Date(Date.now() - 25 * DAY_MS),
      }),
      inbox({ id: idleInbox, address: address('idle'), status: 'ready', dailyLimit: 30 }),
      inbox({
        id: pausedInbox,
        address: address('paused'),
        status: 'paused',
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
        campaignSent: 4,
      },
      { workspaceId: customerWorkspace, mailboxId: sendingInbox, day: addDays(today, -3), campaignSent: 8 },
      // Older than the window, so the series leaves it out.
      { workspaceId: customerWorkspace, mailboxId: sendingInbox, day: addDays(today, -SERIES_DAYS), campaignSent: 99 },
      { workspaceId: customerWorkspace, mailboxId: idleInbox, day: today, campaignSent: 0 },
    ],
  });
});

afterAll(async () => {
  await api?.app.close();
});

describe('GET /admin/mailboxes', () => {
  it('lists inboxes and shows a ready inbox that sent today as sending', async () => {
    const all = (await staff.get(`/admin/mailboxes?search=admin-inboxes.example&limit=50`)).json;
    expect(all.items).toHaveLength(3);
    expect(JSON.stringify(all)).not.toContain('sealed-value');

    const sending = all.items.find((row: { id: string }) => row.id === sendingInbox);
    expect(sending).toMatchObject({ status: 'ready', displayStatus: 'sending', sentToday: 4, dailyLimit: 30 });
    const paused = all.items.find((row: { id: string }) => row.id === pausedInbox);
    expect(paused).toMatchObject({ displayStatus: 'paused' });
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
    expect((await customer.get('/admin/mailboxes')).status).toBe(404);
  });
});

describe('GET /admin/mailboxes/:id', () => {
  it('gives the ready date, daily volume and a 30-day series, oldest first', async () => {
    const detail = (await staff.get(`/admin/mailboxes/${sendingInbox}`)).json;
    expect(detail).toMatchObject({ id: sendingInbox, displayStatus: 'sending', dailyLimit: 30 });
    expect(detail.readyAt).toBeTruthy();
    expect(detail.workspaceName).toBeTruthy();
    expect(detail.series).toHaveLength(SERIES_DAYS);
    expect(detail.series.at(-1)).toEqual({ day: today, campaignSent: 4, bounces: 0 });
    expect(detail.series.at(-4)).toEqual({ day: addDays(today, -3), campaignSent: 8, bounces: 0 });
    expect(detail.series.at(-2)).toMatchObject({ campaignSent: 0 });
    expect(detail.series.some((point: { campaignSent: number }) => point.campaignSent === 99)).toBe(false);
    expect(JSON.stringify(detail)).not.toContain('sealed-value');
  });

  it('answers 404 for an unknown id or a customer', async () => {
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
            'Sending from this inbox is now paused for 7 days because too many of the emails it sent have bounced.',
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
