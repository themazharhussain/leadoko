import type { DiscoverFilters } from '../providers/hunter/hunter-api.js';
import { HUNTER_INDUSTRIES } from '../providers/hunter/hunter-industries.js';

// The company search a campaign draft is counted with, decided by our code rather than the AI (decided 6 Nov 2026,
// after the same request counted 2 one time and 18 the next). Claude suggests filters; this turns them into one
// tidy search, the same every time: single-word keywords, industries Hunter knows, no staff size unless the customer
// gave one, and regions as their main cities. Pure, so every rule is tested without a model or a network.

const KEYWORDS_MAX = 3;
const INDUSTRIES_MAX = 2;
const KEYWORD_MIN_LENGTH = 3;

// Words that name no kind of business, or join words: searching for them finds everyone, or nothing.
const NOT_A_KIND = new Set([
  'business',
  'businesses',
  'company',
  'companies',
  'firm',
  'firms',
  'shop',
  'shops',
  'store',
  'stores',
  'independent',
  'local',
  'small',
  'owner',
  'owners',
  'uk',
  'british',
  'the',
  'and',
  'for',
  'with',
  'near',
  'based',
  'ltd',
  'limited',
]);

// Places Hunter cannot search as a city (counties, regions, nations), as the towns it can, and the country they are
// in. Fixed here, never guessed. Any other place is searched with the country the plan gave, or none.
const REGION_COUNTRY = 'GB';
const REGION_CITIES: Record<string, string[]> = {
  scotland: ['Glasgow', 'Edinburgh', 'Aberdeen', 'Dundee', 'Inverness', 'Stirling'],
  wales: ['Cardiff', 'Swansea', 'Newport', 'Wrexham', 'Bangor'],
  'northern ireland': ['Belfast', 'Derry', 'Lisburn', 'Newry'],
  dorset: ['Bournemouth', 'Poole', 'Dorchester', 'Weymouth', 'Bridport'],
  devon: ['Exeter', 'Plymouth', 'Torquay', 'Barnstaple', 'Newton Abbot'],
  cornwall: ['Truro', 'Falmouth', 'Newquay', 'Penzance', 'St Austell'],
  somerset: ['Taunton', 'Bath', 'Yeovil', 'Bridgwater', 'Weston-super-Mare'],
  kent: ['Maidstone', 'Canterbury', 'Ashford', 'Tunbridge Wells', 'Folkestone'],
  surrey: ['Guildford', 'Woking', 'Epsom', 'Redhill', 'Camberley'],
  sussex: ['Brighton', 'Worthing', 'Crawley', 'Eastbourne', 'Chichester'],
  essex: ['Chelmsford', 'Colchester', 'Southend-on-Sea', 'Basildon', 'Brentwood'],
  hampshire: ['Southampton', 'Portsmouth', 'Winchester', 'Basingstoke', 'Andover'],
  yorkshire: ['Leeds', 'Sheffield', 'York', 'Bradford', 'Hull', 'Harrogate'],
  lancashire: ['Preston', 'Blackpool', 'Lancaster', 'Blackburn', 'Burnley'],
  cheshire: ['Chester', 'Crewe', 'Macclesfield', 'Warrington', 'Northwich'],
  'north west': ['Manchester', 'Liverpool', 'Preston', 'Chester', 'Lancaster'],
  'north east': ['Newcastle upon Tyne', 'Sunderland', 'Durham', 'Middlesbrough', 'Gateshead'],
  midlands: ['Birmingham', 'Nottingham', 'Leicester', 'Coventry', 'Derby'],
  'west midlands': ['Birmingham', 'Coventry', 'Wolverhampton', 'Solihull', 'Walsall'],
  'east midlands': ['Nottingham', 'Leicester', 'Derby', 'Lincoln', 'Northampton'],
  'south west': ['Bristol', 'Exeter', 'Plymouth', 'Bath', 'Gloucester'],
  'south east': ['Brighton', 'Reading', 'Oxford', 'Southampton', 'Canterbury'],
  'east anglia': ['Norwich', 'Cambridge', 'Ipswich', 'Peterborough', 'Bury St Edmunds'],
  norfolk: ['Norwich', "King's Lynn", 'Great Yarmouth', 'Thetford'],
  suffolk: ['Ipswich', 'Bury St Edmunds', 'Lowestoft', 'Sudbury'],
};

// A staff size the customer actually said: "10 to 50 staff", "200+ employees", "small firms".
const SAID_A_SIZE =
  /\b\d+\s*(\+|to|-|–)?\s*\d*\s*(staff|employees|people|person|workers)\b|\b(sme|smes|small|medium|large|big)\b/i;

/**
 * The search to count with, tidied by our rules. `said` is what the customer typed; `place` is the draft's place,
 * used when no city was named in the filters. `fromHunter`: the filters are Hunter's own choice for a sentence, whose
 * keyword phrases are its own tags ("dental practice") and are kept whole; Claude's phrases are split into words.
 */
export function tidySearch(filters: DiscoverFilters, said: string, place = '', fromHunter = false): DiscoverFilters {
  const named = filters.cities.length ? filters.cities : regionCities(place) ? [place] : [];
  const cities = named.flatMap((city) => REGION_CITIES[city.trim().toLowerCase()] ?? [city.trim()]);
  // Place names, the region's own included, are never keywords: a company rarely describes itself by its county.
  const placeWords = new Set([...named, ...cities].flatMap((word) => word.toLowerCase().split(/\s+/)));
  // An industry Hunter does not list would be refused, so its words are searched as keywords instead.
  const unknownIndustries = filters.industries.filter((name) => !hunterIndustry(name));
  return {
    ...filters,
    industries: unique(filters.industries.flatMap((name) => hunterIndustry(name) ?? [])).slice(0, INDUSTRIES_MAX),
    keywords: (fromHunter
      ? wholeTags([...filters.keywords, ...unknownIndustries], placeWords)
      : singleWords([...filters.keywords, ...unknownIndustries], placeWords)
    ).slice(0, KEYWORDS_MAX),
    cities: unique(cities),
    // A region's towns are searched in the region's own country; no country is assumed for any other place.
    countries:
      filters.countries.length || !named.some((name) => regionCities(name)) ? filters.countries : [REGION_COUNTRY],
    headcounts: SAID_A_SIZE.test(said) ? filters.headcounts : [],
  };
}

// Owners, founders and independents are found at small businesses; national brands decide centrally. Up to 50 staff
// is tried first for them, and kept only when it still finds enough (campaign-draft.service.ts).
export const SMALL_BUSINESS_HEADCOUNTS: DiscoverFilters['headcounts'] = ['1-10', '11-50'];
const OWNER_TITLE = /\b(owner|founder|co-?founder|proprietor|managing director|md)\b/i;
const SMALL_KIND = /\b(independent|small|local|family)\b/i;

/** True when the plan is aimed at the person who owns the business, where small businesses are the right ones. */
export function aimsAtOwners(plan: { who: string; business: string }): boolean {
  return OWNER_TITLE.test(plan.who) || SMALL_KIND.test(plan.business);
}

/** The cities a region or county stands for, or null when it is a place Hunter can search as it is. */
export function regionCities(place: string): string[] | null {
  return REGION_CITIES[place.trim().toLowerCase()] ?? null;
}

/**
 * Wider versions of a search, tried in order when it finds too few (decided 6 Nov 2026): first without the
 * industries (keywords alone), then the main keyword alone. Each keeps the places. A search with nothing left to
 * drop has no wider version.
 */
export function widerSearches(filters: DiscoverFilters): DiscoverFilters[] {
  const wider: DiscoverFilters[] = [];
  if (filters.industries.length && filters.keywords.length) wider.push({ ...filters, industries: [] });
  if (filters.keywords.length > 1) wider.push({ ...filters, industries: [], keywords: filters.keywords.slice(0, 1) });
  return wider;
}

function singleWords(keywords: string[], placeWords: Set<string>): string[] {
  const words = keywords
    .flatMap((keyword) => keyword.toLowerCase().split(/[\s,/&]+/))
    .map((word) => word.replace(/[^a-z0-9-]/g, ''))
    .filter((word) => word.length >= KEYWORD_MIN_LENGTH && !NOT_A_KIND.has(word) && !placeWords.has(word));
  return unique(words);
}

/** Hunter's own keyword tags, whole, without the ones that name no kind of business ("independent") or a place. */
function wholeTags(keywords: string[], placeWords: Set<string>): string[] {
  const tags = keywords
    .map((keyword) => keyword.trim().toLowerCase())
    .filter((tag) => tag.length >= KEYWORD_MIN_LENGTH)
    .filter((tag) => !tag.split(/\s+/).every((word) => NOT_A_KIND.has(word) || placeWords.has(word)));
  return unique(tags);
}

function hunterIndustry(name: string): string | undefined {
  const wanted = name.trim().toLowerCase();
  return HUNTER_INDUSTRIES.find((industry) => industry.toLowerCase() === wanted);
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}
