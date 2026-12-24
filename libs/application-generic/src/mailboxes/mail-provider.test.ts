import { describe, expect, it } from 'vitest';
import { consumerProvider, providerOfDomain, providerOfMx } from './mail-provider.js';

describe('providerOfMx', () => {
  it.each([
    ['Google Workspace', ['aspmx.l.google.com', 'alt1.aspmx.l.google.com'], 'google'],
    ['Google, trailing dot and capitals', ['ASPMX.L.GOOGLE.COM.'], 'google'],
    ['Microsoft 365', ['acme-com.mail.protection.outlook.com'], 'microsoft'],
    ['Zoho EU', ['mx.zoho.eu', 'mx2.zoho.eu'], 'zoho'],
    ['Zoho Mail', ['mx.zohomail.com'], 'zoho'],
    ['Yahoo business mail', ['mx-biz.mail.am0.yahoodns.net'], 'yahoo'],
    ['a company running its own server', ['mail.acme.com'], 'other'],
    [
      'a security gateway in front of Microsoft',
      ['acme-com.mail.protection.outlook.com', 'mx1.mimecast.com'],
      'microsoft',
    ],
  ])('names %s', (_case, hosts, provider) => {
    expect(providerOfMx(hosts)).toBe(provider);
  });

  it('is not fooled by a look-alike host, and says nothing with no MX at all', () => {
    expect(providerOfMx(['google.com.evil.net'])).toBe('other');
    expect(providerOfMx(['outlook.com.evil.net'])).toBe('other');
    expect(providerOfMx([])).toBeNull();
  });
});

describe('providerOfDomain', () => {
  it('knows the consumer services by name, without MX records', () => {
    expect(consumerProvider('Gmail.com')).toBe('google');
    expect(providerOfDomain('hotmail.co.uk', [])).toBe('microsoft');
    expect(providerOfDomain('aol.com', [])).toBe('yahoo');
    expect(consumerProvider('acme.com')).toBeUndefined();
  });

  it('reads a business domain from its MX hosts', () => {
    expect(providerOfDomain('acme.com', ['aspmx.l.google.com'])).toBe('google');
    expect(providerOfDomain('acme.com', [])).toBeNull();
  });
});
