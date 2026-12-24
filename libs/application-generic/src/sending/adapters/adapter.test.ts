import { describe, expect, it } from 'vitest';
import { type MailAdapter, type MailAdapters, pickAdapter } from './adapter.js';

const named = (name: string) => ({ name, send: async () => ({ messageId: '', providerMessageId: '' }) }) as MailAdapter;
const adapters: MailAdapters = { smtp: named('smtp'), gmailApi: named('gmail'), graph: named('graph') };

describe('pickAdapter', () => {
  it.each([
    ['google', 'app_password', 'smtp'],
    ['imap', 'password', 'smtp'],
    ['google', 'delegation', 'gmail'],
    ['microsoft', 'oauth', 'graph'],
    ['microsoft', 'delegation', 'graph'],
  ] as const)('%s/%s sends with %s', (provider, auth, expected) => {
    expect((pickAdapter(adapters, { provider, auth }) as MailAdapter & { name: string }).name).toBe(expected);
  });

  it('refuses a combination nothing connects', () => {
    expect(() => pickAdapter(adapters, { provider: 'google', auth: 'oauth' })).toThrow('No way to send');
  });
});
