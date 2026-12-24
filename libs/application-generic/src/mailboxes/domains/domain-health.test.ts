import { describe, expect, it } from 'vitest';
import { domainHealth } from './domain-health.js';

const passing = { state: 'passing' as const, spf: true, dkim: true, dmarc: true, reputationBlocks: 0 };

describe('domainHealth', () => {
  it.each([
    ['SPF and DMARC pass, DKIM found, no reputation bounce', passing, 'green'],
    ['DKIM not confirmed', { ...passing, dkim: false }, 'amber'],
    ['a recent bounce named a blocklist', { ...passing, reputationBlocks: 1 }, 'amber'],
    ['not checked yet', { ...passing, state: 'unknown' as const, spf: false, dmarc: false }, 'amber'],
    ['SPF failing', { ...passing, state: 'failing' as const, spf: false }, 'red'],
    ['DMARC failing', { ...passing, state: 'failing' as const, dmarc: false }, 'red'],
    [
      'failing records win over a reputation bounce',
      { ...passing, state: 'failing' as const, reputationBlocks: 3 },
      'red',
    ],
    ['a stored "passing" without both records is still red', { ...passing, dmarc: false }, 'red'],
  ])('%s is %s', (_case, input, expected) => {
    expect(domainHealth(input)).toBe(expected);
  });
});
