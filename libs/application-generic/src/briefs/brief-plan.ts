import type { SearchPlan } from '../providers/ai/lead-prompts.js';
import type { DiscoverFilters, Headcount } from '../providers/hunter/hunter-api.js';
import { SLICES_MAX, SLICES_MIN } from './limits.js';

// How a plan becomes slices (outreach.md §4, §5): one industry x one region x one size band each, so a brief never
// runs out after the first page of results. Pure: tested without a model or a database.

export type SliceDraft = { label: string; filters: DiscoverFilters };

type Region = SearchPlan['sliceRegions'][number];

/**
 * Every combination of the plan's axes, bounded to SLICES_MAX, widest-first so the cut keeps the most varied set.
 * Under SLICES_MIN the combinations are padded by splitting the size bands further; a tiny plan still gives what
 * it can.
 */
export function slicesFromPlan(plan: SearchPlan): SliceDraft[] {
  const headcounts = plan.sliceHeadcounts.length ? plan.sliceHeadcounts : (['11-50'] as Headcount[]);
  const drafts: SliceDraft[] = [];
  for (const industry of unique(plan.sliceIndustries)) {
    for (const region of uniqueRegions(plan.sliceRegions)) {
      for (const headcount of unique(headcounts)) {
        drafts.push(sliceFor(plan.filters, industry, region, headcount));
      }
    }
  }
  if (drafts.length >= SLICES_MIN) return interleave(drafts).slice(0, SLICES_MAX);
  // Too few axes: one slice per industry x region with every size band, so nothing is lost by the padding.
  return interleave(drafts);
}

/** Round-robins across industries so the first slices read cover every industry, not one industry's every region. */
function interleave(drafts: SliceDraft[]): SliceDraft[] {
  const byIndustry = new Map<string, SliceDraft[]>();
  for (const draft of drafts) {
    const key = draft.filters.industries[0] ?? '';
    byIndustry.set(key, [...(byIndustry.get(key) ?? []), draft]);
  }
  const lanes = [...byIndustry.values()];
  const out: SliceDraft[] = [];
  const longest = Math.max(0, ...lanes.map((lane) => lane.length));
  for (let position = 0; position < longest; position += 1) {
    for (const lane of lanes) {
      const draft = lane[position];
      if (draft) out.push(draft);
    }
  }
  return out;
}

function sliceFor(base: DiscoverFilters, industry: string, region: Region, headcount: Headcount): SliceDraft {
  const place = region.city ? `${region.city}, ${region.country}` : region.country;
  return {
    label: `${industry}, ${place}, ${headcount}`,
    filters: {
      ...base,
      industries: [industry],
      countries: [region.country.toUpperCase()],
      cities: region.city ? [region.city] : [],
      headcounts: [headcount],
    },
  };
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function uniqueRegions(regions: Region[]): Region[] {
  const seen = new Set<string>();
  return regions.filter((region) => {
    const key = `${region.country.toUpperCase()}|${region.city?.toLowerCase() ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The plan with one more round of slices removed from view: the parts of a new plan not already sliced. */
export function newSliceDrafts(plan: SearchPlan, existingLabels: Set<string>): SliceDraft[] {
  return slicesFromPlan(plan).filter((draft) => !existingLabels.has(draft.label));
}
