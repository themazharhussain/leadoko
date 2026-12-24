import { type Company, DB, type Db, type Person } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { AppError } from '../../errors/error-codes.js';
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
  type HunterBalance,
  type HunterFailure,
  hunterFailure,
  parseAccountReply,
  parseDiscoverReply,
  parseDomainSearchReply,
} from './hunter-api.js';

// The only code that calls Hunter (CLAUDE.md, Paid Providers). Discover and Account are free but still go through the
// gate; Domain Search costs a credit, so the shared companies and people store is read first and every call, cached
// or not, writes a usage_ledger row.

export type CompanyDoc = Company;
export type PersonDoc = Person;
export type PeopleFound = { company: CompanyDoc; people: PersonDoc[]; cached: boolean };

const FAILURE_CODES: Record<HunterFailure, 'HUNTER_NO_CREDITS' | 'PROVIDER_RATE_LIMITED' | 'HUNTER_UNAVAILABLE'> = {
  no_credits: 'HUNTER_NO_CREDITS',
  rate_limited: 'PROVIDER_RATE_LIMITED',
  bad_request: 'HUNTER_UNAVAILABLE',
  unavailable: 'HUNTER_UNAVAILABLE',
};

@Injectable()
export class HunterClient {
  private readonly logger = new Logger(HunterClient.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'HUNTER_API_KEY' | 'HUNTER_CREDITS_DISABLED'>,
    private readonly gate: PaidCallGate,
    private readonly usage: UsageService,
    @Inject(HTTP_FETCH) private readonly fetch: HttpFetch,
    @Inject(DB) private readonly db: Db
  ) {}

  get configured(): boolean {
    return Boolean(this.config.HUNTER_API_KEY);
  }

  /** One free Discover page. Every company on it is remembered with its email counts, so a 0-email one is never searched. */
  async discover(filters: DiscoverFilters, offset: number, who: Attribution): Promise<DiscoverPage> {
    await this.gate.open('hunter');
    const json = await this.call('POST', '/discover', discoverBody(filters, offset));
    const page = parseDiscoverReply(json);
    for (const found of page.companies) {
      const counts = {
        personalEmails: found.personalEmails,
        totalEmails: found.totalEmails,
        ...(found.name ? { name: found.name } : {}),
      };
      await this.db.company.upsert({
        where: { domain: found.domain },
        create: { domain: found.domain, noEmails: false, peopleFound: 0, ...counts },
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
    await this.gate.open('hunter');
    const json = await this.call('POST', '/discover', { query, limit: 1 });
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
   * The people at a company: from the store when searched within 90 days or known to have nobody (outreach.md §7),
   * otherwise one Domain Search (1 credit). The caller reserves the customer's credit before calling this.
   */
  async findPeople(domain: string, who: Attribution, now = new Date()): Promise<PeopleFound> {
    const company = await this.companyFor(domain);
    const fresh = company.lastSearchedAt && now.getTime() - company.lastSearchedAt.getTime() < DOMAIN_SEARCH_CACHE_MS;
    if (company.noEmails || fresh) {
      const people = company.noEmails ? [] : await this.db.person.findMany({ where: { companyId: company.id } });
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

    // Refused the same way as the paid-calls switch, so lead finding stops and gives the credit back as it does then.
    if (this.config.HUNTER_CREDITS_DISABLED) {
      throw new AppError('PAID_CALLS_OFF', undefined, 'HUNTER_CREDITS_DISABLED is true');
    }
    await this.gate.open('hunter');
    const json = await this.call('GET', `/domain-search?${domainSearchQuery(domain)}`);
    const found = parseDomainSearchReply(json);
    for (const { email, ...fields } of found.people) {
      const data = { ...fields, companyId: company.id };
      await this.db.person.upsert({ where: { email }, create: { ...data, email }, update: data });
    }
    await this.db.company.update({
      where: { id: company.id },
      data: {
        lastSearchedAt: now,
        noEmails: found.people.length === 0,
        peopleFound: found.people.length,
        ...(found.organization && !company.name ? { name: found.organization.slice(0, 200) } : {}),
      },
    });
    await this.usage.record({
      ...who,
      provider: 'hunter',
      op: 'domain_search',
      costMicroUsd: HUNTER_DOMAIN_SEARCH_MICRO_USD,
      result: found.people.length ? `${found.people.length} people` : 'nobody',
    });
    const people = await this.db.person.findMany({ where: { companyId: company.id } });
    const updated = (await this.db.company.findUnique({ where: { id: company.id } })) ?? company;
    return { company: updated, people, cached: false };
  }

  /** Our Hunter balance, for the low-balance alert (outreach.md §8). Free, so no ledger row. */
  async balance(): Promise<HunterBalance> {
    await this.gate.open('hunter');
    return parseAccountReply(await this.call('GET', '/account'));
  }

  private async companyFor(domain: string): Promise<CompanyDoc> {
    // An upsert with nothing to update, so the first call makes the company and every later one reads it.
    return this.db.company.upsert({
      where: { domain },
      create: { domain, noEmails: false, peopleFound: 0 },
      update: {},
    });
  }

  private async call(method: 'GET' | 'POST', path: string, body?: Record<string, unknown>): Promise<unknown> {
    const apiKey = this.config.HUNTER_API_KEY;
    if (!apiKey) throw new AppError('PAID_CALLS_OFF', undefined, 'HUNTER_API_KEY is not set');
    const joiner = path.includes('?') ? '&' : '?';
    let response: Response;
    try {
      response = await this.fetch(`${HUNTER_BASE_URL}${path}${joiner}api_key=${encodeURIComponent(apiKey)}`, {
        method,
        headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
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
