import type { MailProvider } from '../../mailboxes/mail-provider.js';
import { PAIR_DEFAULT_MIX, SPLIT_MIN_SAMPLE } from '../shared/pattern-limits.js';
import type { Provider } from './pairing.js';

// The provider split a workspace warms up for (warmup.md §3 "set provider mix: from the lead list, or default"):
// the share of seeds at Google, Microsoft and everywhere else that its warm-up mail goes to, so an inbox earns trust
// where its leads read their mail. Pure: the leads' providers come from mail-provider-lookup.service.ts once a lead
// list exists, and the split is stored on the workspace.

export type ProviderSplit = { google: number; microsoft: number; other: number };

export type SplitSuggestion = {
  split: ProviderSplit;
  // leads: worked out from enough known providers; default: too few were known, so the default stands.
  source: 'leads' | 'default';
  // How many providers the suggestion was made from.
  sample: number;
};

// The pairing mix names other providers "imap", the way seeds are connected; the split names them "other".
export const DEFAULT_PROVIDER_SPLIT: ProviderSplit = {
  google: PAIR_DEFAULT_MIX.google,
  microsoft: PAIR_DEFAULT_MIX.microsoft,
  other: PAIR_DEFAULT_MIX.imap,
};

const PERCENT_STEPS = 100;

/** The split a list of leads suggests: their providers' shares, or the default under the minimum sample. */
export function suggestProviderSplit(providers: readonly MailProvider[]): SplitSuggestion {
  const sample = providers.length;
  if (sample < SPLIT_MIN_SAMPLE) return { split: DEFAULT_PROVIDER_SPLIT, source: 'default', sample };
  const counts = { google: 0, microsoft: 0, other: 0 };
  for (const provider of providers) counts[splitKey(provider)] += 1;
  return { split: wholePercents(counts, sample), source: 'leads', sample };
}

/** The seed mix pairing uses for a workspace: its stored split, else the default. */
export function pairMixFor(split?: ProviderSplit | null): Record<Provider, number> {
  if (!split) return { ...PAIR_DEFAULT_MIX };
  return { google: split.google, microsoft: split.microsoft, imap: split.other };
}

/** True when the three shares are each between 0 and 1 and add up to 1 (to a rounding error). */
export function isWholeSplit(split: ProviderSplit): boolean {
  const shares = [split.google, split.microsoft, split.other];
  if (shares.some((share) => !Number.isFinite(share) || share < 0 || share > 1)) return false;
  return Math.abs(shares.reduce((sum, share) => sum + share, 0) - 1) < 1 / PERCENT_STEPS;
}

function splitKey(provider: MailProvider): keyof ProviderSplit {
  return provider === 'google' || provider === 'microsoft' ? provider : 'other';
}

// Shares to whole percents that add up to exactly 100, the remainder going to the largest share.
function wholePercents(counts: ProviderSplit, total: number): ProviderSplit {
  const keys: (keyof ProviderSplit)[] = ['google', 'microsoft', 'other'];
  const percents = Object.fromEntries(
    keys.map((key) => [key, Math.floor((counts[key] / total) * PERCENT_STEPS)])
  ) as ProviderSplit;
  const left = PERCENT_STEPS - keys.reduce((sum, key) => sum + percents[key], 0);
  const largest = keys.reduce((best, key) => (counts[key] > counts[best] ? key : best), keys[0] as keyof ProviderSplit);
  percents[largest] += left;
  return Object.fromEntries(keys.map((key) => [key, percents[key] / PERCENT_STEPS])) as ProviderSplit;
}
