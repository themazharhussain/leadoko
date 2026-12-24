import { describe, expect, it } from 'vitest';
import { claudeCostMicroUsd, HUNTER_DOMAIN_SEARCH_MICRO_USD, VERIFY_MICRO_USD } from './costs.js';

describe('costs', () => {
  it('keeps the doc figures: about 2.3¢ a Domain Search, under 0.4¢ a check', () => {
    expect(HUNTER_DOMAIN_SEARCH_MICRO_USD).toBe(23_000);
    expect(VERIFY_MICRO_USD).toBe(3_700);
  });

  it('costs a Claude call from its tokens by model family, half price in a batch', () => {
    const usage = { inputTokens: 1000, outputTokens: 200 };
    expect(claudeCostMicroUsd('claude-haiku-5-5', usage)).toBe(2000);
    expect(claudeCostMicroUsd('claude-sonnet-5-5', usage)).toBe(6000);
    expect(claudeCostMicroUsd('claude-sonnet-5-5', usage, true)).toBe(3000);
    expect(claudeCostMicroUsd('something-new', usage)).toBe(6000);
  });
});
