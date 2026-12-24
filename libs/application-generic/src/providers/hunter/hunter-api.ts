import { z } from 'zod';
import { DISCOVER_PAGE_SIZE, DOMAIN_SEARCH_PEOPLE_MAX } from '../limits.js';
import { HUNTER_INDUSTRIES } from './hunter-industries.js';

// Hunter's request and reply shapes (hunter.io/api-documentation/v2, read 3 Nov 2026), as zod so a changed reply is
// refused rather than misread. Pure: building a request and reading a reply need no network.

export const HUNTER_BASE_URL = 'https://api.hunter.io/v2';

// Hunter's headcount buckets, in its own spelling.
export const HEADCOUNTS = [
  '1-10',
  '11-50',
  '51-200',
  '201-500',
  '501-1000',
  '1001-5000',
  '5001-10000',
  '10001+',
] as const;
export type Headcount = (typeof HEADCOUNTS)[number];

// Hunter's company types, in its own spelling (Discover documentation).
export const COMPANY_TYPES = [
  'educational',
  'educational institution',
  'government agency',
  'non profit',
  'partnership',
  'privately held',
  'public company',
  'self employed',
  'self owned',
  'sole proprietorship',
] as const;

/** One Discover search: the filters the AI plan is made of, Hunter's names, so a slice is one of these. */
export const discoverFiltersSchema = z.object({
  industries: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  // ISO-3166 country codes, e.g. "GB". Hunter's own spelling.
  countries: z.array(z.string().trim().length(2).toUpperCase()).max(20).default([]),
  // Cities or regions within a country; each needs a country, so the first country is sent with it.
  cities: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  headcounts: z.array(z.enum(HEADCOUNTS)).max(HEADCOUNTS.length).default([]),
  keywords: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  excludeKeywords: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  excludeIndustries: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  companyTypes: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
});
export type DiscoverFilters = z.infer<typeof discoverFiltersSchema>;

/** The JSON body for POST /discover, from our filters. Empty filters are left out, as Hunter expects. */
export function discoverBody(filters: DiscoverFilters, offset: number): Record<string, unknown> {
  const body: Record<string, unknown> = { limit: DISCOVER_PAGE_SIZE, offset };
  // Hunter answers 400 for an industry or company type not on its list, so those never go as filters: an unknown
  // industry is searched as a keyword instead, an unknown company type is left out.
  const industries = splitIndustries(filters.industries);
  const excludeIndustries = splitIndustries(filters.excludeIndustries);
  const keywords = unique([...filters.keywords, ...industries.unknown]);
  const excludeKeywords = unique([...filters.excludeKeywords, ...excludeIndustries.unknown]);
  const companyTypes = filters.companyTypes.flatMap((type) => known(COMPANY_TYPES, type) ?? []);
  const country = filters.countries[0];
  // Hunter reads the list as "any of these", so the country on its own next to its cities would search the whole
  // country (6 Nov 2026: "Bristol" counted all of the UK). With cities, only the cities go for that country.
  const cityLocations = country ? filters.cities.map((city) => ({ country, city })) : [];
  const locations = [
    ...filters.countries
      .filter((code) => !(cityLocations.length && code === country))
      .map((code) => ({ country: code })),
    ...cityLocations,
  ];
  if (locations.length) body.headquarters_location = { include: locations };
  if (industries.known.length || excludeIndustries.known.length) {
    body.industry = {
      ...(industries.known.length ? { include: industries.known } : {}),
      ...(excludeIndustries.known.length ? { exclude: excludeIndustries.known } : {}),
    };
  }
  if (filters.headcounts.length) body.headcount = filters.headcounts;
  if (keywords.length || excludeKeywords.length) {
    body.keywords = {
      ...(keywords.length ? { include: keywords } : {}),
      ...(excludeKeywords.length ? { exclude: excludeKeywords } : {}),
      match: 'any',
    };
  }
  if (companyTypes.length) body.company_type = { include: unique(companyTypes) };
  return body;
}

/** Hunter's own spelling of a value on its list, matched without minding case; undefined when it is not on it. */
function known(list: readonly string[], value: string): string | undefined {
  const wanted = value.trim().toLowerCase();
  return list.find((entry) => entry.toLowerCase() === wanted);
}

function splitIndustries(names: string[]): { known: string[]; unknown: string[] } {
  const found = names.map((name) => ({ name, match: known(HUNTER_INDUSTRIES, name) }));
  return {
    known: unique(found.flatMap((entry) => entry.match ?? [])),
    unknown: found.filter((entry) => !entry.match).map((entry) => entry.name),
  };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

const discoverReplySchema = z.object({
  data: z.array(
    z.object({
      domain: z.string().nullish(),
      organization: z.string().nullish(),
      emails_count: z
        .object({ personal: z.number().default(0), total: z.number().default(0) })
        .partial()
        .nullish(),
    })
  ),
  meta: z.object({ results: z.number().nullish() }).partial().nullish(),
});

export type DiscoveredCompany = { domain: string; name?: string; personalEmails: number; totalEmails: number };
export type DiscoverPage = { companies: DiscoveredCompany[]; results: number | null };

/** Companies on one Discover page; rows without a domain are dropped, since nothing can be searched there. */
export function parseDiscoverReply(json: unknown): DiscoverPage {
  const reply = discoverReplySchema.parse(json);
  const companies = reply.data.flatMap((row) => {
    const domain = cleanDomain(row.domain ?? '');
    if (!domain) return [];
    return [
      {
        domain,
        ...(row.organization ? { name: row.organization.slice(0, 200) } : {}),
        personalEmails: row.emails_count?.personal ?? 0,
        totalEmails: row.emails_count?.total ?? 0,
      },
    ];
  });
  return { companies, results: reply.meta?.results ?? null };
}

// The filters Hunter applied, from meta.filters: its own exact names, for us to reuse on every page as Hunter advises.
const includeExclude = z
  .object({ include: z.array(z.string()).optional(), exclude: z.array(z.string()).optional() })
  .partial();
const appliedFiltersSchema = z
  .object({
    headquarters_location: z
      .object({ include: z.array(z.object({ country: z.string().optional(), city: z.string().optional() }).partial()) })
      .partial(),
    industry: includeExclude,
    keywords: includeExclude,
    headcount: z.array(z.string()),
    company_type: includeExclude,
  })
  .partial();

/**
 * The filters Hunter's own assistant chose for a plain-English `query` (POST /discover with query), as our filters,
 * or null when it chose none we can use. Places other than a country or a city (continents, US states) are left out.
 */
export function appliedFilters(json: unknown): DiscoverFilters | null {
  const meta = z
    .object({ meta: z.object({ filters: appliedFiltersSchema }).partial() })
    .partial()
    .safeParse(json);
  const applied = meta.success ? meta.data.meta?.filters : undefined;
  if (!applied) return null;
  const places = applied.headquarters_location?.include ?? [];
  const parsed = discoverFiltersSchema.safeParse({
    industries: applied.industry?.include ?? [],
    excludeIndustries: applied.industry?.exclude ?? [],
    keywords: applied.keywords?.include ?? [],
    excludeKeywords: applied.keywords?.exclude ?? [],
    countries: [...new Set(places.flatMap((place) => (place.country ? [place.country] : [])))],
    cities: places.flatMap((place) => (place.city && place.country ? [place.city] : [])),
    headcounts: (applied.headcount ?? []).filter((size) => (HEADCOUNTS as readonly string[]).includes(size)),
    companyTypes: applied.company_type?.include ?? [],
  });
  if (!parsed.success) return null;
  return parsed.data.industries.length || parsed.data.keywords.length ? parsed.data : null;
}

/** The query for GET /domain-search: every person at the domain, up to one credit's worth. */
export function domainSearchQuery(domain: string): URLSearchParams {
  return new URLSearchParams({ domain, limit: String(DOMAIN_SEARCH_PEOPLE_MAX) });
}

const domainSearchReplySchema = z.object({
  data: z.object({
    domain: z.string().nullish(),
    organization: z.string().nullish(),
    emails: z
      .array(
        z.object({
          value: z.string(),
          type: z.enum(['personal', 'generic']).catch('generic'),
          confidence: z.number().nullish(),
          first_name: z.string().nullish(),
          last_name: z.string().nullish(),
          position: z.string().nullish(),
          seniority: z.string().nullish(),
          department: z.string().nullish(),
          sources: z.array(z.object({ last_seen_on: z.string().nullish() }).partial()).nullish(),
        })
      )
      .default([]),
  }),
});

export type FoundPerson = {
  email: string;
  generic: boolean;
  hunterConfidence: number;
  firstName?: string;
  lastName?: string;
  title?: string;
  department?: string;
  seniority?: string;
  lastSeenAt?: Date;
};

/** The people on a Domain Search reply, with Hunter's fields renamed to ours and addresses lower-cased. */
export function parseDomainSearchReply(json: unknown): { organization?: string; people: FoundPerson[] } {
  const reply = domainSearchReplySchema.parse(json);
  const people = reply.data.emails.flatMap((row) => {
    const email = row.value.trim().toLowerCase();
    if (!email.includes('@')) return [];
    return [
      {
        email,
        generic: row.type === 'generic',
        hunterConfidence: row.confidence ?? 0,
        ...optional('firstName', row.first_name),
        ...optional('lastName', row.last_name),
        ...optional('title', row.position),
        ...optional('department', row.department),
        ...optional('seniority', row.seniority),
        ...lastSeen(row.sources ?? []),
      },
    ];
  });
  return { ...(reply.data.organization ? { organization: reply.data.organization } : {}), people };
}

const accountReplySchema = z.object({
  data: z.object({
    plan_name: z.string().nullish(),
    reset_date: z.string().nullish(),
    requests: z
      .object({
        credits: z.object({ used: z.number(), available: z.number(), remaining: z.number().nullish() }).nullish(),
        searches: z.object({ used: z.number(), available: z.number(), remaining: z.number().nullish() }).nullish(),
      })
      .partial()
      .nullish(),
  }),
});

export type HunterBalance = { plan?: string; resetDate?: string; used: number; available: number; remaining: number };

/** The searches balance from GET /account: the single credits pool when the team has one, else the searches quota. */
export function parseAccountReply(json: unknown): HunterBalance {
  const { data } = accountReplySchema.parse(json);
  const pool = data.requests?.credits ?? data.requests?.searches ?? { used: 0, available: 0, remaining: 0 };
  return {
    ...(data.plan_name ? { plan: data.plan_name } : {}),
    ...(data.reset_date ? { resetDate: data.reset_date } : {}),
    used: pool.used,
    available: pool.available,
    remaining: pool.remaining ?? Math.max(0, pool.available - pool.used),
  };
}

const errorReplySchema = z.object({
  errors: z.array(z.object({ id: z.string().nullish(), code: z.number().nullish() })),
});

export type HunterFailure = 'no_credits' | 'rate_limited' | 'bad_request' | 'unavailable';

/** What a non-200 reply means to us; the provider's words never leave this function. */
export function hunterFailure(status: number, json: unknown): HunterFailure {
  const parsed = errorReplySchema.safeParse(json);
  const id = parsed.success ? (parsed.data.errors[0]?.id ?? '') : '';
  // Hunter answers 429 when the usage limit (credits) is reached and 403 when the rate limit is.
  if (status === 429 || id === 'usage_limit_reached' || id === 'no_credits') return 'no_credits';
  if (status === 403 && id === 'too_many_requests') return 'rate_limited';
  if (status === 403 || status === 400 || status === 401 || status === 422) return 'bad_request';
  return 'unavailable';
}

/** "https://www.Acme.co.uk/about" → "acme.co.uk"; empty when it holds no dot. */
export function cleanDomain(raw: string): string {
  const domain = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[/?#].*$/, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) ? domain : '';
}

function optional<K extends string>(key: K, value: string | null | undefined): Partial<Record<K, string>> {
  const text = value?.trim();
  return text ? ({ [key]: text.slice(0, 120) } as Record<K, string>) : {};
}

function lastSeen(sources: { last_seen_on?: string | null }[]): { lastSeenAt?: Date } {
  const latest = sources
    .map((source) => source.last_seen_on)
    .filter((date): date is string => Boolean(date))
    .sort()
    .at(-1);
  if (!latest) return {};
  const date = new Date(latest);
  return Number.isNaN(date.getTime()) ? {} : { lastSeenAt: date };
}
