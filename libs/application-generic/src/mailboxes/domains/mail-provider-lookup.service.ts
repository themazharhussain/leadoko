import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { VALKEY } from '../../queues/valkey.module.js';
import { MAIL_PROVIDERS, type MailProvider, providerOfDomain } from '../mail-provider.js';
import { type MxHosts, mxHosts } from './dns-auth.js';

// Which provider receives a domain's mail (docs/warmup-patterns.md, Provider split), read from its MX records with
// the same hardened resolver as the record check and remembered in Valkey, so a lead list of thousands of domains
// costs one lookup per domain, not per lead.

// MX records change rarely, and a stale answer only nudges the warm-up mix, so a week is plenty.
const CACHE_DAYS = 7;
const DAY_SECONDS = 86_400;
// A domain with no MX at all is cached too: it cannot receive mail, and asking again changes nothing.
export const NO_PROVIDER = 'none';

export type MxLookup = (domain: string) => Promise<MxHosts>;
// The MX lookup is injected so a test can answer DNS itself; the module provides the real one (realMxLookup).
export const MX_LOOKUP = Symbol('MX_LOOKUP');
export const realMxLookup: MxLookup = (domain) => mxHosts(domain);

@Injectable()
export class MailProviderLookupService {
  constructor(
    @Inject(VALKEY) private readonly valkey: Redis,
    @Inject(MX_LOOKUP) private readonly lookupMx: MxLookup
  ) {}

  /** The provider for a domain, or null when it has no MX records or DNS could not answer just now. */
  async providerOf(domain: string): Promise<MailProvider | null> {
    const found = await this.mailOf(domain);
    return found === NO_PROVIDER ? null : found;
  }

  /**
   * The provider; `'none'` only when DNS answered that the domain has no mail server at all (it cannot receive
   * email); null when DNS could not answer just now, which says nothing about the domain.
   */
  async mailOf(domain: string): Promise<MailProvider | typeof NO_PROVIDER | null> {
    const name = domain.trim().toLowerCase();
    if (!name) return null;
    const cached = await this.valkey.get(cacheKey(name));
    if (cached !== null) return cached === NO_PROVIDER ? NO_PROVIDER : cachedProvider(cached);
    const mx = await this.lookupMx(name);
    const provider = providerOfDomain(name, mx.hosts);
    // A DNS hiccup is not an answer, so it is not remembered; the next call asks again.
    if (provider === null && mx.transient) return null;
    await this.valkey.set(cacheKey(name), provider ?? NO_PROVIDER, 'EX', CACHE_DAYS * DAY_SECONDS);
    return provider ?? NO_PROVIDER;
  }

  /** Each distinct domain looked up once; the result keyed by domain, absent where nothing is known. */
  async providersOf(domains: string[]): Promise<Map<string, MailProvider>> {
    const known = new Map<string, MailProvider>();
    for (const domain of new Set(domains.map((d) => d.trim().toLowerCase()).filter(Boolean))) {
      const provider = await this.providerOf(domain);
      if (provider) known.set(domain, provider);
    }
    return known;
  }
}

function cacheKey(domain: string): string {
  return `mail-provider:${domain}`;
}

// Our own write, read back tolerantly: a value from an older release that is no longer a provider is treated as unknown.
function cachedProvider(value: string): MailProvider | null {
  return (MAIL_PROVIDERS as readonly string[]).includes(value) ? (value as MailProvider) : null;
}
