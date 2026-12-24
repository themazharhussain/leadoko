import { describe, expect, it } from 'vitest';
import { detectMailHost } from '../provider-detect.js';
import { PRESETS, presetFor, securityForPort } from './mail-servers.js';
import { isPublicAddress, publicAddressFor } from './public-host.js';
import { customSettings, otherPreset } from './server-input.js';

describe('publicAddressFor', () => {
  const answers =
    (...addresses: string[]) =>
    async () =>
      addresses.map((address) => ({ address, family: 4 }));

  it('returns the checked address to connect to', async () => {
    expect(await publicAddressFor('imap.zoho.eu', answers('185.230.214.164'))).toBe('185.230.214.164');
  });

  it.each([
    ['loopback', '127.0.0.1'],
    ['a private network', '10.1.2.3'],
    ['the cloud metadata address', '169.254.169.254'],
    ['a carrier network', '100.64.0.1'],
    ['IPv6 loopback', '::1'],
    ['an IPv4 address hidden in IPv6', '::ffff:127.0.0.1'],
  ])('refuses a name that points at %s', async (_case, address) => {
    await expect(publicAddressFor('mail.evil.example', answers(address))).rejects.toMatchObject({
      code: 'MAILBOX_SERVER_NOT_ALLOWED',
    });
  });

  it('refuses a name with one private answer among public ones', async () => {
    await expect(publicAddressFor('mail.evil.example', answers('8.8.8.8', '192.168.1.1'))).rejects.toMatchObject({
      code: 'MAILBOX_SERVER_NOT_ALLOWED',
    });
  });

  it('refuses typed IP addresses and odd names without looking them up', async () => {
    const unused = async () => {
      throw new Error('should not look up');
    };
    for (const host of ['8.8.8.8', 'localhost', 'mail.example.com/x', 'user@mail.example.com']) {
      await expect(publicAddressFor(host, unused)).rejects.toMatchObject({ code: 'MAILBOX_SERVER_NOT_ALLOWED' });
    }
  });

  it('says a name that does not exist cannot be found', async () => {
    const missing = async () => {
      throw new Error('ENOTFOUND');
    };
    await expect(publicAddressFor('imap.nowhere.example', missing)).rejects.toMatchObject({
      code: 'MAILBOX_SERVER_UNREACHABLE',
    });
  });

  describe('with the local sandbox rules', () => {
    const sandbox = { allowPrivateHosts: true, checkCertificates: false };

    it('connects to a mail server on this machine', async () => {
      expect(await publicAddressFor('localhost', answers('127.0.0.1'), sandbox)).toBe('127.0.0.1');
      expect(await publicAddressFor('mail.office.lan', answers('192.168.1.5'), sandbox)).toBe('192.168.1.5');
    });

    it('still refuses typed IP addresses and odd names', async () => {
      for (const host of ['127.0.0.1', 'mail.example.com/x', 'user@mail.example.com']) {
        await expect(publicAddressFor(host, answers('127.0.0.1'), sandbox)).rejects.toMatchObject({
          code: 'MAILBOX_SERVER_NOT_ALLOWED',
        });
      }
    });
  });

  it('knows public addresses', () => {
    expect(isPublicAddress('1.1.1.1')).toBe(true);
    expect(isPublicAddress('2606:4700::1111')).toBe(true);
    expect(isPublicAddress('not an ip')).toBe(false);
  });

  it('refuses tunnel, translation and site-local ranges that carry an address inside', () => {
    for (const address of [
      '64:ff9b::a00:1',
      '2002:7f00:1::1',
      '2001:0:4136:e378:8000:63bf:3fff:fdd2',
      'fec0::1',
      '192.88.99.1',
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });
});

describe('presets', () => {
  it('recognises consumer domains and business domains by their mail servers, with the Zoho region', () => {
    expect(presetFor('yahoo.co.uk', [])).toBe('yahoo');
    expect(presetFor('me.com', [])).toBe('icloud');
    expect(presetFor('acme.com', ['mx.zoho.eu'])).toBe('zoho_eu');
    expect(presetFor('acme.com', ['mx2.zoho.com'])).toBe('zoho');
    expect(presetFor('acme.com', ['mx1.privateemail.com'])).toBe('namecheap');
    expect(presetFor('acme.com', ['smtp.secureserver.net'])).toBe('godaddy');
    expect(presetFor('acme.com', ['mx.acme-hosting.example'])).toBeUndefined();
  });

  it('never offers Gmail as an other provider', () => {
    expect(otherPreset.safeParse('gmail').success).toBe(false);
    expect(otherPreset.safeParse('zoho_eu').success).toBe(true);
  });

  it('uses encryption on every preset', () => {
    for (const settings of Object.values(PRESETS)) {
      expect(['tls', 'starttls']).toContain(settings.imap.security);
      expect(['tls', 'starttls']).toContain(settings.smtp.security);
    }
    expect(securityForPort(993)).toBe('tls');
    expect(securityForPort(587)).toBe('starttls');
  });
});

describe('detectMailHost', () => {
  const mx = (hosts: string[]) => async () => hosts.map((exchange) => ({ exchange }));

  it('gives other providers their settings and leaves unknown ones without', async () => {
    expect(await detectMailHost('anna@acme.com', mx(['mx.zoho.eu']))).toEqual({ provider: 'other', preset: 'zoho_eu' });
    expect(await detectMailHost('anna@acme.com', mx(['mx.unknown.example']))).toEqual({
      provider: 'other',
      preset: undefined,
    });
    expect(await detectMailHost('anna@acme.com', mx(['aspmx.l.google.com']))).toEqual({ provider: 'google' });
  });
});

describe('customSettings', () => {
  const server = { imapHost: ' IMAP.Example.com ', imapPort: 993, smtpHost: 'smtp.example.com', smtpPort: 587 };

  it('fills in the usual encryption for each port', () => {
    expect(customSettings(server)).toEqual({
      imap: { host: 'imap.example.com', port: 993, security: 'tls' },
      smtp: { host: 'smtp.example.com', port: 587, security: 'starttls' },
    });
  });

  it('refuses ports that are not mail ports', () => {
    expect(() => customSettings({ ...server, imapPort: 22 })).toThrow('IMAP port');
    expect(() => customSettings({ ...server, smtpPort: 6379 })).toThrow('IMAP port');
  });
});
