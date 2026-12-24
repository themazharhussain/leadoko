import { describe, expect, it } from 'vitest';
import { type MailReader, type MailReaders, pickReader } from './reader.js';

const named = (name: string) => ({ name, read: async function* () {} }) as unknown as MailReader;
const readers: MailReaders = { imap: named('imap'), gmailApi: named('gmail'), graph: named('graph') };

describe('pickReader', () => {
  it.each([
    ['google', 'app_password', 'imap'],
    ['imap', 'password', 'imap'],
    ['google', 'delegation', 'gmail'],
    ['microsoft', 'oauth', 'graph'],
    ['microsoft', 'delegation', 'graph'],
  ] as const)('%s/%s reads with %s', (provider, auth, expected) => {
    expect((pickReader(readers, { provider, auth }) as MailReader & { name: string }).name).toBe(expected);
  });
});
