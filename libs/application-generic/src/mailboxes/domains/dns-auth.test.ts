import { describe, expect, it } from 'vitest';
import { checkDomainAuth, type DnsLookups } from './dns-auth.js';

const KEY = `v=DKIM1; k=rsa; p=${'A'.repeat(40)}`;

/** Fake DNS: a map of name → TXT records; a name mapped to 'timeout' fails transiently. */
function dns(txt: Record<string, string[] | 'timeout'>, mx: string[] = []): DnsLookups & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    txt: async (name) => {
      asked.push(name);
      const records = txt[name];
      if (records === 'timeout') return { records: [], transient: true };
      return { records: records ?? [], transient: false };
    },
    mx: async () => mx,
  };
}

describe('checkDomainAuth', () => {
  it('passes a Google Workspace domain and finds its DKIM key from the mail servers', async () => {
    const lookups = dns(
      {
        'acme.com': ['v=spf1 include:_spf.google.com ~all', 'google-site-verification=x'],
        '_dmarc.acme.com': ['v=DMARC1; p=quarantine; rua=mailto:d@acme.com'],
        'google._domainkey.acme.com': [KEY],
      },
      ['aspmx.l.google.com']
    );
    const result = await checkDomainAuth('Acme.com', lookups);

    expect(result).toMatchObject({
      state: 'passing',
      spf: { found: true, duplicate: false },
      dkim: { status: 'found', selectors: ['google'] },
      dmarc: { found: true, policy: 'quarantine' },
      mx: true,
      problems: [],
    });
    // The provider's selector is tried first, so a mainstream domain costs one batch.
    expect(lookups.asked.filter((name) => name.includes('_domainkey')).length).toBeLessThanOrEqual(8);
  });

  it('fails a domain without SPF or DMARC and says how to fix each', async () => {
    const result = await checkDomainAuth('acme.com', dns({}));

    expect(result.state).toBe('failing');
    expect(result.problems).toEqual([
      expect.stringContaining('No SPF record'),
      expect.stringContaining('_dmarc.acme.com'),
      expect.stringContaining('could not confirm DKIM'),
    ]);
  });

  it('treats two SPF records as broken', async () => {
    const result = await checkDomainAuth(
      'acme.com',
      dns({ 'acme.com': ['v=spf1 include:a ~all', 'v=spf1 include:b ~all'], '_dmarc.acme.com': ['v=DMARC1; p=none'] })
    );

    expect(result.state).toBe('failing');
    expect(result.problems[0]).toContain('two SPF records');
  });

  it('lets a subdomain use its parent DMARC policy, and p=none still passes', async () => {
    const result = await checkDomainAuth(
      'mail.acme.com',
      dns({ 'mail.acme.com': ['v=spf1 include:x ~all'], '_dmarc.acme.com': ['v=DMARC1; p=none'] })
    );

    expect(result.state).toBe('passing');
    expect(result.dmarc).toEqual({ found: true, policy: 'none', inheritedFrom: 'acme.com' });
  });

  it('never fails a domain on DKIM alone', async () => {
    const result = await checkDomainAuth(
      'acme.com',
      dns({ 'acme.com': ['v=spf1 ~all'], '_dmarc.acme.com': ['v=DMARC1; p=reject'] })
    );

    expect(result.state).toBe('passing');
    expect(result.dkim.status).toBe('not_confirmed');
  });

  it('calls a DNS timeout unknown, never failing', async () => {
    const result = await checkDomainAuth('acme.com', dns({ 'acme.com': 'timeout' }));

    expect(result.state).toBe('unknown');
    expect(result.problems).toEqual([expect.stringContaining('could not read')]);
  });
});
