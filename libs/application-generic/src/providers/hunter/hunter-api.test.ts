import { describe, expect, it } from 'vitest';
import {
  appliedFilters,
  cleanDomain,
  discoverBody,
  discoverFiltersSchema,
  domainSearchQuery,
  hunterFailure,
  parseAccountReply,
  parseDiscoverReply,
  parseDomainSearchReply,
} from './hunter-api.js';

const filters = discoverFiltersSchema.parse({
  industries: ['janitorial services'],
  countries: ['gb'],
  cities: ['Manchester'],
  headcounts: ['11-50'],
  keywords: ['b corp'],
  excludeIndustries: ['Non-profit Organizations'],
});

describe('discoverBody', () => {
  it("uses Hunter's own field names and leaves empty filters out", () => {
    expect(discoverBody(filters, 200)).toEqual({
      limit: 100,
      offset: 200,
      // The city alone: the country next to it would widen the search to the whole country.
      headquarters_location: { include: [{ country: 'GB', city: 'Manchester' }] },
      industry: { include: ['Janitorial Services'], exclude: ['Non-profit Organizations'] },
      headcount: ['11-50'],
      keywords: { include: ['b corp'], match: 'any' },
    });
    expect(discoverBody(discoverFiltersSchema.parse({}), 0)).toEqual({ limit: 100, offset: 0 });
    // A country without cities is searched whole; other countries in the list keep theirs.
    const twoCountries = discoverFiltersSchema.parse({ countries: ['GB', 'IE'], cities: ['Leeds'] });
    expect(discoverBody(twoCountries, 0).headquarters_location).toEqual({
      include: [{ country: 'IE' }, { country: 'GB', city: 'Leeds' }],
    });
    expect(discoverBody(discoverFiltersSchema.parse({ countries: ['GB'] }), 0).headquarters_location).toEqual({
      include: [{ country: 'GB' }],
    });
  });

  it("searches an industry Hunter doesn't list as a keyword, and leaves out an unknown company type", () => {
    const body = discoverBody(
      discoverFiltersSchema.parse({
        industries: ['Cafes', 'Food and Beverage Services'],
        excludeIndustries: ['Chains'],
        keywords: ['vegan'],
        companyTypes: ['Privately Held', 'startup'],
      }),
      0
    );
    expect(body).toMatchObject({
      industry: { include: ['Food and Beverage Services'] },
      keywords: { include: ['vegan', 'Cafes'], exclude: ['Chains'], match: 'any' },
      company_type: { include: ['privately held'] },
    });
  });
});

describe('parseDiscoverReply', () => {
  it('reads the companies with their free email counts and drops rows without a domain', () => {
    const page = parseDiscoverReply({
      data: [
        {
          domain: 'https://www.Acme.co.uk/',
          organization: 'Acme Ltd',
          emails_count: { personal: 4, generic: 1, total: 5 },
        },
        { domain: null, organization: 'Nowhere' },
        { domain: 'solo.io', emails_count: { personal: 0, total: 0 } },
      ],
      meta: { results: 321, limit: 100, offset: 0 },
    });
    expect(page).toEqual({
      companies: [
        { domain: 'acme.co.uk', name: 'Acme Ltd', personalEmails: 4, totalEmails: 5 },
        { domain: 'solo.io', personalEmails: 0, totalEmails: 0 },
      ],
      results: 321,
    });
  });

  it("refuses a reply that is not Hunter's shape", () => {
    expect(() => parseDiscoverReply({ data: 'nope' })).toThrow();
  });
});

describe('parseDomainSearchReply', () => {
  it('asks for up to 10 people and renames their fields to ours', () => {
    expect(domainSearchQuery('acme.co.uk').toString()).toBe('domain=acme.co.uk&limit=10');
    const found = parseDomainSearchReply({
      data: {
        domain: 'acme.co.uk',
        organization: 'Acme',
        emails: [
          {
            value: 'Jo.Bloggs@Acme.co.uk',
            type: 'personal',
            confidence: 92,
            first_name: 'Jo',
            last_name: 'Bloggs',
            position: 'Operations Director',
            seniority: 'executive',
            department: 'operations',
            sources: [{ last_seen_on: '2026-01-03' }, { last_seen_on: '2026-09-10' }],
            verification: { date: '2026-09-10', status: 'valid' },
          },
          { value: 'info@acme.co.uk', type: 'generic', confidence: 70, sources: [] },
          { value: 'broken', type: 'personal' },
        ],
      },
      meta: { results: 2 },
    });
    expect(found.organization).toBe('Acme');
    expect(found.people).toEqual([
      {
        email: 'jo.bloggs@acme.co.uk',
        generic: false,
        hunterConfidence: 92,
        firstName: 'Jo',
        lastName: 'Bloggs',
        title: 'Operations Director',
        department: 'operations',
        seniority: 'executive',
        lastSeenAt: new Date('2026-09-10'),
      },
      { email: 'info@acme.co.uk', generic: true, hunterConfidence: 70 },
    ]);
  });
});

describe('parseAccountReply', () => {
  it('prefers the single credits pool, else the searches quota', () => {
    const pooled = parseAccountReply({
      data: {
        plan_name: 'Growth',
        reset_date: '2026-11-11',
        requests: {
          credits: { used: 550, available: 10000, remaining: 9450 },
          searches: { used: 1, available: 2, remaining: 1 },
        },
      },
    });
    expect(pooled).toEqual({ plan: 'Growth', resetDate: '2026-11-11', used: 550, available: 10000, remaining: 9450 });
    expect(parseAccountReply({ data: { requests: { searches: { used: 30, available: 100 } } } })).toMatchObject({
      remaining: 70,
    });
  });
});

describe('hunterFailure and cleanDomain', () => {
  it("names the failure without keeping Hunter's words", () => {
    expect(hunterFailure(429, { errors: [{ id: 'usage_limit_reached', code: 429 }] })).toBe('no_credits');
    expect(hunterFailure(403, { errors: [{ id: 'too_many_requests', code: 403 }] })).toBe('rate_limited');
    expect(hunterFailure(400, { errors: [{ id: 'wrong_params', code: 400, details: 'missing domain' }] })).toBe(
      'bad_request'
    );
    expect(hunterFailure(502, 'gateway')).toBe('unavailable');
  });

  it('cleans a website into a bare domain', () => {
    expect(cleanDomain('https://www.Acme.co.uk/about?x=1')).toBe('acme.co.uk');
    expect(cleanDomain('not a domain')).toBe('');
  });
});

describe('appliedFilters', () => {
  it("reads the exact filters Hunter's assistant chose for a plain-English query", () => {
    const reply = {
      data: [],
      meta: {
        results: 488,
        filters: {
          headquarters_location: { include: [{ city: 'London', country: 'GB' }] },
          industry: { include: ['Retail Groceries', 'Food and Beverage Retail'] },
        },
      },
    };
    expect(appliedFilters(reply)).toMatchObject({
      industries: ['Retail Groceries', 'Food and Beverage Retail'],
      countries: ['GB'],
      cities: ['London'],
    });
  });

  it('is null when Hunter chose no kind of business, or sent no filters', () => {
    expect(
      appliedFilters({ data: [], meta: { filters: { headquarters_location: { include: [{ country: 'GB' }] } } } })
    ).toBeNull();
    expect(appliedFilters({ data: [], meta: {} })).toBeNull();
    expect(appliedFilters(null)).toBeNull();
  });
});
