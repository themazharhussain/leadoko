import { describe, expect, it } from 'vitest';
import { idsInBounce, makeExcerpt } from './excerpt.js';
import { addressIn, headerLookup, messageIdsIn, parseHeaderBlock } from './headers.js';
import { EXCERPT_MAX_CHARS } from './limits.js';
import { findJunkFolder, gmailPlacement, graphPlacement } from './placement.js';
import { replyToFor } from './reply-threading.js';

describe('headers', () => {
  it('joins folded lines and finds names in any case', () => {
    const get = parseHeaderBlock('references: <a@x>\r\n <b@x>\r\nSUBJECT: Hello\r\n');
    expect(get('References')).toBe('<a@x> <b@x>');
    expect(get('subject')).toBe('Hello');
  });

  it('keeps the first value of a repeated header', () => {
    expect(
      headerLookup([
        { name: 'X-Autoreply', value: 'one' },
        { name: 'x-autoreply', value: 'two' },
      ])('X-Autoreply')
    ).toBe('one');
  });

  it('reads Message-IDs and the bare sender address', () => {
    expect(messageIdsIn('<a@x> junk <b@y.z>')).toEqual(['<a@x>', '<b@y.z>']);
    expect(addressIn('"Baker, Tom" <Tom@Prospect.co.uk>')).toBe('tom@prospect.co.uk');
    expect(addressIn('MAILER-DAEMON@mail.example (Mail Delivery System)')).toBe('mailer-daemon@mail.example');
  });
});

describe('placement', () => {
  it.each([
    [['INBOX', 'UNREAD', 'CATEGORY_PERSONAL'], 'inbox'],
    [['INBOX', 'CATEGORY_PROMOTIONS'], 'tab'],
    [['INBOX', 'CATEGORY_UPDATES'], 'tab'],
    [['SPAM', 'UNREAD'], 'spam'],
    [['SENT'], null],
    [['TRASH', 'INBOX'], null],
    [['IMPORTANT'], null],
  ])('Gmail %j is %s', (labels, expected) => {
    expect(gmailPlacement(labels)).toBe(expected);
  });

  it('maps Outlook folders and the Focused Inbox', () => {
    expect(graphPlacement('junkemail', 'focused')).toBe('spam');
    expect(graphPlacement('inbox', 'other')).toBe('tab');
    expect(graphPlacement('inbox', 'focused')).toBe('inbox');
    expect(graphPlacement('inbox')).toBe('inbox');
  });

  it.each([
    [[{ path: 'INBOX' }, { path: '[Gmail]/Spam', specialUse: '\\Junk' }], '[Gmail]/Spam'],
    [[{ path: 'INBOX' }, { path: 'Bulk' }, { path: 'Junk E-mail' }], 'Junk E-mail'],
    [[{ path: 'INBOX' }, { path: 'INBOX.Spam' }], 'INBOX.Spam'],
    [[{ path: 'INBOX' }, { path: 'Spam' }, { path: 'Quarantine', specialUse: '\\Junk' }], 'Quarantine'],
    [[{ path: 'INBOX' }, { path: 'Archive' }], undefined],
  ])('finds the junk folder in %j', (folders, expected) => {
    expect(findJunkFolder(folders)).toBe(expected);
  });
});

describe('makeExcerpt', () => {
  it("keeps the reply's own words and drops the quoted email", () => {
    const text = 'Yes, call me Tuesday.\n\nOn Mon, 2 Nov 2026 at 09:00, Jane <jane@acme.com> wrote:\n> Hi Tom';
    expect(makeExcerpt(text)).toBe('Yes, call me Tuesday.');
  });

  it('is bounded and has no control characters', () => {
    const excerpt = makeExcerpt(`a\u0007b ${'x'.repeat(5000)}`) ?? '';
    expect(excerpt.length).toBe(EXCERPT_MAX_CHARS);
    expect(excerpt.startsWith('a b')).toBe(true);
  });

  it('is empty for a reply that only quotes', () => {
    expect(makeExcerpt('> only a quote')).toBeUndefined();
  });

  it('finds every quoted Message-ID in a bounce once', () => {
    expect(idsInBounce('Message-ID: <a@x>\nIn-Reply-To: <a@x>\nX: <b@y>')).toEqual(['<a@x>', '<b@y>']);
  });
});

describe('replyToFor', () => {
  const parent = { messageId: '<r@p>', references: ['<o@a>'], threadId: 'thread-1', providerMessageId: 'AAMk1' };

  it('gives Graph the parent id and Gmail the thread id', () => {
    expect(replyToFor(parent, 'graph')).toEqual({
      parentMessageId: '<r@p>',
      references: ['<o@a>'],
      graphMessageId: 'AAMk1',
    });
    expect(replyToFor(parent, 'gmailApi')).toMatchObject({ gmailThreadId: 'thread-1' });
    expect(replyToFor(parent, 'password')).toEqual({ parentMessageId: '<r@p>', references: ['<o@a>'] });
  });

  it('cannot thread without a Message-ID', () => {
    expect(replyToFor({ ...parent, messageId: undefined }, 'graph')).toBeNull();
  });
});
