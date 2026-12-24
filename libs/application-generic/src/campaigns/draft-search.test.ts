import { describe, expect, it } from 'vitest';
import { discoverFiltersSchema } from '../providers/hunter/hunter-api.js';
import { aimsAtOwners, regionCities, tidySearch, widerSearches } from './draft-search.js';

const filters = (raw: object) => discoverFiltersSchema.parse(raw);

describe('tidySearch', () => {
  it('turns phrases into single plain words and drops words that name no kind of business', () => {
    const tidy = tidySearch(
      filters({ keywords: ['vegan coffee shop', 'plant-based cafe', 'independent businesses'], cities: ['Bristol'] }),
      'Owners of vegan cafés in Bristol'
    );
    expect(tidy.keywords).toEqual(['vegan', 'coffee', 'plant-based']);
  });

  it('keeps only industries Hunter knows, at most two, and searches an unknown one as words', () => {
    const tidy = tidySearch(filters({ industries: ['Restaurants', 'Food & Beverages', 'Vegan Cafes'] }), 'cafés');
    expect(tidy.industries).toEqual(['Restaurants', 'Food & Beverages']);
    expect(tidy.keywords).toEqual(['vegan', 'cafes']);
  });

  it('never narrows by staff size unless the customer gave one', () => {
    const sized = filters({ keywords: ['cafe'], headcounts: ['1-10', '11-50'] });
    expect(tidySearch(sized, 'Owners of vegan cafés in Bristol').headcounts).toEqual([]);
    expect(tidySearch(sized, 'Accountancy firms with 10 to 50 staff').headcounts).toEqual(['1-10', '11-50']);
    expect(tidySearch(sized, 'small builders in Leeds').headcounts).toEqual(['1-10', '11-50']);
  });

  it('turns a region into its main cities in the UK, and leaves out the place as a keyword', () => {
    const tidy = tidySearch(filters({ keywords: ['salon', 'dorset'], cities: ['Dorset'] }), 'beauty salons in Dorset');
    expect(tidy.cities).toEqual(regionCities('Dorset'));
    expect(tidy.countries).toEqual(['GB']);
    expect(tidy.keywords).toEqual(['salon']);
    expect(tidySearch(filters({ cities: ['Bristol'] }), 'x').keywords).toEqual([]);
    // A region only in the draft's place, with no city in the filters, still becomes its cities.
    const fromPlace = tidySearch(filters({ countries: ['GB'], keywords: ['accountant'] }), 'accountants', 'Scotland');
    expect(fromPlace.cities).toEqual(regionCities('Scotland'));
  });

  it('never assumes a country for a city that is not a known region', () => {
    expect(tidySearch(filters({ cities: ['Austin'] }), 'plumbers in Austin').countries).toEqual([]);
    expect(tidySearch(filters({ cities: ['Lagos'], countries: ['NG'] }), 'x').countries).toEqual(['NG']);
  });

  it('gives the same search for the same filters every time', () => {
    const raw = filters({ industries: ['Restaurants'], keywords: ['Vegan Cafe', 'vegan'], cities: ['Bristol'] });
    expect(tidySearch(raw, 'vegan cafés')).toEqual(tidySearch(raw, 'vegan cafés'));
  });
});

describe('widerSearches', () => {
  it('drops the industries first, then keeps only the main keyword, always keeping the places', () => {
    const search = filters({ industries: ['Restaurants'], keywords: ['vegan', 'cafe'], cities: ['Bristol'] });
    expect(widerSearches(search).map((wider) => [wider.industries, wider.keywords, wider.cities])).toEqual([
      [[], ['vegan', 'cafe'], ['Bristol']],
      [[], ['vegan'], ['Bristol']],
    ]);
    expect(widerSearches(filters({ keywords: ['dentist'] }))).toEqual([]);
  });
});

describe('aimsAtOwners', () => {
  it('is true for owners, founders and independents, and false for a job inside a bigger business', () => {
    expect(aimsAtOwners({ who: 'Owner', business: 'boutiques' })).toBe(true);
    expect(aimsAtOwners({ who: 'Founder or MD', business: 'agencies' })).toBe(true);
    expect(aimsAtOwners({ who: 'Head of HR', business: 'independent law firms' })).toBe(true);
    expect(aimsAtOwners({ who: 'Head of HR', business: 'law firms' })).toBe(false);
  });
});

describe("tidySearch with Hunter's own filters", () => {
  it('keeps its keyword tags whole and drops the ones that name no kind of business', () => {
    const tidy = tidySearch(
      filters({
        keywords: ['independent', 'dental practice', 'dental clinic', 'Birmingham dentist'],
        cities: ['Birmingham'],
      }),
      'dentists in birmingham',
      '',
      true
    );
    expect(tidy.keywords).toEqual(['dental practice', 'dental clinic', 'birmingham dentist']);
  });
});
