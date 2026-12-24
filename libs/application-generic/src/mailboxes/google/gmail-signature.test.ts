import { describe, expect, it } from 'vitest';
import { pickGmailSignature, readGmailSignature } from './gmail-signature.js';

const ROWS = [
  { sendAsEmail: 'sales@hf.co.uk', signature: '<p>Sales team</p>' },
  { sendAsEmail: 'Sophie@hf.co.uk', signature: ' <p>Sophie</p> ', isPrimary: true },
  { sendAsEmail: 'alias@hf.co.uk', signature: '<p>Alias</p>', isDefault: true },
];

const reply = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('pickGmailSignature', () => {
  it('takes the address we send as, then the default, then the primary', () => {
    expect(pickGmailSignature(ROWS, 'sophie@hf.co.uk')).toBe('<p>Sophie</p>');
    expect(pickGmailSignature(ROWS, 'someone@hf.co.uk')).toBe('<p>Alias</p>');
    expect(pickGmailSignature([ROWS[1] ?? {}], 'someone@hf.co.uk')).toBe('<p>Sophie</p>');
    expect(pickGmailSignature([], 'sophie@hf.co.uk')).toBe('');
  });
});

describe('readGmailSignature', () => {
  it('reads the send-as list', async () => {
    expect(await readGmailSignature('t', 'sales@hf.co.uk', reply(200, { sendAs: ROWS }))).toBe('<p>Sales team</p>');
    expect(await readGmailSignature('t', 'sales@hf.co.uk', reply(200, {}))).toBe('');
  });

  it('says the approval is missing when Google refuses, and unreachable otherwise', async () => {
    await expect(readGmailSignature('t', 'a@b.co', reply(403, {}))).rejects.toMatchObject({
      code: 'GRANT_NOT_APPROVED',
    });
    await expect(readGmailSignature('t', 'a@b.co', reply(500, {}))).rejects.toMatchObject({
      code: 'MAILBOX_SERVER_UNREACHABLE',
    });
  });
});
