import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import { ANSWER_FALLBACK_SUBJECT } from './limits.js';
import { answerSubject, type StoredReply, sentEmailOf, toReplyView } from './reply-view.js';

const REPLY_ID = newId();

const reply = (fields: Partial<StoredReply> = {}): StoredReply => ({
  id: REPLY_ID,
  workspaceId: newId(),
  mailboxId: newId(),
  kind: 'reply',
  providerMessageId: 'p1',
  placement: 'inbox',
  receivedAt: new Date('2026-11-02T10:00:00Z'),
  fromAddress: 'tom@prospect.com',
  excerpt: 'Yes, Tuesday works.',
  outboundKey: 'campaign:a:b:0',
  messageId: null,
  threadId: null,
  references: [],
  bounceCause: null,
  bounceCauseSource: null,
  outboundId: null,
  matchedMessageId: null,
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
  ...fields,
});

const sentMessage = { to: 'tom@prospect.com', subject: 'Quick one, Tom', text: 'Hi Tom\n\nWorth a chat?' };

describe('toReplyView', () => {
  it('names the person from the lead, shows the campaign and the email they answered', () => {
    const view = toReplyView(
      reply(),
      {
        lead: {
          firstName: 'Tom',
          lastName: 'Price',
          title: 'Owner',
          companyName: 'Acme',
          companyDomain: 'acme.com',
          email: 'tom@prospect.com',
        },
        campaign: { id: newId(), name: 'Gyms in Leeds' },
        mailbox: { address: 'sam@ours.com' },
        sentMessage,
      },
      'c1'
    );
    expect(view).toEqual({
      id: REPLY_ID,
      name: 'Tom Price',
      role: 'Owner',
      org: 'Acme',
      email: 'tom@prospect.com',
      message: 'Yes, Tuesday works.',
      receivedAt: '2026-11-02T10:00:00.000Z',
      handled: false,
      campaignId: 'c1',
      campaignName: 'Gyms in Leeds',
      sentEmail: { subject: 'Quick one, Tom', body: 'Hi Tom\n\nWorth a chat?' },
      fromAddress: 'sam@ours.com',
    });
  });

  it('falls back to the address when the lead is gone, and never shows a name shaped like a link', () => {
    const gone = toReplyView(reply(), {}, '');
    expect(gone.name).toBe('tom@prospect.com');
    expect(gone.org).toBe('prospect.com');
    expect(gone.sentEmail).toEqual({ subject: '', body: '' });
    const linkName = toReplyView(
      reply(),
      { lead: { firstName: 'www.spam.com', companyDomain: 'acme.com', email: 'tom@prospect.com' } },
      ''
    );
    expect(linkName.name).toBe('tom@prospect.com');
  });

  it('tells a reply answered from Leadoko from one marked dealt with by hand', () => {
    const at = new Date('2026-11-03T09:00:00Z');
    const byHand = toReplyView(reply({ handledAt: at }), {}, '');
    expect(byHand.handled).toBe(true);
    expect(byHand.answeredAt).toBeUndefined();
    const answered = toReplyView(reply({ handledAt: at, answerKey: 'reply-answer:x' }), {}, '');
    expect(answered.answeredAt).toBe('2026-11-03T09:00:00.000Z');
  });
});

describe('answerSubject', () => {
  it('uses the campaign email’s subject, or falls back when it cannot be read', () => {
    expect(answerSubject(sentMessage)).toBe('Quick one, Tom');
    expect(answerSubject(undefined)).toBe(ANSWER_FALLBACK_SUBJECT);
    expect(sentEmailOf({ subject: 'no to field' })).toEqual({ subject: '', body: '' });
  });
});
