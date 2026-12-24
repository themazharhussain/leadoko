import { describe, expect, it } from 'vitest';
import { receivingProvider } from './receiving-provider.js';

describe('receivingProvider', () => {
  it('goes by the connection for Google and Microsoft, and by the address for the rest', () => {
    expect(receivingProvider({ provider: 'google', address: 'a@seeds.example' })).toBe('google');
    expect(receivingProvider({ provider: 'microsoft', address: 'a@seeds.example' })).toBe('microsoft');
    expect(receivingProvider({ provider: 'imap', address: 'a@Yahoo.co.uk' })).toBe('yahoo');
    expect(receivingProvider({ provider: 'imap', address: 'a@aol.com' })).toBe('yahoo');
    expect(receivingProvider({ provider: 'imap', address: 'a@zoho.eu' })).toBe('other');
  });
});
