import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import { outboundEmailSchema } from '../sending/outbound-email.js';
import { answerKey, answerReplyTo, buildAnswerEmail } from './reply-answer.js';
import type { StoredReply } from './reply-view.js';

const reply = (fields: Partial<StoredReply> = {}): StoredReply => ({
  id: newId(),
  workspaceId: newId(),
  mailboxId: newId(),
  kind: 'reply',
  providerMessageId: 'graph-id-1',
  placement: 'inbox',
  receivedAt: new Date(),
  fromAddress: null,
  excerpt: null,
  outboundKey: null,
  bounceCause: null,
  bounceCauseSource: null,
  outboundId: null,
  warmupToken: null,
  imapFolder: null,
  imapUid: null,
  seedPlan: null,
  seedActions: null,
  announcedAt: null,
  handledAt: null,
  handledBy: null,
  answerKey: null,
  label: null,
  labelSource: null,
  expiresAt: null,
  createdAt: new Date('2026-11-02T10:00:00Z'),
  updatedAt: new Date('2026-11-02T10:00:00Z'),
  messageId: '<r1@prospect.com>',
  references: ['<ours@acme.com>'],
  threadId: 'thread-7',
  matchedMessageId: '<ours@acme.com>',
  ...fields,
});

describe('buildAnswerEmail', () => {
  it('signs with the mailbox signature, threads under the reply and carries no opt-out line or headers', () => {
    const email = buildAnswerEmail({
      to: 'tom@prospect.com',
      fromName: 'Sam',
      subject: 'Quick one, Tom',
      body: 'Thursday at 10 works.\n\nThanks,',
      signature: { text: 'Sam\nAcme', html: '<b>Sam</b>' },
      replyTo: { parentMessageId: '<r1@prospect.com>', references: [] },
    });
    expect(outboundEmailSchema.safeParse(email).success).toBe(true);
    expect(email.text).toBe('Thursday at 10 works.\n\nThanks,\n\nSam\nAcme');
    expect(email.html).toContain('<p>Thursday at 10 works.</p><p>Thanks,</p>');
    expect(email.html).toContain('<b>Sam</b>');
    expect(email.text).not.toContain('opt out');
    expect(email.headers).toBeUndefined();
    expect(email.replyTo?.parentMessageId).toBe('<r1@prospect.com>');
  });

  it('sends plain text only when the mailbox signature is turned off', () => {
    const email = buildAnswerEmail({ to: 'a@b.com', subject: 'Hi', body: 'Sure.', signature: null });
    expect(email).toEqual({ to: 'a@b.com', subject: 'Hi', text: 'Sure.' });
  });

  it('maps the same reply to the same key, so an answer is reserved once', () => {
    expect(answerKey('abc')).toBe(answerKey('abc'));
    expect(answerKey('abc')).not.toBe(answerKey('abd'));
  });
});

describe('answerReplyTo', () => {
  it('threads on the reply with the provider id the connection needs', () => {
    expect(answerReplyTo(reply(), 'graph')).toEqual({
      parentMessageId: '<r1@prospect.com>',
      references: ['<ours@acme.com>'],
      graphMessageId: 'graph-id-1',
    });
    expect(answerReplyTo(reply(), 'gmailApi')?.gmailThreadId).toBe('thread-7');
  });

  it('falls back to the campaign email when the reply carried no Message-ID, and to nothing when neither did', () => {
    expect(answerReplyTo(reply({ messageId: null }), 'password')).toEqual({
      parentMessageId: '<ours@acme.com>',
      references: [],
    });
    expect(answerReplyTo(reply({ messageId: null, matchedMessageId: null }), 'password')).toBeUndefined();
  });
});
