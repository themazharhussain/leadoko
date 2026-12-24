import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import { newId } from '@leadoko/dal/ids';
import { getQueueToken } from '@nestjs/bullmq';
import { type Queue, Worker } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/security.md, Operations: campaigns across workspaces, queue depths with retry, and the read-only switches.

let api: TestApi;
let staff: Client;
let dana: Client;
let danaWorkspace: string;

const steps = [{ subject: 'Hello {{firstName}}', body: 'Hi {{firstName}},\n\n{{openingLines}}', offsetDays: 0 }];

beforeAll(async () => {
  api = await startTestApi();
  dana = await signIn(api, 'dana.ops@example.com', 'Dana Customer');
  danaWorkspace = (await dana.get('/workspaces/current')).json.id;
  staff = await signIn(api, 'ops.admin@example.com', 'Ops Staff');
  await testDb(api).user.updateMany({ where: { email: 'ops.admin@example.com' }, data: { role: 'super_admin' } });
});

afterAll(async () => {
  await api?.app.close();
});

/** Runs the queue's next job once and lets it fail, the way a broken provider would. */
async function failOnce(queue: Queue): Promise<void> {
  const worker = new Worker(
    queue.name,
    async () => {
      throw new Error('Provider said no\nRetry-After: 30');
    },
    { connection: queue.opts.connection, prefix: queue.opts.prefix, autorun: false }
  );
  const failed = new Promise<void>((resolve) => worker.once('failed', () => resolve()));
  void worker.run();
  await failed;
  await worker.close();
}

describe('The ops routes are staff only', () => {
  it.each([
    ['GET', '/admin/campaigns'],
    ['GET', '/admin/jobs'],
    ['POST', `/admin/jobs/${QUEUES.CAMPAIGN_SEND}/retry-failed`],
    ['GET', '/admin/controls'],
    ['PUT', '/admin/controls/SENDING_DISABLED'],
  ])('%s %s is a 404 for a customer', async (method, path) => {
    expect((await dana.request(method, path, method === 'GET' ? undefined : { on: true })).status).toBe(404);
  });
});

describe('GET /admin/campaigns', () => {
  it('lists campaigns from every workspace with their counts, and filters by workspace, status and name', async () => {
    const campaignId = (await dana.post('/campaigns', { name: 'Dana gyms', steps })).json.id;
    const workspaceId = danaWorkspace;
    const db = testDb(api);
    const lead = (campaign: string, email: string, status: string) => ({
      workspaceId,
      campaignId: campaign,
      email,
      companyDomain: email.split('@')[1] ?? '',
      verification: 'valid' as const,
      status,
      source: 'csv' as const,
      nextStep: 1,
    });
    await db.lead.createMany({
      data: [
        lead(campaignId, 'one@dana-ops.test', 'active'),
        lead(campaignId, 'two@dana-ops.test', 'bounced'),
        lead(campaignId, 'three@dana-ops.test', 'queued'),
      ],
    });
    const send = (leadEmail: string, sentAt: Date) => ({
      workspaceId,
      campaignId,
      leadId: newId(),
      step: 0,
      mailboxId: newId(),
      outboundKey: `${campaignId}:${leadEmail}:${sentAt.getTime()}`,
      day: sentAt.toISOString().slice(0, 10),
      dueAt: sentAt,
      state: 'sent' as const,
      sentAt,
    });
    await db.campaignSend.createMany({
      data: [send('one', new Date()), send('two', new Date(Date.now() - 3 * 24 * 60 * 60 * 1000))],
    });

    const list = (await staff.get(`/admin/campaigns?workspaceId=${danaWorkspace}`)).json;
    expect(list.items).toEqual([
      expect.objectContaining({
        id: campaignId,
        workspaceId: danaWorkspace,
        workspaceName: "Dana's workspace",
        name: 'Dana gyms',
        status: 'draft',
        counts: expect.objectContaining({ active: 1, bounced: 1, queued: 1 }),
        sent: 2,
        sentToday: 1,
        bounceRate: 50,
      }),
    ]);

    const everyone = (await staff.get('/admin/campaigns?search=dana')).json.items;
    expect(everyone.map((row: { id: string }) => row.id)).toContain(campaignId);
    expect((await staff.get('/admin/campaigns?status=active')).json.items).not.toContainEqual(
      expect.objectContaining({ id: campaignId })
    );
    expect((await staff.get('/admin/campaigns?status=live')).json.code).toBe('VALIDATION_FAILED');
  });
});

describe('GET /admin/jobs and POST /admin/jobs/:queue/retry-failed', () => {
  it('reports every queue, groups failed jobs by reason, and queues them again when asked (audited)', async () => {
    const queue = api.app.get<Queue>(getQueueToken(QUEUES.MAILBOX_POLL_PLAN), { strict: false });
    await queue.obliterate({ force: true });
    await queue.add('ops-test', { why: 'admin ops e2e' }, { attempts: 1 });
    await failOnce(queue);

    const jobs = (await staff.get('/admin/jobs')).json;
    expect(jobs.queues).toHaveLength(Object.values(QUEUES).length);
    expect(jobs.queues).toContainEqual(expect.objectContaining({ name: QUEUES.MAILBOX_POLL_PLAN, failed: 1 }));
    expect(jobs.failures).toContainEqual(
      expect.objectContaining({
        queue: QUEUES.MAILBOX_POLL_PLAN,
        reason: 'Provider said no',
        count: 1,
        sample: 'ops-test',
      })
    );

    const retried = await staff.post(`/admin/jobs/${QUEUES.MAILBOX_POLL_PLAN}/retry-failed`);
    expect(retried.json).toEqual({ queue: QUEUES.MAILBOX_POLL_PLAN, retried: 1 });
    expect(await queue.getFailedCount()).toBe(0);
    expect(await queue.getWaitingCount()).toBe(1);
    await queue.obliterate({ force: true });

    const audit = (await staff.get('/admin/audit-log?action=admin.jobs.retried')).json.items;
    expect(audit[0]).toMatchObject({ userEmail: 'ops.admin@example.com', targetId: QUEUES.MAILBOX_POLL_PLAN });

    expect((await staff.post('/admin/jobs/not-a-queue/retry-failed')).status).toBe(404);
  });
});

describe('GET and PUT /admin/controls', () => {
  it('shows the switches the api booted with, and says where to change one instead of changing it', async () => {
    const controls = (await staff.get('/admin/controls')).json;
    expect(controls).toContainEqual(
      expect.objectContaining({ key: 'SENDING_DISABLED', on: expect.any(Boolean), title: expect.any(String) })
    );

    const refused = await staff.put('/admin/controls/SENDING_DISABLED', { on: false, reason: 'Testing' });
    expect(refused.json.code).toBe('CONTROL_READ_ONLY');
    expect((await staff.get('/admin/controls')).json).toEqual(controls);
    expect((await staff.put('/admin/controls/DATABASE_URL', { on: false })).status).toBe(404);
  });
});
