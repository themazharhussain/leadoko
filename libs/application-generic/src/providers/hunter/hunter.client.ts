import { type Company, DB, type Db, type Person } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { AppError } from '../../errors/error-codes.js';
import { ProviderKeyStore } from '../../provider-keys/provider-key-store.js';
import { HUNTER_DOMAIN_SEARCH_MICRO_USD } from '../../usage/costs.js';
import { UsageService } from '../../usage/usage.service.js';
import type { Attribution } from '../attribution.js';
import { HTTP_FETCH, type HttpFetch } from '../http-fetch.js';
import { DOMAIN_SEARCH_CACHE_MS, PROVIDER_TIMEOUT_MS } from '../limits.js';
import { PaidCallGate } from '../paid-call-gate.js';
import {
  appliedFilters,
  type DiscoverFilters,
  type DiscoverPage,
  discoverBody,
  domainSearchQuery,
  HUNTER_BASE_URL,
  type HunterFailure,
  hunterFailure,
  parseDiscoverReply,
  parseDomainSearchReply,
} from './hunter-api.js';

// The only code that calls Hunter (CLAUDE.md, Paid Providers), always with the workspace's own key. Discover is free
// but still goes through the gate; Domain Search costs a credit on the workspace's account, so that workspace's own
// earlier search is read first and every call, cached or not, writes a usage_ledger row. What a search found is
// reachable only through the searching workspace's record (domain_searches), never through another workspace's.

export type CompanyDoc = Company;
export type PersonDoc = Person;
export type PeopleFound = { company: CompanyDoc; people: PersonDoc[]; cached: boolean };

const FAILURE_CODES: Record<
  HunterFailure,
  'HUNTER_NO_CREDITS' | 'PROVIDER_RATE_LIMITED' | 'HUNTER_UNAVAILABLE' | 'PROVIDER_KEY_INVALID'
> = {
  no_credits: 'HUNTER_NO_CREDITS',
  key_rejected: 'PROVIDER_KEY_INVALID',
  rate_limited: 'PROVIDER_RATE_LIMITED',
  bad_request: 'HUNTER_UNAVAILABLE',
  unavailable: 'HUNTER_UNAVAILABLE',
};

@Injectable()
export class HunterClient {
  private readonly logger = new Logger(HunterClient.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'HUNTER_CREDITS_DISABLED'>,
    private readonly keys: ProviderKeyStore,
    private readonly gate: PaidCallGate,
    private readonly usage: UsageService,
    @Inject(HTTP_FETCH) private readonly fetch: HttpFetch,
    @Inject(DB) private readonly db: Db
  ) {}

  /** One free Discover page. Every company on it is remembered with its email counts, so a 0-email one is never searched. */
  async discover(filters: DiscoverFilters, offset: number, who: Attribution): Promise<DiscoverPage> {
    const apiKey = await this.keys.require(who.workspaceId, 'hunter');
    await this.gate.open('hunter', who.workspaceId);
    const json = await this.call(apiKey, 'POST', '/discover', discoverBody(filters, offset));
    const page = parseDiscoverReply(json);
    for (const found of page.companies) {
      const counts = {
        personalEmails: found.personalEmails,
        totalEmails: found.totalEmails,
        ...(found.name ? { name: found.name } : {}),
      };
      await this.db.company.upsert({
        where: { domain: found.domain },
        create: { domain: found.domain, ...counts },
        update: counts,
      });
    }
    await this.usage.record({
      ...who,
      provider: 'hunter',
      op: 'discover',
      costMicroUsd: 0,
      result: `${page.companies.length} companies`,
    });
    return page;
  }

  /**
   * The exact search Hunter's own assistant makes of a plain-English description ("Independent grocery stores in
   * London, UK"), in Hunter's own industry names, or null when it could not. Free, like every Discover call.
   */
  async searchFor(query: string, who: Attribution): Promise<DiscoverFilters | null> {
    const apiKey = await this.keys.require(who.workspaceId, 'hunter');
    await this.gate.open('hunter', who.workspaceId);
    const json = await this.call(apiKey, 'POST', '/discover', { query, limit: 1 });
    const filters = appliedFilters(json);
    await this.usage.record({
      ...who,
      provider: 'hunter',
      op: 'discover',
      costMicroUsd: 0,
      result: filters ? 'query filters' : 'query no filters',
    });
    return filters;
  }

  /**
   * The people at a company: from this workspace's own search when it searched within 90 days or found nobody
   * (outreach.md §7), otherwise one Domain Search (1 credit on its Hunter account).
   */
  async findPeople(domain: string, who: Attribution, now = new Date()): Promise<PeopleFound> {
    const { workspaceId } = who;
    const company = await this.companyFor(domain);
    const earlier = await this.db.domainSearch.findFirst({ where: { workspaceId, domain } });
    const fresh = earlier && now.getTime() - earlier.searchedAt.getTime() < DOMAIN_SEARCH_CACHE_MS;
    if (earlier && (earlier.noEmails || fresh)) {
      const people = await this.peopleAt(company.id, earlier.emails);
      await this.usage.record({
        ...who,
        provider: 'hunter',
        op: 'domain_search',
        costMicroUsd: 0,
        cached: true,
        result: `${people.length} people`,
      });
      return { company, people, cached: true };
    }

    // Refused the same way as the paid-calls switch, so lead finding stops as it does then.
    if (this.config.HUNTER_CREDITS_DISABLED) {
      throw new AppError('PAID_CALLS_OFF', undefined, 'HUNTER_CREDITS_DISABLED is true');
    }
    const apiKey = await this.keys.require(workspaceId, 'hunter');
    await this.gate.open('hunter', workspaceId);
    const json = await this.call(apiKey, 'GET', `/domain-search?${domainSearchQuery(domain)}`);
    const found = parseDomainSearchReply(json);
    for (const { email, ...fields } of found.people) {
      const data = { ...fields, companyId: company.id };
      await this.db.person.upsert({ where: { email }, create: { ...data, email }, update: data });
    }
    const emails = found.people.map((person) => person.email);
    await this.db.domainSearch.upsert({
      where: { workspaceId_domain: { workspaceId, domain }, workspaceId },
      create: { workspaceId, domain, noEmails: emails.length === 0, emails, searchedAt: now },
      update: { noEmails: emails.length === 0, emails, searchedAt: now },
    });
    if (found.organization && !company.name) {
      await this.db.company.update({ where: { id: company.id }, data: { name: found.organization.slice(0, 200) } });
    }
    await this.usage.record({
      ...who,
      provider: 'hunter',
      op: 'domain_search',
      costMicroUsd: HUNTER_DOMAIN_SEARCH_MICRO_USD,
      result: found.people.length ? `${found.people.length} people` : 'nobody',
    });
    const updated = (await this.db.company.findUnique({ where: { id: company.id } })) ?? company;
    return { company: updated, people: await this.peopleAt(company.id, emails), cached: false };
  }

  private peopleAt(companyId: string, emails: string[]): Promise<PersonDoc[]> {
    if (emails.length === 0) return Promise.resolve([]);
    return this.db.person.findMany({ where: { companyId, email: { in: emails } } });
  }

  private async companyFor(domain: string): Promise<CompanyDoc> {
    // An upsert with nothing to update, so the first call makes the company and every later one reads it.
    return this.db.company.upsert({
      where: { domain },
      create: { domain },
      update: {},
    });
  }

  private async call(
    apiKey: string,
    method: 'GET' | 'POST',
    path: string,
    body?: Record<string, unknown>
  ): Promise<unknown> {
    let response: Response;
    try {
      // The key travels in a header, so it is never part of a URL that a log or an error could carry.
      response = await this.fetch(`${HUNTER_BASE_URL}${path}`, {
        method,
        headers: {
          accept: 'application/json',
          'x-api-key': apiKey,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(
        { path: path.split('?')[0], reason: error instanceof Error ? error.name : 'unknown' },
        'Hunter unreachable'
      );
      throw new AppError('HUNTER_UNAVAILABLE');
    }
    const json = await response.json().catch(() => null);
    if (response.ok) return json;
    const failure = hunterFailure(response.status, json);
    this.logger.warn({ path: path.split('?')[0], status: response.status, failure }, 'Hunter refused the call');
    throw new AppError(FAILURE_CODES[failure]);
  }
}
