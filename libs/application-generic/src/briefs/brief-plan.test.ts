import { describe, expect, it } from 'vitest';
import type { SearchPlan } from '../providers/ai/lead-prompts.js';
import { newSliceDrafts, slicesFromPlan } from './brief-plan.js';
import { SLICES_MAX, SLICES_MIN } from './limits.js';

const plan = (over: Partial<SearchPlan> = {}): SearchPlan => ({
  summary: 'UK cleaning and facilities firms, 11 to 200 staff; reach operations.',
  filters: {
    industries: [],
    countries: ['GB'],
    cities: [],
    headcounts: [],
    keywords: ['b corp'],
    excludeKeywords: [],
    excludeIndustries: [],
    companyTypes: [],
  },
  sliceIndustries: ['Cleaning', 'Facilities', 'Security', 'Landscaping', 'Catering'],
  sliceRegions: [
    { country: 'GB', city: 'Manchester' },
    { country: 'GB', city: 'Leeds' },
    { country: 'GB', city: 'Liverpool' },
    { country: 'GB' },
  ],
  sliceHeadcounts: ['11-50', '51-200', '201-500'],
  targetRoles: { departments: ['operations'], seniority: ['senior', 'executive'], titles: [] },
  exclusions: ['charities'],
  ...over,
});

describe('slicesFromPlan', () => {
  it('makes one slice per industry x region x size, within the 40 to 100 the doc asks for', () => {
    const slices = slicesFromPlan(plan());
    expect(slices.length).toBe(5 * 4 * 3);
    expect(slices.length).toBeGreaterThanOrEqual(SLICES_MIN);
    expect(slices.length).toBeLessThanOrEqual(SLICES_MAX);
    const first = slices[0];
    expect(first?.label).toBe('Cleaning, Manchester, GB, 11-50');
    expect(first?.filters).toMatchObject({
      industries: ['Cleaning'],
      countries: ['GB'],
      cities: ['Manchester'],
      headcounts: ['11-50'],
      keywords: ['b corp'],
    });
  });

  it('spreads the first slices across industries, so early pages cover every industry', () => {
    const industries = slicesFromPlan(plan())
      .slice(0, 5)
      .map((slice) => slice.filters.industries[0]);
    expect(new Set(industries).size).toBe(5);
  });

  it('cuts at 100 and drops duplicate axes', () => {
    const wide = plan({
      sliceIndustries: Array.from({ length: 12 }, (_, i) => `Industry ${i}`),
      sliceRegions: [{ country: 'GB' }, { country: 'gb' }, { country: 'IE' }, { country: 'FR' }, { country: 'DE' }],
      sliceHeadcounts: ['1-10', '11-50', '51-200', '201-500', '501-1000', '11-50'],
    });
    const slices = slicesFromPlan(wide);
    expect(slices.length).toBe(SLICES_MAX);
    expect(new Set(slices.map((slice) => slice.label)).size).toBe(SLICES_MAX);
  });

  it('gives what it can for a tiny plan rather than refusing', () => {
    const tiny = plan({ sliceIndustries: ['Cleaning'], sliceRegions: [{ country: 'GB' }], sliceHeadcounts: ['11-50'] });
    expect(slicesFromPlan(tiny)).toHaveLength(1);
  });
});

describe('newSliceDrafts', () => {
  it('only adds slices whose label the brief does not have yet', () => {
    const existing = new Set(slicesFromPlan(plan()).map((slice) => slice.label));
    const widened = plan({
      sliceRegions: [
        { country: 'GB', city: 'Manchester' },
        { country: 'GB', city: 'Glasgow' },
      ],
    });
    const fresh = newSliceDrafts(widened, existing);
    expect(fresh.every((slice) => slice.label.includes('Glasgow'))).toBe(true);
    expect(fresh).toHaveLength(5 * 3);
  });
});
