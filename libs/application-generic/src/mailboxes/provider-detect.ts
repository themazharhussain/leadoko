import { resolveMx } from 'node:dns/promises';
import { CONSUMER_DOMAINS, type PresetName, presetFor } from './imap/mail-servers.js';
import { consumerProvider, type MailProvider, providerOfDomain } from './mail-provider.js';

// Which connect method an address needs (docs/sending.md): Google, Microsoft, or any other provider over IMAP and
// SMTP. The classifier itself is mail-provider.ts; this file narrows its answer to the three ways of connecting.

export type DetectedProvider = 'google' | 'microsoft' | 'other';

export type MxLookup = (domain: string) => Promise<{ exchange: string }[]>;

/**
 * Free mail services shared by millions (gmail.com, outlook.com, yahoo.com...). Their DNS records are not the
 * customer's to fix, so they get no domain record or record check.
 */
export function isSharedMailDomain(domain: string): boolean {
  return consumerProvider(domain) !== undefined || Object.hasOwn(CONSUMER_DOMAINS, domain.toLowerCase());
}

export function domainOf(address: string): string {
  return address.split('@')[1]?.toLowerCase() ?? '';
}

/**
 * Who hosts an address. Known consumer domains first, then the domain's mail servers. For any other provider,
 * the preset is its server settings when we recognise it.
 */
export async function detectMailHost(
  address: string,
  lookupMx: MxLookup = resolveMx
): Promise<{ provider: DetectedProvider; preset?: PresetName }> {
  const domain = domainOf(address);
  let hosts: string[] = [];
  if (!consumerProvider(domain)) {
    try {
      hosts = (await lookupMx(domain)).map((record) => record.exchange);
    } catch {
      // No mail servers, or DNS failed: the address then connects as "other" with whatever preset its domain names.
    }
  }
  const provider = connectMethodFor(providerOfDomain(domain, hosts));
  return provider === 'other' ? { provider, preset: presetFor(domain, hosts) } : { provider };
}

/**
 * Who really receives email for an address, judged only from what we can be sure of: a known consumer domain or the
 * domain's mail servers. Null when DNS gives no answer, so a lookup hiccup never blocks a connect.
 */
export async function receivingHost(address: string, lookupMx: MxLookup = resolveMx): Promise<DetectedProvider | null> {
  const domain = domainOf(address);
  const consumer = consumerProvider(domain);
  if (consumer) return connectMethodFor(consumer);
  let hosts: string[];
  try {
    hosts = (await lookupMx(domain)).map((record) => record.exchange);
  } catch {
    return null;
  }
  const provider = providerOfDomain(domain, hosts);
  return provider === null ? null : connectMethodFor(provider);
}

export async function detectProvider(address: string, lookupMx: MxLookup = resolveMx): Promise<DetectedProvider> {
  return (await detectMailHost(address, lookupMx)).provider;
}

/** Google and Microsoft have their own connect methods; every other provider connects over IMAP and SMTP. */
function connectMethodFor(provider: MailProvider | null): DetectedProvider {
  return provider === 'google' || provider === 'microsoft' ? provider : 'other';
}
