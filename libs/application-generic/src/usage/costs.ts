// What each paid call costs us, in millionths of a US dollar (outreach.md §3 and §8). Approximate list prices, kept
// here so the ledger and the admin view agree; update when a plan changes.

const CENT_MICRO_USD = 10_000;

// outreach.md §3: one Domain Search credit is about 2.3¢; Discover and Account are free.
export const HUNTER_DOMAIN_SEARCH_MICRO_USD = 2.3 * CENT_MICRO_USD;
// outreach.md §3: one MillionVerifier check is 0.2 to 0.37¢; the upper figure keeps the ledger honest.
export const VERIFY_MICRO_USD = 0.37 * CENT_MICRO_USD;
// Zapmail Pro tier: an add-on mailbox slot is $3.00 a month in its first year, $4.50 after 12 months
// (help.zapmail.ai, "What happens to mailbox pricing after 1 year"). The ledger records the first-year rate; the
// per-mailbox step-up starts at each inbox's activation date.
export const ZAPMAIL_ADDON_BOX_MICRO_USD = 300 * CENT_MICRO_USD;

// Claude list prices per million tokens, by model family (anthropic.com/pricing), so a ledger row can be costed from
// its token counts. An unknown model is costed as Sonnet.
const PER_MILLION_TOKENS_MICRO_USD: Record<string, { input: number; output: number }> = {
  haiku: { input: 1_000_000, output: 5_000_000 },
  sonnet: { input: 3_000_000, output: 15_000_000 },
  opus: { input: 5_000_000, output: 25_000_000 },
};

export type TokenUsage = { inputTokens: number; outputTokens: number };

/** The cost of one Claude call from its token counts; a batch call is half price. */
export function claudeCostMicroUsd(model: string, usage: TokenUsage, batch = false): number {
  const family = Object.keys(PER_MILLION_TOKENS_MICRO_USD).find((name) => model.includes(name)) ?? 'sonnet';
  const price = PER_MILLION_TOKENS_MICRO_USD[family] ?? { input: 0, output: 0 };
  const full = (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
  return Math.round(batch ? full / 2 : full);
}
