import { randomUUID } from 'node:crypto';
import { outboundKey } from '@leadoko/application-generic/campaigns/outbound-key';
import { QUEUES } from '@leadoko/application-generic/queues/queue-names';
import type { InboundKind } from '@leadoko/application-generic/reading/relevance';
import { answerKey } from '@leadoko/application-generic/replies/reply-answer';
import { sendJobOptions } from '@leadoko/application-generic/sending/send-job';
import type { Prisma } from '@leadoko/dal/db';
import { newId } from '@leadoko/dal/ids';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/replies.md: the reply routes against the test database. Replies are seeded the way reading stores them; no
// mailbox is contacted, and an answer only ever reaches the send queue.

let api: TestApi;
let anna: Client;
let ben: Client;
let annaWorkspace: string;
let sendQueue: Queue;

beforeAll(async () => {
  api = await startTestApi();
  anna = await signIn(api, 'anna.replies@example.com', 'Anna Replies');
  ben = await signIn(api, 'ben.replies@example.com', 'Ben Replies');
  annaWorkspace = (await anna.get('/workspaces/current')).json.id;
  sendQueue = api.app.get(getQueueToken(QUEUES.MAILBOX_SEND));
});

afterAll(async () => {
  await api?.app.close();
});

type Seeded = { replyId: string; mailboxId: string; campaignId: string };

/** A campaign email we sent and the inbound message that answered it, as reading would have stored them. */
async function seedReply(
  workspaceId: string,
  kind: InboundKind = 'reply',
  { key: keyOverride, ...fields }: Partial<Prisma.InboundMessageUncheckedCreateInput> & { key?: string } = {}
): Promise<Seeded> {
  const db = testDb(api);
  const mailbox = await db.mailbox.create({
    data: {
      workspaceId,
      address: `${randomUUID()}@ours.com`,
      kind: 'client',
      provider: 'google',
      auth: 'delegation',
      status: 'ready',
      displayName: 'Anna Replies',
    },
  });
  const campaign = await db.campaign.create({
    data: {
      workspaceId,
      name: 'Gyms in Leeds',
      steps: [{ subject: 'Quick one, {{firstName}}', body: 'Hi', offsetDays: 0 }],
      openTracking: false,
      createdBy: 'seed',
    },
  });
  const lead = await db.lead.create({
    data: {
      workspaceId,
      campaignId: campaign.id,
      email: `tom.${randomUUID()}@prospect.com`,
      firstName: 'Tom',
      lastName: 'Price',
      title: 'Owner',
      companyName: 'Prospect Gym',
      companyDomain: 'prospect.com',
      source: 'csv',
      verification: 'valid',
      status: 'replied',
    },
  });
  const key = keyOverride ?? outboundKey({ campaignId: campaign.id, leadId: lead.id, step: 0 });
  const ours = `<${randomUUID()}@ours.com>`;
  const sent = await db.outboundEmailRecord.create({
    data: {
      workspaceId,
      mailboxId: mailbox.id,
      key,
      purpose: key.startsWith('campaign:') ? 'campaign' : 'warmup',
      day: '2026-11-02',
      message: { to: lead.email, subject: 'Quick one, Tom', text: 'Hi Tom\n\nWorth a chat?' },
      state: 'sent',
      messageId: ours,
    },
  });
  const stored = await db.inboundMessage.create({
    data: {
      workspaceId,
      mailboxId: mailbox.id,
      kind,
      providerMessageId: `gmail-${randomUUID()}`,
      messageId: `<${randomUUID()}@prospect.com>`,
      threadId: 'thread-7',
      placement: 'inbox',
      receivedAt: new Date(),
      fromAddress: lead.email,
      excerpt: kind === 'reply' ? 'Yes, Thursday works.' : undefined,
      outboundId: sent.id,
      outboundKey: key,
      matchedMessageId: ours,
      announcedAt: new Date(),
      ...fields,
    },
  });
  return { replyId: stored.id, mailboxId: mailbox.id, campaignId: campaign.id };
}

describe('listing replies', () => {
  it('shows a person’s reply with who wrote it and what they answered; another workspace sees nothing', async () => {
    const { replyId, campaignId } = await seedReply(annaWorkspace);
    const page = await anna.get('/replies?status=new');
    expect(page.status).toBe(200);
    const item = page.json.items.find((reply: { id: string }) => reply.id === replyId);
    expect(item).toMatchObject({
      name: 'Tom Price',
      role: 'Owner',
      org: 'Prospect Gym',
      message: 'Yes, Thursday works.',
      handled: false,
      campaignId: String(campaignId),
      campaignName: 'Gyms in Leeds',
      sentEmail: { subject: 'Quick one, Tom', body: 'Hi Tom\n\nWorth a chat?' },
    });
    expect(item.fromAddress).toMatch(/@ours\.com$/);

    expect((await ben.get('/replies')).json.items.map((reply: { id: string }) => reply.id)).not.toContain(replyId);
    expect((await ben.post(`/replies/${replyId}/handled`)).status).toBe(404);
    expect((await ben.post(`/replies/${replyId}/answer`, { body: 'Mine now' })).status).toBe(404);
  });

  it('never lists an automatic reply, a bounce or a reply to a warm-up email', async () => {
    const away = await seedReply(annaWorkspace, 'auto_reply');
    const bounce = await seedReply(annaWorkspace, 'bounce');
    const warmup = await seedReply(annaWorkspace, 'reply', { key: `warmup:${randomUUID()}` });
    const ids = (await anna.get('/replies?limit=100')).json.items.map((reply: { id: string }) => reply.id);
    expect(ids).not.toContain(away.replyId);
    expect(ids).not.toContain(bounce.replyId);
    expect(ids).not.toContain(warmup.replyId);
  });

  it('a brand-new workspace has an empty list and a summary of zeros', async () => {
    const cara = await signIn(api, 'cara.replies@example.com', 'Cara Replies');
    expect((await cara.get('/replies')).json).toEqual({ items: [], nextCursor: null });
    expect((await cara.get('/replies/summary')).json).toEqual({
      interested: 0,
      emailsSent: 0,
      repliesThisWeek: 0,
      handledForYou: 0,
    });
  });
});

describe('handling and answering', () => {
  it('marks a reply dealt with, moving it from new to handled', async () => {
    const { replyId } = await seedReply(annaWorkspace);
    expect((await anna.post(`/replies/${replyId}/handled`)).status).toBe(204);
    const handled = (await anna.get('/replies?status=handled')).json.items.map((reply: { id: string }) => reply.id);
    expect(handled).toContain(replyId);
    const fresh = (await anna.get('/replies?status=new')).json.items.map((reply: { id: string }) => reply.id);
    expect(fresh).not.toContain(replyId);
  });

  it('queues the answer once, from the same inbox in the same thread, and refuses a second one', async () => {
    const { replyId, mailboxId } = await seedReply(annaWorkspace);
    const first = await anna.post(`/replies/${replyId}/answer`, { body: 'Thursday at 10 works for me.' });
    expect(first.status).toBe(204);

    const key = answerKey(replyId);
    const record = await testDb(api).outboundEmailRecord.findFirst({ where: { workspaceId: annaWorkspace, key } });
    expect(record).toMatchObject({ mailboxId, state: 'reserved', purpose: 'campaign' });
    expect(record?.message).toMatchObject({
      fromName: 'Anna Replies',
      subject: 'Quick one, Tom',
      replyTo: { gmailThreadId: 'thread-7' },
    });
    const text = (record?.message as { text?: string } | undefined)?.text ?? '';
    expect(text).toContain('Thursday at 10 works for me.');
    expect(text).not.toContain('opt out');
    expect(await sendQueue.getJob(sendJobOptions(key).jobId ?? '')).toBeTruthy();

    const view = (await anna.get('/replies?status=handled')).json.items.find((r: { id: string }) => r.id === replyId);
    expect(view.answeredAt).toBeTruthy();

    const again = await anna.post(`/replies/${replyId}/answer`, { body: 'And again' });
    expect(again.status).toBe(409);
    expect(again.json.code).toBe('REPLY_ALREADY_ANSWERED');
    expect(await testDb(api).outboundEmailRecord.count({ where: { workspaceId: annaWorkspace, key } })).toBe(1);
  });

  it('refuses an empty answer and one for a reply whose inbox is gone', async () => {
    const { replyId, mailboxId } = await seedReply(annaWorkspace);
    expect((await anna.post(`/replies/${replyId}/answer`, { body: '   ' })).json.code).toBe('VALIDATION_FAILED');
    await testDb(api).mailbox.deleteMany({ where: { id: mailboxId, workspaceId: annaWorkspace } });
    expect((await anna.post(`/replies/${replyId}/answer`, { body: 'Hello' })).json.code).toBe('REPLY_MAILBOX_MISSING');
  });
});

describe('summary', () => {
  it('counts replies waiting, emails sent, replies this week and what was looked after', async () => {
    const before = (await anna.get('/replies/summary')).json;
    const { campaignId, mailboxId } = await seedReply(annaWorkspace);
    await seedReply(annaWorkspace, 'auto_reply');
    await testDb(api).campaignSend.create({
      data: {
        workspaceId: annaWorkspace,
        campaignId,
        leadId: newId(),
        step: 0,
        mailboxId,
        outboundKey: `campaign:${randomUUID()}`,
        day: '2026-11-02',
        dueAt: new Date(),
        state: 'sent',
      },
    });
    const after = (await anna.get('/replies/summary')).json;
    expect(after.interested).toBe(before.interested + 1);
    expect(after.repliesThisWeek).toBe(before.repliesThisWeek + 1);
    expect(after.emailsSent).toBe(before.emailsSent + 1);
    expect(after.handledForYou).toBe(before.handledForYou + 1);
    expect((await ben.get('/replies/summary')).json.interested).toBe(0);
  });
});
