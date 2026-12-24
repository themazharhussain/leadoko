import { describe, expect, it } from 'vitest';
import type { MailProvider } from '../../mailboxes/mail-provider.js';
import { PAIR_DEFAULT_MIX, SPLIT_MIN_SAMPLE } from '../shared/pattern-limits.js';
import { DEFAULT_PROVIDER_SPLIT, isWholeSplit, pairMixFor, suggestProviderSplit } from './provider-split.js';

const leads = (google: number, microsoft: number, rest: number): MailProvider[] => [
  ...Array<MailProvider>(google).fill('google'),
  ...Array<MailProvider>(microsoft).fill('microsoft'),
  ...Array<MailProvider>(Math.ceil(rest / 2)).fill('zoho'),
  ...Array<MailProvider>(Math.floor(rest / 2)).fill('other'),
];

describe('suggestProviderSplit', () => {
  it('is the default (55% Microsoft, 35% Google, 10% other) with too few leads to judge', () => {
    expect(suggestProviderSplit([])).toEqual({ split: DEFAULT_PROVIDER_SPLIT, source: 'default', sample: 0 });
    expect(suggestProviderSplit(leads(0, SPLIT_MIN_SAMPLE - 1, 0)).source).toBe('default');
    expect(DEFAULT_PROVIDER_SPLIT).toEqual({ google: 0.35, microsoft: 0.55, other: 0.1 });
  });

  it("follows the leads' providers once enough are known, Zoho and Yahoo counted as other", () => {
    const suggestion = suggestProviderSplit(leads(20, 70, 10));
    expect(suggestion).toEqual({ split: { google: 0.2, microsoft: 0.7, other: 0.1 }, source: 'leads', sample: 100 });
  });

  it('gives whole percents that add up to exactly 100', () => {
    const { split } = suggestProviderSplit(leads(33, 33, 34));
    expect(split.google + split.microsoft + split.other).toBeCloseTo(1, 10);
    expect(split).toEqual({ google: 0.33, microsoft: 0.33, other: 0.34 });
    const uneven = suggestProviderSplit(leads(1, 1, 61)).split;
    expect(uneven.google + uneven.microsoft + uneven.other).toBeCloseTo(1, 10);
    expect(isWholeSplit(uneven)).toBe(true);
  });
});

describe('pairMixFor', () => {
  it('turns a stored split into the seed mix, and falls back to the default', () => {
    expect(pairMixFor({ google: 0.2, microsoft: 0.7, other: 0.1 })).toEqual({ google: 0.2, microsoft: 0.7, imap: 0.1 });
    expect(pairMixFor(undefined)).toEqual(PAIR_DEFAULT_MIX);
    expect(pairMixFor(null)).toEqual(PAIR_DEFAULT_MIX);
  });
});

describe('isWholeSplit', () => {
  it('accepts shares that add up to one, and refuses anything else', () => {
    expect(isWholeSplit({ google: 0.35, microsoft: 0.55, other: 0.1 })).toBe(true);
    expect(isWholeSplit({ google: 1, microsoft: 0, other: 0 })).toBe(true);
    expect(isWholeSplit({ google: 0.5, microsoft: 0.5, other: 0.1 })).toBe(false);
    expect(isWholeSplit({ google: -0.1, microsoft: 1.1, other: 0 })).toBe(false);
    expect(isWholeSplit({ google: Number.NaN, microsoft: 0.5, other: 0.5 })).toBe(false);
  });
});
