import { describe, expect, it } from 'vitest';
import { buildRawMessage, mintMessageId } from './compose.js';
import { MAX_REFERENCES, outboundEmailSchema, replyReferences, replySubject } from './outbound-email.js';

const parent = '<parent@acme.com>';

describe('mintMessageId', () => {
  it('is on the sending mailbox domain and unique', () => {
    const id = mintMessageId('Jane@Sales.Acme.com');

    expect(id).toMatch(/^<[0-9a-f]{32}@sales\.acme\.com>$/);
    expect(mintMessageId('jane@acme.com')).not.toBe(mintMessageId('jane@acme.com'));
  });
});

describe('replyReferences', () => {
  it('appends the parent to its chain, newest last, once', () => {
    expect(replyReferences({ parentMessageId: parent, references: ['<a@x.com>', parent] })).toEqual([
      '<a@x.com>',
      parent,
    ]);
  });

  it('keeps only the newest ids of a very long chain', () => {
    const chain = Array.from({ length: 40 }, (_, index) => `<m${index}@x.com>`);
    const references = replyReferences({ parentMessageId: parent, references: chain });

    expect(references).toHaveLength(MAX_REFERENCES);
    expect(references.at(-1)).toBe(parent);
    expect(references[0]).toBe('<m21@x.com>');
  });
});

describe('replySubject', () => {
  it('adds Re: once', () => {
    expect(replySubject('Quick question')).toBe('Re: Quick question');
    expect(replySubject('RE: Quick question')).toBe('RE: Quick question');
  });
});

describe('outboundEmailSchema', () => {
  const base = { to: 'bob@example.com', subject: 'Hello', text: 'Hi Bob' };

  it('accepts an allowed extra header', () => {
    expect(
      outboundEmailSchema.safeParse({ ...base, headers: { 'List-Unsubscribe': '<mailto:u@acme.com>' } }).success
    ).toBe(true);
  });

  it.each([
    ['a header not on the allow-list', { headers: { 'X-Mailer': 'x' } }],
    ['a standard header', { headers: { Bcc: 'spy@example.com' } }],
    ['a header value that adds a line', { headers: { 'List-Unsubscribe': 'abc\r\nBcc: spy@example.com' } }],
    ['a subject that adds a line', { subject: 'Hi\r\nBcc: spy@example.com' }],
    ['a parent id that is not a Message-ID', { replyTo: { parentMessageId: 'abc' } }],
  ])('refuses %s', (_case, change) => {
    expect(outboundEmailSchema.safeParse({ ...base, ...change }).success).toBe(false);
  });
});

describe('buildRawMessage', () => {
  it('builds a reply with In-Reply-To, References, Re: subject and the extra header', async () => {
    const email = outboundEmailSchema.parse({
      to: 'bob@example.com',
      fromName: 'Jane Cooper',
      subject: 'Lunch',
      text: 'Sounds good',
      replyTo: { parentMessageId: parent, references: ['<first@acme.com>'] },
      headers: { 'List-Unsubscribe': '<mailto:u@acme.com>' },
    });
    const raw = (await buildRawMessage('jane@acme.com', email, '<mine@acme.com>')).toString();

    expect(raw).toContain('Message-ID: <mine@acme.com>');
    expect(raw).toContain(`In-Reply-To: ${parent}`);
    expect(raw).toContain(`References: <first@acme.com> ${parent}`);
    expect(raw).toContain('Subject: Re: Lunch');
    expect(raw).toContain('From: Jane Cooper <jane@acme.com>');
    expect(raw).toContain('List-Unsubscribe: <mailto:u@acme.com>');
    expect(raw).not.toMatch(/X-Mailer/i);
  });

  it('builds a new email with no threading headers', async () => {
    const email = outboundEmailSchema.parse({ to: 'bob@example.com', subject: 'Lunch', text: 'Free on Friday?' });
    const raw = (await buildRawMessage('jane@acme.com', email, '<mine@acme.com>')).toString();

    expect(raw).toContain('Subject: Lunch');
    expect(raw).not.toContain('In-Reply-To');
    expect(raw).not.toContain('References');
  });
});
